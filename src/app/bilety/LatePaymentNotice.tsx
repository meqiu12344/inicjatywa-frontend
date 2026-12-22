import Link from 'next/link';
import { AlertCircle } from 'lucide-react';
import { formatPln } from '@/lib/utils/polish';
import { latePaymentState, warsawTime, type LatePayment } from '@/lib/ticketSales';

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
  const reported = warsawTime(order.late_payment_reported_at);
  const subject = encodeURIComponent(`Wpłata za bilety – ${order.order_number}`);
  const Heading = variant === 'result' ? 'h1' : 'h2';
  const theme = variant === 'result' ? 'text-slate-100'
    : variant === 'card' && resolved ? 'rounded-2xl border border-slate-600 bg-slate-800 p-5 text-slate-100'
    : variant === 'card' ? 'rounded-2xl border border-amber-400/40 bg-amber-500/10 p-5 text-amber-50'
    : 'rounded-lg bg-amber-50 p-4 text-amber-950';

  return (
    <div role="status" className={`min-w-0 space-y-3 break-words ${theme}`}>
      <Heading className={variant === 'result' ? 'text-2xl font-bold' : 'flex items-center gap-2 text-lg font-semibold'}>
        {variant !== 'result' && !resolved && <AlertCircle aria-hidden className="size-5 shrink-0" />}
        {resolved ? 'Wpłata rozliczona ręcznie' : 'Wpłata do wyjaśnienia'}
      </Heading>
      <p className="text-sm">
        {order.event.title} · {order.order_number}{order.total != null && ` · ${formatPln(order.total)}`}
      </p>
      {reported && <p className="text-sm">Zgłoszono {reported} (czas polski)</p>}
      {resolved ? (
        <p>Do tej wpłaty nie wystawiono biletu. Jeśli chcesz poznać szczegóły rozliczenia, napisz do obsługi.</p>
      ) : (
        <p>
          Otrzymaliśmy wpłatę, ale nie udało się wystawić biletu.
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
