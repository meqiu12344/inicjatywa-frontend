'use client';

import { useState, useEffect } from 'react';
import { ScanLine } from 'lucide-react';

export default function ScannerHome() {
  const [ids, setIds] = useState<string[]>([]);
  const [id, setId] = useState('');

  useEffect(() => {
    window.dispatchEvent(new window.Event('ik:scanner-ready'));
    const saved = Object.keys(window.localStorage)
      .map(key => /^gate_token_([1-9]\d*)$/.exec(key)?.[1])
      .filter((key): key is string => !!key);
    setIds(saved);
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').then(async () => {
        const registration = await navigator.serviceWorker.ready;
        registration.active?.postMessage({ type: 'gate-ready' });
      }).catch(() => { /* Skanowanie online nie wymaga pamięci podręcznej. */ });
    }
  }, []);

  return (
    <main className="min-h-screen bg-gray-950 px-5 py-12 text-white">
      <section className="mx-auto max-w-md space-y-5 rounded-2xl bg-gray-900 p-6 ring-1 ring-gray-700">
        <ScanLine className="size-10 text-indigo-300" />
        <h1 className="text-2xl font-semibold">Wybierz wydarzenie</h1>
        {ids.map(saved => <a key={saved} href={'/bilety/skaner/' + saved}
          className="block rounded-lg bg-indigo-600 p-3 text-center">Otwórz skaner wydarzenia #{saved}</a>)}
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
    </main>
  );
}
