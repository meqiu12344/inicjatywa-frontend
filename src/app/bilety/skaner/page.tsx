'use client';

import { useState, useEffect } from 'react';
import { ScanLine } from 'lucide-react';
import { checkGateAccess, getDeviceToken, getQueueLength } from '@/lib/gate/scanner';

type SavedGate = { eventId: number; pending: number; action: string };

export default function ScannerHome() {
  const [gates, setGates] = useState<SavedGate[]>([]);
  const [id, setId] = useState('');

  useEffect(() => {
    window.dispatchEvent(new window.Event('ik:scanner-ready'));
    let timer: number | undefined;
    const refresh = () => {
      window.clearTimeout(timer);
      const saved: SavedGate[] = [];
      let next = Infinity;
      try {
        // Zachowaj drogę do przekazania kolejki po usunięciu tokenu.
        const ids = new Set(Object.keys(window.localStorage)
          .map(key => Number(/^gate_(?:token|queue|refusals)_([1-9]\d*)$/.exec(key)?.[1]))
          .filter(Number.isSafeInteger));
        for (const eventId of ids) {
          const { expired, nextCheck } = checkGateAccess(eventId);
          const token = getDeviceToken(eventId);
          const pending = getQueueLength(eventId);
          if (!token && !pending) continue;
          if (nextCheck !== null) next = Math.min(next, nextCheck);
          const action = !token ? 'Przekaż skany do sprawdzenia' : expired ? 'Wyślij wcześniejsze skany' : 'Otwórz skaner';
          saved.push({ eventId, pending, action });
        }
      } catch { /* Przy zablokowanej pamięci nadal można podać numer wydarzenia. */ }
      setGates(saved);
      if (Number.isFinite(next)) timer = window.setTimeout(refresh, Math.min(next, 2_147_483_647));
    };
    refresh();
    window.addEventListener('storage', refresh);
    window.addEventListener('pageshow', refresh);
    document.addEventListener('visibilitychange', refresh);
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').then(async () => {
        const registration = await navigator.serviceWorker.ready;
        registration.active?.postMessage({ type: 'gate-ready' });
      }).catch(() => { /* Skanowanie online nie wymaga pamięci podręcznej. */ });
    }
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('storage', refresh);
      window.removeEventListener('pageshow', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);

  return (
    <div className="min-h-screen bg-gray-950 px-5 py-12 text-white">
      <section className="mx-auto max-w-md space-y-5 rounded-2xl bg-gray-900 p-6 ring-1 ring-gray-700">
        <ScanLine className="size-10 text-indigo-300" aria-hidden />
        <h1 className="text-2xl font-semibold">Wybierz wydarzenie</h1>
        {gates.map(({ eventId, action, pending }) => <a key={eventId} href={'/bilety/skaner/' + eventId}
          className="block rounded-lg bg-indigo-600 p-3 text-center">
          {action} · wydarzenie #{eventId}
          {pending > 0 && <span className="block text-sm">Niewysłane skany ({pending})</span>}
        </a>)}
        <p className="text-sm text-gray-300">Otwórz link otrzymany od organizatora lub wpisz numer wydarzenia. Przy pierwszym połączeniu potrzebujesz internetu i tokenu bramki.</p>
        <form action={'/bilety/skaner/' + id} className="space-y-4">
          <label className="block">Numer wydarzenia
            <input value={id} onChange={(e) => setId(e.target.value.replace(/\D/g, ''))}
              inputMode="numeric" pattern="[1-9][0-9]*" required maxLength={10}
              className="mt-2 w-full rounded-lg border border-gray-600 bg-gray-800 p-3" />
          </label>
          <button type="submit" className="w-full rounded-lg bg-indigo-600 p-3 font-semibold">Przejdź do skanera</button>
        </form>
      </section>
    </div>
  );
}
