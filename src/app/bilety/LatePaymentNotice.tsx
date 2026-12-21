import Link from 'next/link';
import { AlertCircle } from 'lucide-react';
import { formatPln } from '@/lib/utils/polish';
import { latePaymentState, type LatePayment } from '@/lib/ticketSales';

type Props = {
  order: LatePayment & {
    order_number: string;
    event: { title: string };
    total?: string | number;
  };
  variant?: 'result' | 'card' | 'detail';
};

const support = 'media@inicjatywakatolicka.pl';

export function LatePaymentNotice({ order, variant = 'detail' }: Props) {
  const resolved = latePaymentState(order) === 'resolved';
  const subject = encodeURIComponent(`Wpłata za bilety – ${order.order_number}`);
  const Heading = variant === 'result' ? 'h1' : 'h2';
  const theme = variant === 'result' ? 'text-slate-100'
    : variant === 'card' ? 'rounded-2xl border border-amber-400/40 bg-amber-500/10 p-5 text-amber-50'
    : 'rounded-lg bg-amber-50 p-4 text-amber-950';

  return (
    <div role="status" className={`min-w-0 space-y-3 break-words ${theme}`}>
      <Heading className={variant === 'result' ? 'text-2xl font-bold' : 'flex items-center gap-2 text-lg font-semibold'}>
        {variant !== 'result' && <AlertCircle aria-hidden className="size-5 shrink-0" />}
        {resolved ? 'Zakończyliśmy wyjaśnianie wpłaty' : 'Wpłata do wyjaśnienia'}
      </Heading>
      <p className="text-sm">
        {order.event.title} · {order.order_number}{order.total != null && ` · ${formatPln(order.total)}`}
      </p>
      {resolved ? (
        <p>Obsługa zakończyła ręczne rozliczenie wpłaty. Aby poznać szczegóły, skontaktuj się z nami.</p>
      ) : (
        <p>
          Otrzymaliśmy wpłatę po zwolnieniu rezerwacji. Bilet nie został wystawiony.
          {' '}<strong>Nie płać ponownie.</strong> Sprawa trafiła do obsługi.
        </p>
      )}
      <div className={`flex flex-wrap items-center gap-x-5 gap-y-2 text-sm ${variant === 'result' ? 'justify-center' : ''}`}>
        <a className="break-all underline underline-offset-2" href={`mailto:${support}?subject=${subject}`}>{support}</a>
        {variant === 'card' && (
          <Link className="font-semibold underline underline-offset-2" href={`/bilety/zamowienie/${order.order_number}`}>Szczegóły zamówienia</Link>
        )}
      </div>
    </div>
  );
}
