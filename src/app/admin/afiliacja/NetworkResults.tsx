import { useState } from 'react';
import type { NetworkEvent, NetworkMetrics, NetworkPartner, NetworkReport } from '@/lib/api/affiliate-admin';

const money = new Intl.NumberFormat('pl-PL', { style: 'currency', currency: 'PLN' });
const columns = [
  { title: 'Kliknięcia', value: (row: NetworkMetrics) => row.clicks },
  { title: 'Zatwierdzone', value: (row: NetworkMetrics) => row.sales },
  { title: 'Oczekujące', value: (row: NetworkMetrics) => row.pending },
  { title: 'Odrzucone', value: (row: NetworkMetrics) => row.declined },
  { title: 'Sprzedaż', value: (row: NetworkMetrics) => money.format(Number(row.revenue)) },
  { title: 'Prowizja oczekująca', value: (row: NetworkMetrics) => money.format(Number(row.pending_commission)) },
  { title: 'Prowizja zatwierdzona', value: (row: NetworkMetrics) => money.format(Number(row.commission)) },
];

function ResultsTable({ title, rows }: { title: string; rows: (NetworkPartner | NetworkEvent)[] }) {
  return (
    <section className="rounded-xl border border-gray-200 bg-white shadow-sm">
      <h2 className="p-5 text-lg font-semibold">{title}</h2>
      <table className="block w-full text-sm lg:table">
        <thead className="hidden border-y border-gray-200 bg-gray-50 text-xs font-medium text-gray-600 lg:table-header-group">
          <tr>
            <th scope="col" className="px-5 py-3 text-left">{title}</th>
            {columns.map(col => <th key={col.title} scope="col" className="px-3 py-3 text-right">{col.title}</th>)}
          </tr>
        </thead>
        <tbody className="block divide-y divide-gray-100 border-t border-gray-100 lg:table-row-group">
          {rows.map(row => {
            const event = 'event_id' in row ? row : null;
            return (
              <tr key={event ? `${event.partner}-${event.event_id}-${event.host}` : row.partner}
                className="grid grid-cols-2 gap-3 p-5 sm:grid-cols-3 lg:table-row">
                <th scope="row" className="col-span-full min-w-0 text-left font-semibold [overflow-wrap:anywhere] lg:w-1/4 lg:px-5 lg:py-4">
                  {event ? event.event_title : row.partner_name}
                  <div className="mt-1 text-xs font-normal text-gray-600">
                    {event ? `${event.host} · #${event.event_id}` : row.partner === 'ebilet' ? 'Tradedoubler' : 'Awin'}
                  </div>
                </th>
                {columns.map(col => (
                  <td key={col.title} className="tabular-nums last:font-semibold last:text-teal-800 lg:px-3 lg:py-4 lg:text-right">
                    <span className="block text-xs font-normal text-gray-500 lg:hidden">{col.title}</span>
                    {col.value(row)}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

export function NetworkResults({ totals, partners, events }: NetworkReport) {
  const [limit, setLimit] = useState(20);
  return (
    <>
      <p className="rounded-lg border border-teal-200 bg-teal-50 p-4 text-sm text-teal-950">
        <strong>Raport sieci afiliacyjnych.</strong> Okres dotyczy daty kliknięcia w IK. Wartość sprzedaży obejmuje tylko zatwierdzone transakcje.
        Tradedoubler przesyła powiadomienia automatycznie. Transakcje Awin pobierzesz w ustawieniach sieci.
      </p>
      <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[columns[0], columns[4], columns[5], columns[6]].map(col => (
          <div key={col.title} className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
            <dt className="text-sm font-medium text-gray-600">{col.title}</dt>
            <dd className="mt-2 text-2xl font-bold tabular-nums">{col.value(totals)}</dd>
          </div>
        ))}
      </dl>
      <ResultsTable title="Partnerzy" rows={partners} />
      {events.length ? (
        <ResultsTable title="Wydarzenia" rows={events.slice(0, limit)} />
      ) : (
        <p role="status" className="rounded-lg bg-gray-100 p-4 text-sm text-gray-700">
          Brak kliknięć w linki sieci w tym okresie. Wyniki symulacji sprawdzisz osobno.
        </p>
      )}
      {events.length > limit && (
        <button type="button" className="w-full py-3 text-sm font-semibold text-indigo-700 hover:bg-indigo-50" onClick={() => setLimit(limit + 20)}>
          Pokaż więcej wydarzeń ({limit} z {events.length})
        </button>
      )}
    </>
  );
}
