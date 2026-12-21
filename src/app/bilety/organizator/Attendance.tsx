import type { TicketCounts } from '@/types';

const fields = [
  ['buyers', 'Kupujący'],
  ['orders', 'Zamówienia'],
  ['tickets', 'Bilety'],
  ['entries', 'Wejścia'],
  ['unused', 'Niewykorzystane'],
] as const;

export function Attendance({ counts }: { counts: TicketCounts }) {
  return (
    <section className="mb-6 rounded-xl border border-sky-100 bg-sky-50/60 p-4 sm:p-5">
      <h2 className="text-lg font-semibold text-slate-950">Bilety i frekwencja</h2>
      <dl className="my-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {fields.map(([key, label]) => (
          <div key={key} className="flex flex-col-reverse gap-1">
            <dt className="text-sm text-slate-600">{label}</dt>
            <dd className="text-2xl font-semibold tabular-nums text-sky-950">{counts[key]}</dd>
          </div>
        ))}
      </dl>
      <p className="text-sm leading-6 text-slate-600">
        Każde konto kupującego liczymy raz. Podajemy opłacone zamówienia i wydane bilety po odjęciu pełnych zwrotów.
        Wejścia liczymy według wykorzystanych biletów, również po synchronizacji skanów offline.
        Bilety zablokowane na czas zwrotu pomijamy wśród niewykorzystanych.
      </p>
    </section>
  );
}
