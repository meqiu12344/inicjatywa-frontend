'use client';

import { offsetTime, warsawTime, type TicketPurchaseTerms } from '@/lib/ticketSales';
import { TicketDocumentNotice } from '@/app/bilety/TicketDocument';
import { ticketStartLabel } from '@/lib/ticketTime';
import { formatPln } from '@/lib/utils/polish';
import { useTicketDeadlines } from './useTicketDeadlines';

interface Props {
  terms: TicketPurchaseTerms;
  compact?: boolean;
}

export function PurchaseTerms({ terms, compact }: Props) {
  const { seller, accepted_at: accepted } = terms;
  useTicketDeadlines(accepted ? null : terms.refund_before);
  const open = terms.refund_open && (accepted || offsetTime(terms.refund_before) > Date.now());
  const linkStyle = 'text-indigo-700 underline underline-offset-2';
  const place = terms.location;
  const address = place && [place.address, [place.postal_code, place.city].filter(Boolean).join(' '),
    place.region, place.country].filter(Boolean).join(', ');

  return (
    <section className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm leading-6 text-slate-700 [overflow-wrap:anywhere]">
      <div>
        <h2 className="font-semibold text-slate-900">Sprzedawca · {seller.name}</h2>
        <p>{seller.kind === 'business'
          ? <>Przedsiębiorca · {seller.registration}</>
          : 'Sprzedawca nie jest przedsiębiorcą. Do umowy z nim nie stosuje się przepisów chroniących konsumenta w umowach z przedsiębiorcą.'}</p>
        {!compact && <p>{seller.address}</p>}
        <div className="flex flex-wrap gap-x-4">
          <a className={linkStyle} href={`mailto:${seller.email}`}>{seller.email}</a>
          <a className={linkStyle} href={`tel:${seller.phone.replace(/[^+0-9]/g, '')}`}>{seller.phone}</a>
        </div>
        {!compact && seller.complaints_address !== seller.address && <p>Adres do reklamacji · {seller.complaints_address}</p>}
      </div>
      <div className="border-t border-slate-200 pt-3">
        {!compact && <>
          {accepted && <h3 className="font-semibold">Oferta z chwili zakupu · {terms.title}</h3>}
          <p>Początek · {ticketStartLabel({ start_date: terms.starts_at, start_time_unknown: terms.start_time_unknown })}</p>
          {terms.ends_at && <p>Koniec · {ticketStartLabel({ start_date: terms.ends_at, start_time_unknown: terms.end_time_unknown })}</p>}
          {terms.participation && <p>Forma udziału · {terms.participation}</p>}
          {address && <p>Miejsce · {address}</p>}
          {accepted && !!terms.items?.length && (
            <ul className="my-3 divide-y divide-slate-200 rounded-lg bg-white px-3">
              {terms.items.map(item => (
                <li key={item.id} className="py-2">
                  <p className="font-semibold">{item.name} · {item.quantity} × {formatPln(item.price)}</p>
                  {item.description && <p className="whitespace-pre-line">{item.description}</p>}
                  <TicketDocumentNotice name={item.required_document} />
                </li>
              ))}
            </ul>
          )}
        </>}
        <p className="font-medium text-slate-900">
          {open
            ? <>Zwrot online {accepted ? 'był możliwy ' : ''}przed {warsawTime(terms.refund_before)} (czas polski).</>
            : accepted ? 'W chwili zamówienia termin zwrotu online już minął.' : 'Termin zwrotu online już minął.'}
        </p>
        {open && <p>Zwrot obejmuje całe zamówienie, jeśli wszystkie bilety są ważne i niewykorzystane.</p>}
        <p>Termin zwrotu online nie ogranicza praw ustawowych ani możliwości reklamacji.</p>
      </div>
      {!compact && <>
        <div>
          <h3 className="font-semibold text-slate-900">Odstąpienie od umowy</h3>
          <p className="whitespace-pre-line">{seller.withdrawal}</p>
        </div>
        {terms.sections.map(section => (
          <div key={section.heading}>
            <h3 className="font-semibold text-slate-900">{section.heading}</h3>
            <p>{section.text}</p>
          </div>
        ))}
        {terms.support && <p>Pomoc portalu · <a className={linkStyle} href={`mailto:${terms.support}`}>{terms.support}</a></p>}
      </>}
      <p className="text-xs leading-5 text-slate-600">
        {accepted
          ? <>Warunki {terms.version} · Akceptacja {warsawTime(accepted)} (czas polski)</>
          : <a className={linkStyle} href="/regulamin#bilety" target="_blank" rel="noopener noreferrer">
              Regulamin zakupu biletów · {terms.version} (nowa karta)
            </a>}
      </p>
    </section>
  );
}
