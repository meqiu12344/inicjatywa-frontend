import { formatPln } from '@/lib/utils/polish';
import { warsawTime } from '@/lib/ticketSales';

interface Amounts {
  gross_cents: number;
  refunded_cents: number;
  after_refunds_cents: number;
  lost_dispute_cents?: number;
  after_disputes_cents?: number;
  fee_cents: number;
  charged_fee_cents: number | null;
  stripe_refunded_cents: number | null;
  fee_returned_cents: number | null;
  stripe_cost_cents: number | null;
}

export interface SettlementSummary extends Amounts {
  orders: number;
  unchecked: number;
  review: number;
  disputed: number;
  in_progress: number;
}

export interface SettlementRow extends Amounts {
  checked_at: string | null;
  review: boolean;
  disputed: boolean;
  in_progress: boolean;
}

function Amount({ title, cents, missing = 'Do uzgodnienia' }: {
  title: string; cents: number | null; missing?: string;
}) {
  return (
    <div>
      <dt className="text-xs text-slate-600">{title}</dt>
      <dd className={cents == null ? 'text-sm text-slate-600' : 'font-semibold tabular-nums text-slate-900'}>
        {cents == null ? missing : formatPln(cents / 100)}
      </dd>
    </div>
  );
}

function Breakdown({ data }: { data: Amounts }) {
  return (
    <>
      <dl className="grid gap-3 text-lg sm:grid-cols-2 lg:grid-cols-4">
        <Amount title="Sprzedaż brutto" cents={data.gross_cents} />
        <Amount title="Potwierdzone zwroty" cents={data.refunded_cents} />
        <Amount title="Przegrane spory" cents={data.lost_dispute_cents ?? null} />
        <Amount title="Saldo po zwrotach i sporach" cents={data.after_disputes_cents ?? null} />
      </dl>
      <dl className="mt-3 grid grid-cols-2 gap-3 border-t border-slate-200 pt-3 text-sm sm:grid-cols-3">
        <Amount title="Prowizja IK naliczona" cents={data.fee_cents} />
        <Amount title="Prowizja IK pobrana przez Stripe" cents={data.charged_fee_cents} />
        <Amount title="Zwrócona prowizja IK" cents={data.fee_returned_cents} />
        <Amount title="Zwroty według Stripe" cents={data.stripe_refunded_cents} />
        <Amount title="Opłaty Stripe za płatności" cents={data.stripe_cost_cents} missing="Brak pełnych danych" />
      </dl>
    </>
  );
}

export function SettlementPanel({ data }: { data: SettlementSummary }) {
  return (
    <section className="mb-6 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:p-5">
      <h2 className="mb-3 text-lg font-semibold text-slate-900">Rozliczenie sprzedaży</h2>
      {data.orders === 0 ? <p className="text-sm text-slate-600">Brak opłaconych zamówień.</p> : (
        <>
          <Breakdown data={data} />
          <p className="mt-3 text-xs leading-5 text-slate-600">
            Liczba opłaconych zamówień z uwzględnieniem zwrotów wynosi {data.orders}.
            Saldo pokazujemy przed potrąceniem prowizji i kosztów płatności. Kwoty wypłat sprawdzisz w Stripe.
          </p>
          {(data.review > 0 || data.unchecked > 0 || data.in_progress > 0 || data.disputed > 0) && (
            <ul className="mt-3 space-y-1 rounded-lg bg-amber-50 p-3 text-sm text-amber-950">
              {data.review > 0 && <li>Rozliczenia do sprawdzenia ({data.review}). Skontaktuj się z obsługą IK.</li>}
              {data.unchecked > 0 && <li>Zamówienia oczekujące na uzgodnienie ze Stripe ({data.unchecked}).</li>}
              {data.in_progress > 0 && <li>Zamówienia ze zwrotem w toku ({data.in_progress}).</li>}
              {data.disputed > 0 && <li>Zamówienia z otwartym sporem ({data.disputed}). Sprawdź szczegóły w Stripe.</li>}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

export function OrderSettlement({ data }: { data: SettlementRow }) {
  return (
    <div className="mt-4 rounded-lg bg-slate-50 p-3">
      <Breakdown data={data} />
      <p className="mt-3 text-xs text-slate-600">
        {data.checked_at
          ? `Ostatni odczyt ze Stripe ${warsawTime(data.checked_at)} (czas polski)`
          : 'Oczekuje na uzgodnienie ze Stripe.'}
      </p>
      {data.review && <p className="mt-1 text-sm font-medium text-amber-900">Rozliczenie wymaga sprawdzenia. Skontaktuj się z obsługą IK.</p>}
      {data.disputed && <p className="mt-1 text-sm font-medium text-amber-900">Otwarty spór. Sprawdź szczegóły w Stripe.</p>}
    </div>
  );
}
