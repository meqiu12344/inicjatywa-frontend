// Backend Django dla E2E: świeża baza SQLite (migracje z cache) + dane z seed_e2e + kilka procesów
// runserver za prostym proxy round-robin. Jeden proces Pythona (GIL) nie nadąża za przeglądarkami
// z kilku workerów Playwrighta naraz, a SQLite w trybie WAL obsłuży kilka procesów.
// Uruchamiany przez playwright.config.ts (webServer) albo ręcznie: `npm run e2e:backend`.
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, rmSync, statSync,
} from 'node:fs';
import http from 'node:http';
import { cpus } from 'node:os';
import path from 'node:path';
import {
  BACKEND_DIR, BACKEND_PORT, CACHE_DIR, FRONTEND_URL, RUN_DIR, log, pythonExecutable, waitForUrl,
} from './common.mjs';

const python = pythonExecutable();
const PROCESSES = Number(process.env.E2E_BACKEND_PROCESSES || Math.max(1, Math.min(4, Math.floor(cpus().length / 3))));
const env = {
  ...process.env,
  DJANGO_SETTINGS_MODULE: 'catholic_events.settings_e2e',
  E2E_RUN_DIR: RUN_DIR,
  E2E_FRONTEND_URL: FRONTEND_URL,
  PYTHONIOENCODING: 'utf-8',
  PYTHONUNBUFFERED: '1',
};

function manage(args, { quiet = false } = {}) {
  log('backend', `manage.py ${args.join(' ')}`);
  const result = spawnSync(python, ['manage.py', ...args], {
    cwd: BACKEND_DIR, env, encoding: 'utf-8', stdio: quiet ? 'pipe' : 'inherit',
  });
  if (result.status !== 0) {
    if (quiet) process.stderr.write(`${result.stdout}\n${result.stderr}`);
    throw new Error(`manage.py ${args[0]} zakończone kodem ${result.status}`);
  }
}

/** Odcisk wszystkich migracji projektu i zależności — zmiana wymusza nową bazę wzorcową. */
function migrationsFingerprint() {
  const hash = createHash('sha1');
  const skip = new Set(['venv', '.venv', 'frontend', 'node_modules', 'tmp', '.git', 'media', 'assets', 'output']);
  for (const entry of readdirSync(BACKEND_DIR).sort()) {
    if (skip.has(entry)) continue;
    const migrationsDir = path.join(BACKEND_DIR, entry, 'migrations');
    if (!existsSync(migrationsDir) || !statSync(migrationsDir).isDirectory()) continue;
    for (const file of readdirSync(migrationsDir).filter((f) => f.endsWith('.py')).sort()) {
      hash.update(`${entry}/${file}`);
      hash.update(readFileSync(path.join(migrationsDir, file)));
    }
  }
  const requirements = path.join(BACKEND_DIR, 'requirements.txt');
  if (existsSync(requirements)) hash.update(readFileSync(requirements));
  return hash.digest('hex').slice(0, 16);
}

function prepareDatabase() {
  rmSync(RUN_DIR, { recursive: true, force: true });
  for (const dir of ['', 'emails', 'media', 'logs']) mkdirSync(path.join(RUN_DIR, dir), { recursive: true });
  mkdirSync(CACHE_DIR, { recursive: true });

  const dbFile = path.join(RUN_DIR, 'db.sqlite3');
  const template = path.join(CACHE_DIR, `migrated-${migrationsFingerprint()}.sqlite3`);
  if (existsSync(template)) {
    log('backend', `baza wzorcowa z cache: ${path.basename(template)}`);
    copyFileSync(template, dbFile);
  } else {
    log('backend', 'brak bazy wzorcowej dla tych migracji — migruję od zera (ok. 1 min)');
    manage(['migrate', '--noinput'], { quiet: true });
    for (const old of readdirSync(CACHE_DIR).filter((f) => f.startsWith('migrated-'))) {
      rmSync(path.join(CACHE_DIR, old), { force: true });
    }
    copyFileSync(dbFile, template);
  }
  // Na wypadek migracji dodanych od czasu utworzenia wzorca (np. zmiana poza odciskiem).
  manage(['migrate', '--noinput'], { quiet: true });
  manage(['seed_e2e'], { quiet: true });
  log('backend', `dane testowe: ${path.join(RUN_DIR, 'seed.json')}`);
}

// --- procesy Django -------------------------------------------------------------------------------

const children = [];

function killTree(child) {
  if (child.exitCode !== null || !child.pid) return;
  // venv\Scripts\python.exe na Windows to launcher — właściwy interpreter jest jego dzieckiem.
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  else child.kill();
}

function stopAll() {
  for (const child of children) killTree(child);
}
process.on('SIGINT', () => { stopAll(); process.exit(130); });
process.on('SIGTERM', () => { stopAll(); process.exit(143); });
process.on('exit', stopAll);

async function startDjango(port) {
  const logFile = openSync(path.join(RUN_DIR, 'logs', `runserver-${port}.log`), 'a');
  const child = spawn(python, ['manage.py', 'runserver', `127.0.0.1:${port}`, '--noreload'], {
    cwd: BACKEND_DIR, env, stdio: ['ignore', logFile, logFile],
  });
  children.push(child);
  child.on('exit', (code) => {
    log('backend', `runserver :${port} zakończył się (kod ${code}) — szczegóły w e2e/.run/logs/`);
    stopAll();
    process.exit(code || 1);
  });
  await waitForUrl(`http://127.0.0.1:${port}/api/classification/`, { timeoutMs: 120_000, intervalMs: 300 });
  return port;
}

// --- proxy round-robin ----------------------------------------------------------------------------

function startProxy(ports) {
  const agent = new http.Agent({ keepAlive: true, maxSockets: 64 });
  let next = 0;
  const server = http.createServer((req, res) => {
    const port = ports[next++ % ports.length];
    // Nagłówek Host zostaje (127.0.0.1:BACKEND_PORT), więc linki w mailach wskazują na proxy.
    const upstream = http.request(
      { host: '127.0.0.1', port, method: req.method, path: req.url, headers: req.headers, agent },
      (response) => {
        res.writeHead(response.statusCode ?? 502, response.headers);
        response.pipe(res);
      },
    );
    upstream.on('error', (error) => {
      if (!res.headersSent) res.writeHead(502, { 'Content-Type': 'text/plain' });
      res.end(`E2E proxy: ${error.message}`);
    });
    req.pipe(upstream);
  });
  server.listen(BACKEND_PORT, '127.0.0.1', () => {
    log('backend', `gotowy: http://127.0.0.1:${BACKEND_PORT} → ${ports.length} × runserver (${ports.join(', ')}), logi w e2e/.run/logs/`);
  });
}

prepareDatabase();
const ports = Array.from({ length: PROCESSES }, (_, i) => BACKEND_PORT + 1 + i);
log('backend', `start ${PROCESSES} × runserver`);
await Promise.all(ports.map(startDjango));
startProxy(ports);
