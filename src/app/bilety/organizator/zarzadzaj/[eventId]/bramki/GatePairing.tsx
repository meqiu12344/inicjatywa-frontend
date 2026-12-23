'use client';

import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Copy, Smartphone } from 'lucide-react';
import { apiClient } from '@/lib/api/client';

export type PairingTarget = { id: number; name: string; token?: string; pollUntil: number; attempt: number };
type Props = { eventId: string; target: PairingTarget; onRetry: () => void; onHide: () => void };
type Invitation = { device_id: number; code: string; expires_in: number };

export function GatePairing({ eventId, target, onRetry, onHide }: Props) {
  const [seconds, setSeconds] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const [manual, setManual] = useState(false);
  const [copied, setCopied] = useState('');
  const [linkMessage, setLinkMessage] = useState('');
  const canvas = useRef<HTMLCanvasElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const { id, name, token } = target;

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView?.({ block: 'start', behavior: 'instant' });
    const request = new AbortController();
    let timer: number | undefined;
    async function prepare() {
      if (!/^[1-9]\d{0,16}$/.test(eventId)) throw new Error();
      const start = Date.now();
      const { data } = await apiClient.post<Invitation>(
        `/tickets/organizer/event/${eventId}/gates/pairing/`, { device_id: id }, { signal: request.signal },
      );
      if (request.signal.aborted || !canvas.current) return;
      if (data.device_id !== id || !Number.isInteger(data.expires_in) || data.expires_in < 1
        || typeof data.code !== 'string' || !/^[A-Za-z0-9_:.~-]{20,400}$/.test(data.code)) throw new Error();
      const deadline = start + Math.min(data.expires_in, 180) * 1000;
      // Only the one-use invitation is drawn, locally. The phone removes the fragment before pairing.
      const url = window.location.origin + '/bilety/skaner/' + eventId + '#pair=' + encodeURIComponent(data.code);
      const element = canvas.current;
      await QRCode.toCanvas(element, url, { width: 512, margin: 4, errorCorrectionLevel: 'M' });
      if (request.signal.aborted) return;
      // qrcode also sets the CSS size. Keep the high-resolution bitmap inside the card.
      element.style.width = '100%';
      element.style.height = 'auto';
      const tick = () => {
        const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
        setSeconds(remaining);
        if (!remaining) window.clearInterval(timer);
      };
      timer = window.setInterval(tick, 1000);
      tick();
    }
    void prepare().catch(() => { if (!request.signal.aborted) setFailed(true); });
    return () => {
      request.abort();
      window.clearInterval(timer);
    };
  }, [eventId, id]);

  const ready = seconds !== null && seconds > 0;
  return (
    <section aria-labelledby="gate-pair-title" className="mb-6 rounded-2xl border border-indigo-200 bg-white p-4 shadow-sm sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <h2 id="gate-pair-title" ref={heading} tabIndex={-1}
          className="min-w-0 scroll-mt-32 break-words text-lg font-bold text-gray-950 outline-none">Kod QR · {name}</h2>
        <button type="button" onClick={onHide} className="min-h-11 shrink-0 rounded px-1 py-1 text-sm font-semibold text-indigo-700 hover:underline">Ukryj kod</button>
      </div>
      <div className="mt-4 grid items-center gap-4 sm:grid-cols-[14rem_1fr] sm:gap-6">
        <div className="mx-auto w-full max-w-56 rounded-xl border border-gray-200 bg-white p-1 text-center">
          {!failed && seconds !== 0 && <canvas ref={canvas} hidden={!ready} aria-label="Kod QR do połączenia telefonu" />}
          {!ready && <div className="flex aspect-square flex-col items-center justify-center gap-3 px-3 text-sm text-gray-700">
            <Smartphone className="size-8 text-indigo-600" aria-hidden />
            <p role="status">{failed ? 'Nie udało się przygotować kodu. Sprawdź połączenie i stan bramki.'
              : seconds === 0 ? 'Kod QR wygasł.' : 'Przygotowujemy kod QR…'}</p>
            {(failed || seconds === 0) && <button type="button" onClick={onRetry}
              className="min-h-11 rounded-lg bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-700">
              {failed ? 'Spróbuj ponownie' : 'Wygeneruj nowy kod'}
            </button>}
          </div>}
        </div>
        <div className="space-y-3 text-sm leading-6 text-gray-800">
          {ready && <p className="inline-flex rounded-full bg-indigo-50 px-3 py-1 font-semibold tabular-nums text-indigo-900">
            Kod ważny jeszcze {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
          </p>}
          <ol className="list-decimal space-y-1 pl-5 marker:font-semibold marker:text-indigo-700">
            <li>Zeskanuj kod aparatem telefonu obsługi. Potrzebny jest internet.</li>
            <li>Otwórz link i wybierz <strong>„Połącz bramkę”</strong>.</li>
            <li>Zezwól na dostęp do aparatu, aby skanować bilety.</li>
          </ol>
          <p className="text-xs leading-5 text-gray-600">Kod działa tylko raz. Ukrycie kodu go nie unieważnia. Aby cofnąć dostęp, wybierz „Wyłącz bramkę”.</p>
        </div>
      </div>
      {token && <div className="mt-4 border-t border-gray-200 pt-3 text-sm">
        <button type="button" aria-expanded={manual} onClick={() => setManual(!manual)}
          className="min-h-10 font-semibold text-indigo-700 hover:underline">
          {manual ? 'Ukryj token ręczny' : 'Pokaż token ręczny'}
        </button>
        {manual && <div className="space-y-2 rounded-xl bg-amber-50 p-3 text-amber-950">
          <p>Jeśli telefon nie odczytuje kodu QR, przekaż obsłudze link do skanera i osobno ten token. Po zamknięciu panelu token nie będzie już widoczny.</p>
          <button type="button" className="min-h-11 font-semibold underline" onClick={async () => {
            const link = window.location.origin + '/bilety/skaner/' + eventId;
            try { await navigator.clipboard.writeText(link); setLinkMessage('Skopiowano sam link.'); }
            catch { setLinkMessage(link); }
          }}>Kopiuj link do skanera</button>
          <p role="status" className="break-all">{linkMessage}</p>
          <code className="block select-all break-all rounded-lg border border-amber-200 bg-white p-3">{token}</code>
          <button type="button" onClick={async () => {
            try { await navigator.clipboard.writeText(token); setCopied('Skopiowano'); }
            catch { setCopied('Zaznacz i skopiuj token ręcznie.'); }
          }} className="inline-flex min-h-10 items-center gap-2 font-semibold"><Copy className="size-4" aria-hidden />
            {copied || 'Kopiuj token'}
          </button>
        </div>}
      </div>}
    </section>
  );
}
