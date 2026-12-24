'use client';

import { useEffect, useState } from 'react';
import { ticketQrUrl } from '@/lib/ticketQr';

// Przy zmianie biletu lub próby poprzednia grafika nie może wrócić na ekran.
export function TicketQrImage({ payload }: { payload: string }) {
  const [attempt, setAttempt] = useState(0);
  return <ImageAttempt key={payload + ':' + attempt} payload={payload} retry={() => setAttempt(n => n + 1)} />;
}

function ImageAttempt({ payload, retry }: { payload: string; retry: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    const timeout = window.setTimeout(() => { if (active) setFailed(true); }, 10000);
    async function generate() {
      try {
        const image = await ticketQrUrl(payload);
        if (active && image) setUrl(image);
        else if (active) setFailed(true);
      } catch {
        if (active) setFailed(true);
      } finally {
        window.clearTimeout(timeout);
      }
    }
    void generate();
    return () => { active = false; window.clearTimeout(timeout); };
  }, [payload]);

  if (failed) return (
    <div role="alert" className="w-[276px] max-w-full rounded-xl bg-amber-50 p-4 text-center text-sm text-amber-950">
      <p className="font-semibold">Nie udało się wyświetlić QR.</p>
      <p className="mt-2">Obsługa może wpisać ręcznie kod biletu widoczny poniżej.</p>
      <button type="button" className="mt-3 min-h-11 rounded-xl bg-sky-800 px-4 font-semibold text-white hover:bg-sky-900" onClick={retry}>
        Wygeneruj QR ponownie
      </button>
    </div>
  );
  return url ? (
    // QR powstaje lokalnie jako data URL i nie powinien przechodzić przez usługę przetwarzania obrazów.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} alt="Kod QR biletu" width={276} height={276} className="h-auto max-w-full" onError={() => setFailed(true)} />
  ) : (
    <p role="status" className="flex aspect-square w-[276px] max-w-full items-center justify-center rounded-xl bg-slate-50 text-sm text-slate-700">
      Generowanie kodu…
    </p>
  );
}
