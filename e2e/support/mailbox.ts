import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { E2E } from './env';

/**
 * Skrzynka testowa: backend E2E zapisuje maile do plików (Django filebased EmailBackend,
 * EMAIL_FILE_PATH = e2e/.run/emails). Każdy plik to jedno połączenie SMTP — kilka wiadomości
 * oddzielonych linią 79 myślników.
 */
export interface Email {
  to: string[];
  subject: string;
  /** Tekst wszystkich części (plain + html), zdekodowany. */
  body: string;
  links: string[];
}

const SEPARATOR = /\r?\n-{79}\r?\n/;

function decodeQuotedPrintable(input: string): string {
  const softBreaksRemoved = input.replace(/=\r?\n/g, '');
  const bytes: number[] = [];
  for (let i = 0; i < softBreaksRemoved.length; i += 1) {
    const char = softBreaksRemoved[i];
    const hex = softBreaksRemoved.slice(i + 1, i + 3);
    if (char === '=' && /^[0-9A-F]{2}$/i.test(hex)) {
      bytes.push(parseInt(hex, 16));
      i += 2;
    } else {
      bytes.push(...Buffer.from(char, 'utf-8'));
    }
  }
  return Buffer.from(bytes).toString('utf-8');
}

/** Nagłówki RFC 2047, np. =?utf-8?b?...?= albo =?utf-8?q?...?= */
function decodeHeader(value: string): string {
  return value
    .replace(/\?=\s+=\?/g, '?==?')
    .replace(/=\?([^?]+)\?([bqBQ])\?([^?]*)\?=/g, (_m, _charset, encoding: string, text: string) => {
      if (encoding.toLowerCase() === 'b') return Buffer.from(text, 'base64').toString('utf-8');
      return decodeQuotedPrintable(text.replace(/_/g, ' '));
    });
}

function parseHeaders(block: string): Record<string, string> {
  const headers: Record<string, string> = {};
  const unfolded = block.replace(/\r?\n[ \t]+/g, ' ');
  for (const line of unfolded.split(/\r?\n/)) {
    const index = line.indexOf(':');
    if (index > 0) headers[line.slice(0, index).trim().toLowerCase()] = line.slice(index + 1).trim();
  }
  return headers;
}

function splitHeadersAndBody(raw: string): [string, string] {
  const match = raw.match(/\r?\n\r?\n/);
  if (!match || match.index === undefined) return [raw, ''];
  return [raw.slice(0, match.index), raw.slice(match.index + match[0].length)];
}

/** Zwraca zdekodowany tekst wszystkich liści MIME. */
function decodeBody(headers: Record<string, string>, body: string): string {
  const contentType = headers['content-type'] || 'text/plain';
  const boundary = contentType.match(/boundary="?([^";]+)"?/i)?.[1];
  if (boundary) {
    return body
      .split(`--${boundary}`)
      .filter((part) => part.trim() && !part.startsWith('--'))
      .map((part) => {
        const [partHeaders, partBody] = splitHeadersAndBody(part.replace(/^\r?\n/, ''));
        return decodeBody(parseHeaders(partHeaders), partBody);
      })
      .join('\n');
  }
  const encoding = (headers['content-transfer-encoding'] || '').toLowerCase();
  if (encoding === 'quoted-printable') return decodeQuotedPrintable(body);
  if (encoding === 'base64') return Buffer.from(body.replace(/\s+/g, ''), 'base64').toString('utf-8');
  return body;
}

function parseMessage(raw: string): Email {
  const [headerBlock, body] = splitHeadersAndBody(raw.trim());
  const headers = parseHeaders(headerBlock);
  const text = decodeBody(headers, body);
  const links = Array.from(new Set(
    (text.match(/https?:\/\/[^\s"'<>]+/g) || []).map((link) => link.replace(/&amp;/g, '&').replace(/[.,)]+$/, '')),
  ));
  return {
    to: (headers.to || '').split(',').map((address) => decodeHeader(address).trim().toLowerCase()),
    subject: decodeHeader(headers.subject || ''),
    body: text,
    links,
  };
}

export class Mailbox {
  constructor(private readonly dir = path.join(E2E.runDir, 'emails')) {}

  all(): Email[] {
    if (!existsSync(this.dir)) return [];
    return readdirSync(this.dir)
      .sort()
      .flatMap((file) => readFileSync(path.join(this.dir, file), 'utf-8').split(SEPARATOR))
      .filter((chunk) => chunk.trim())
      .map(parseMessage);
  }

  /** Czeka na wiadomość do `to` (opcjonalnie z tematem pasującym do `subject`) i zwraca najnowszą. */
  async waitFor(to: string, { subject, timeout = 15_000 }: { subject?: RegExp; timeout?: number } = {}): Promise<Email> {
    const address = to.toLowerCase();
    const deadline = Date.now() + timeout;
    for (;;) {
      const matches = this.all().filter(
        (mail) => mail.to.some((recipient) => recipient.includes(address)) && (!subject || subject.test(mail.subject)),
      );
      if (matches.length) return matches[matches.length - 1];
      if (Date.now() > deadline) {
        const seen = this.all().map((mail) => `${mail.to.join(',')}: ${mail.subject}`).join('\n  ');
        throw new Error(`Brak maila do ${to}${subject ? ` o temacie ${subject}` : ''}. Wysłane:\n  ${seen || '(brak)'}`);
      }
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }

  /** Pierwszy link z maila pasujący do wzorca. */
  static link(mail: Email, pattern: RegExp): string {
    const link = mail.links.find((candidate) => pattern.test(candidate));
    if (!link) throw new Error(`W mailu „${mail.subject}” brak linku ${pattern}. Linki: ${mail.links.join(', ')}`);
    return link;
  }
}
