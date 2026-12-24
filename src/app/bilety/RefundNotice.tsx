import { canRefundOrder, hasDisputeHold, offsetTime, refundState, warsawTime, type RefundInfo, type RefundEligibility } from '@/lib/ticketSales';
import { formatPln } from '@/lib/utils/polish';

type Value = RefundInfo & { status: string; tickets?: { status: string }[] };

export function refundMessage(value?: Value) {
  const state = refundState(value);
  if (!state) return null;
  const confirmed = value?.refund_summary?.amount_cents ?? 0;
  const pending = value?.refund_summary?.pending_cents ?? 0;
  const title = {
    review: 'Zwrot wymaga wyjaśnienia',
    failed: 'Zwrot nie powiódł się',
    completed: 'Zwrot potwierdzony',
    processing: 'Zwrot w toku',
    partial: 'Częściowy zwrot',
  }[state];
  const message = [
    confirmed > 0 && `Potwierdzona kwota zwrotu za zamówienie wynosi ${formatPln(confirmed / 100)}.`,
    pending > 0 && `Czekamy na potwierdzenie zwrotu ${formatPln(pending / 100)}.`,
    state === 'processing' && 'Do zakończenia zwrotu nie możesz użyć biletów.',
    state === 'review' && 'Nie mamy potwierdzenia pełnego zwrotu. Skontaktuj się z obsługą IK i podaj numer zamówienia.',
    state === 'failed' && 'Jeśli zwrot jest nadal dostępny, możesz ponownie złożyć wniosek.',
    state === 'completed' && 'Bilety z tego zamówienia są nieważne.',
    state === 'partial' && 'Sprawdź ważność biletów w sekcji „Moje bilety”.',
  ].filter(Boolean).join(' ');
  return { title, message };
}

export function RefundNotice({ value, dark = false }: { value: Value; dark?: boolean }) {
  const notice = refundMessage(value);
  if (!notice) return null;
  const tone = dark ? 'bg-amber-400/10 text-amber-100' : 'bg-amber-50 text-amber-950';
  return (
    <div role="status" className={`my-3 rounded-lg p-4 text-sm ${tone}`}>
      <p className="font-semibold">{notice.title}</p>
      <p className="mt-1">{notice.message}</p>
      {value.refund_summary?.status === 'review' && (
        <a className="mt-2 inline-block break-all underline" href="mailto:media@inicjatywakatolicka.pl">media@inicjatywakatolicka.pl</a>
      )}
    </div>
  );
}

type RefundOrder = Value & RefundEligibility & { order_number: string };

function unavailableReason(order: RefundOrder) {
  if (hasDisputeHold(order)) return 'Wejście na bilet z tego zamówienia jest wstrzymane.';
  if (refundState(order) === 'review') return 'Trwa wyjaśnianie poprzedniego zwrotu.';
  if (refundState(order) === 'partial') return 'Część kwoty z tego zamówienia została już zwrócona.';
  if (order.status === 'pending' || order.status === 'processing') return 'Czekamy na potwierdzenie płatności.';
  if (order.status === 'cancelled') return 'Zamówienie zostało anulowane.';
  if (order.status === 'expired') return 'Rezerwacja wygasła.';
  if (order.status === 'failed') return 'Płatność została odrzucona.';
  if (order.status !== 'paid') return null;
  if (order.tickets?.some(ticket => ticket.status === 'used')) {
    return 'Co najmniej jeden bilet został wykorzystany. Zwrot online obejmuje całe zamówienie.';
  }
  if (offsetTime(order.refund_deadline) <= Date.now()) {
    return 'Termin zwrotu minął ' + warsawTime(order.refund_deadline) + ' (czas polski).';
  }
  return null;
}

export function RefundUnavailable({ order }: { order: RefundOrder }) {
  const state = refundState(order);
  if (canRefundOrder(order) || state === 'processing' || state === 'completed') return null;
  const reason = unavailableReason(order);
  const subject = encodeURIComponent('Zwrot biletów · ' + order.order_number);
  return (
    <section className="my-4 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
      <h2 className="font-semibold text-slate-950">Zwrot online jest niedostępny.</h2>
      {reason && <p>{reason}</p>}
      <p>Masz pytania? Napisz do obsługi IK na{' '}
        <a className="break-all font-semibold text-sky-800 underline" href={'mailto:media@inicjatywakatolicka.pl?subject=' + subject}>
          media@inicjatywakatolicka.pl
        </a> i podaj numer zamówienia <strong className="break-all">{order.order_number}</strong>.
      </p>
    </section>
  );
}
