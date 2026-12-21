import { refundState, type RefundInfo } from '@/lib/ticketSales';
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
