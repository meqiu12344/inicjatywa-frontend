import { useRef, useState, type FormEvent } from 'react';
import { ExternalLink, LockKeyhole, Pause, RefreshCw } from 'lucide-react';
import { updateNetwork, type NetworkAction, type NetworkSettings } from '@/lib/api/affiliate-admin';

const config = {
  tradedoubler: {
    name: 'Tradedoubler', program: 'eBilet', id: '339253',
    href: 'https://directory.tradedoubler.com/de/programs/339253-eBilet',
    idLabel: 'Website ID', tokenLabel: 'Token CONVERSIONS',
    help: 'W panelu Tradedoubler wybierz Settings → Tokens i skopiuj token CONVERSIONS. Przy aktywacji IK zamówi powiadomienia o transakcjach.',
  },
  awin: {
    name: 'Awin', program: 'Eventim PL', id: '19044',
    href: 'https://ui.awin.com/merchant-profile/19044',
    idLabel: 'Publisher ID', tokenLabel: 'Personal Access Token',
    help: 'W panelu Awin wybierz User settings → API credentials. Przy aktywacji IK sprawdzi dostęp do programu Eventim PL.',
  },
};

const input = 'mt-1.5 block w-full min-w-0 rounded-lg border border-gray-300 bg-white px-3 py-2 font-normal focus:ring-2 focus:ring-indigo-500';
const button = 'inline-flex items-center justify-center gap-2 rounded-lg border border-gray-300 px-3 py-2 font-medium hover:bg-gray-50 disabled:opacity-60';

type Props = { canManage: boolean; refresh: () => Promise<unknown> };

function Connection({ item, canManage, refresh }: Props & { item: NetworkSettings }) {
  const { network, enabled, configured } = item;
  const program = config[network];
  const [publisher, setPublisher] = useState(item.publisher_id || '');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; detail: string } | null>(null);
  const token = useRef<HTMLInputElement>(null);
  const canReuse = configured && item.publisher_id === publisher.trim();

  async function submit(action: NetworkAction) {
    setBusy(true);
    setResult(null);
    try {
      const response = await updateNetwork(network, action);
      setResult(response);
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  function activate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token.current || busy || !event.currentTarget.checkValidity()) return;
    const secret = token.current.value.trim();
    token.current.value = '';
    event.currentTarget.reset();
    void submit({ action: 'activate', publisher_id: publisher.trim(), confirmed: true, ...(secret && { token: secret }) });
  }

  return (
    <section className="min-w-0 space-y-4 rounded-xl border border-gray-200 bg-white p-5 text-sm shadow-sm" aria-label={program.name}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-lg font-semibold">{program.name}</h3>
          <a className="inline-flex items-center gap-1 text-indigo-700 hover:underline" href={program.href} target="_blank" rel="noopener noreferrer">
            {program.program} · {program.id} <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </div>
        <span className={`rounded-full px-3 py-1 text-xs font-semibold ${enabled ? 'bg-teal-50 text-teal-800' : 'bg-gray-100 text-gray-700'}`}>
          {enabled ? 'Aktywne linki' : configured ? 'Linki wstrzymane' : 'Brak połączenia'}
        </span>
      </div>
      {configured && (
        <div className="space-y-1 rounded-lg bg-gray-50 p-3 text-gray-700">
          {item.publisher_id && <p>{program.idLabel} · {item.publisher_id}</p>}
          <p>{network === 'awin' ? 'Ostatnie pobranie' : 'Ostatnie powiadomienie'} · {item.last_sync
            ? new Date(item.last_sync).toLocaleString('pl-PL') : 'brak danych'}</p>
          {!enabled && <p>Wstrzymano przekierowania. Raportowanie nadal działa.</p>}
        </div>
      )}
      {item.error && !result && <p role="alert" className="text-red-800">{item.error}</p>}
      {canManage && (
        <>
          {configured && (
            <div className="flex flex-wrap gap-2">
              {network === 'awin' && <button type="button" className={button} disabled={busy} onClick={() => void submit({ action: 'sync' })}>
                <RefreshCw className="h-4 w-4" aria-hidden="true" /> Pobierz transakcje
              </button>}
              {enabled && <button type="button" className={button} disabled={busy} onClick={() => void submit({ action: 'pause' })}>
                <Pause className="h-4 w-4" aria-hidden="true" /> Wstrzymaj linki
              </button>}
            </div>
          )}
          <form method="post" onSubmit={activate} autoComplete="off">
            <fieldset disabled={busy} className="min-w-0 space-y-4">
              <label className="block font-medium">
                {program.idLabel}
                <input required inputMode="numeric" pattern="[0-9]+" title="Wpisz numer z panelu wydawcy" className={input}
                  value={publisher} onChange={event => setPublisher(event.target.value)} />
              </label>
              <label className="block font-medium">
                {program.tokenLabel}
                <input ref={token} type="password" autoComplete="new-password" spellCheck={false} required={!canReuse}
                  className={input} placeholder={canReuse ? 'Puste pole zachowa obecny token' : 'Wklej token z panelu sieci'} />
              </label>
              <p className="text-gray-600">{program.help}</p>
              <label className="flex items-start gap-2 rounded-lg bg-amber-50 p-3 text-amber-950">
                <input required type="checkbox" className="mt-1 h-4 w-4 shrink-0 accent-indigo-600" />
                <span>Potwierdzam akceptację konta w programie {program.program} i zgodę na rzeczywisty ruch oraz linki do wydarzeń z domeny <strong className="[overflow-wrap:anywhere]">test.inicjatywakatolicka.pl</strong>.</span>
              </label>
              <button type="submit" className="w-full rounded-lg bg-indigo-600 px-4 py-2.5 font-semibold text-white hover:bg-indigo-700 disabled:opacity-60">
                {enabled ? 'Sprawdź i zapisz zmiany' : 'Sprawdź i włącz linki'} · {program.name}
              </button>
            </fieldset>
          </form>
          {busy && <p role="status" className="text-gray-600">Łączenie z siecią…</p>}
          {result && <p role={result.ok ? 'status' : 'alert'} className={result.ok ? 'text-teal-800' : 'text-red-800'}>{result.detail}</p>}
        </>
      )}
    </section>
  );
}

export function NetworkSettingsPanel({ networks, canManage, refresh }: Props & { networks: NetworkSettings[] }) {
  return (
    <>
      <div className="space-y-1 rounded-lg bg-indigo-50 p-4 text-sm text-indigo-950">
        <h2 className="flex items-center gap-2 font-semibold"><LockKeyhole className="h-4 w-4" aria-hidden="true" /> Połączenia w IK Test</h2>
        <p>Po włączeniu linki do wydarzeń prowadzą do prawdziwego sklepu partnera. Przykłady „TEST IK” pozostają w symulatorze.</p>
        <p>{canManage ? 'Token wpisz tylko tutaj. Po zapisaniu nie będzie widoczny.' : 'Tylko główny administrator może zmieniać ustawienia i pobierać transakcje.'}</p>
      </div>
      <div className="grid items-start gap-4 md:grid-cols-2">
        {networks.map(item => <Connection key={item.network} item={item} canManage={canManage} refresh={refresh} />)}
      </div>
    </>
  );
}
