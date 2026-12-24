'use client';

import { Suspense, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { CheckCircle, Clock, AlertCircle } from 'lucide-react';
import { apiClient } from '@/lib/api/client';
import { DISPUTE_HOLD_MESSAGE, hasDisputeHold, isAwaitingPayment, isRefundPending, latePaymentState, TICKET_SALES_ENABLED, TICKET_TEST_ENABLED, type ExistingPayment } from '@/lib/ticketSales';
import { LatePaymentNotice } from '../LatePaymentNotice';
import { refundMessage } from '../RefundNotice';
import { PendingOrderActions } from '../PendingOrderActions';
import { useAuthStore, useHydration } from '@/stores/authStore';
import { closeAttempt } from './selection';

type Order = ExistingPayment & {
  tickets?: { status: string; ticket_code?: string; order_number?: string; order_status?: string; ticket_type?: { name: string } }[];
  event: { id: number; title: string };
};

function PaymentStatus({ cancelled }: { cancelled: boolean }) {
  const numbers = useSearchParams().getAll('order_number');
  const number = numbers.length === 1 ? numbers[0] : '';
  const { isAuthenticated: authenticated, user } = useAuthStore();
  const hydrated = useHydration();
  const client = useQueryClient();
  const validNumber = /^TKT-[a-zA-Z0-9-]{1,60}$/.test(number);
  const allowed = hydrated && authenticated && !!user?.id && validNumber;
  const url = `/tickets/order/${number}/`;

  const order = useQuery({
    queryKey: ['payment-result', number, user?.id],
    queryFn: async context => {
      const response = await apiClient.get<Order>(url, { params: { buyer: 1 }, signal: context?.signal });
      if (response.data.order_number !== number) throw new Error('Nieprawidłowy numer zamówienia.');
      return response.data;
    },
    enabled: allowed,
    staleTime: 0,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: true,
    refetchInterval: query => latePaymentState(query.state.data) === 'open' ? 60000
      : isRefundPending(query.state.data) ? 15000
      : isAwaitingPayment(query.state.data?.status) && query.state.dataUpdateCount < 15 ? 3000 : false,
  });
  // A disabled query can still contain a previous result. Never show that result
  // after logout, an access denial, or a switch to another order.
  const data = allowed && !order.isError && order.data?.order_number === number ? order.data : undefined;
  const status = data?.status;
  const late = latePaymentState(data);
  const refundPending = isRefundPending(data);
  const refund = refundMessage(data);
  const held = hasDisputeHold(data);
  const paid = !held && !late && !order.isError && !refund && status === 'paid';
  const available = paid ? data?.tickets?.filter(ticket => ticket.status === 'valid'
    && (!ticket.order_number || ticket.order_number === number)
    && (!ticket.order_status || ticket.order_status === 'paid')
    && ticket.ticket_code && /^[a-zA-Z0-9_-]+$/.test(ticket.ticket_code)) ?? [] : [];
  const waiting = !late && isAwaitingPayment(status);
  const stopped = !late && !order.isError && (status === 'cancelled' || status === 'expired' || status === 'failed');
  const retryUrl = `/bilety/zakup/${cancelled ? 'anulowano' : 'sukces'}?order_number=${number}`;
  useEffect(() => {
    if (user?.id && data && !order.isFetching && order.isFetchedAfterMount) closeAttempt(user.id, data);
  }, [user?.id, data, order.isFetching, order.isFetchedAfterMount]);
  useEffect(() => {
    if (!status || waiting) return;
    for (const key of ['my-tickets', 'my-pending-orders', 'ticket-catalog', 'order-detail']) {
      void client.invalidateQueries({ queryKey: [key] });
    }
  }, [status, waiting, client, refundPending, late]);

  let title = 'Sprawdzamy status płatności';
  let message = 'Poczekaj chwilę…';
  if (!validNumber) {
    title = 'Brakuje poprawnego numeru zamówienia';
    message = 'Sprawdź swoje zamówienia w sekcji „Moje bilety”.';
  } else if (hydrated && !authenticated) {
    title = 'Zaloguj się, aby sprawdzić płatność';
    message = 'Użyj konta, na którym złożono zamówienie.';
  } else if (order.isError) {
    title = 'Nie udało się potwierdzić płatności';
    message = 'Upewnij się, że używasz konta z zakupu. Sprawdź „Moje bilety” przed ponowieniem zamówienia.';
  } else if (held) {
    title = 'Status biletu';
    message = DISPUTE_HOLD_MESSAGE;
  } else if (refund) {
    ({ title, message } = refund);
  } else if (paid) {
    title = 'Zakup udany!';
    message = TICKET_TEST_ENABLED ? 'Testowa płatność została potwierdzona. Nie pobraliśmy pieniędzy.' : 'Płatność została potwierdzona.';
  } else if (stopped) {
    title = status === 'failed' ? 'Płatność odrzucona' : status === 'expired' ? 'Zamówienie wygasło' : 'Zakup anulowany';
    message = 'Jeśli pieniądze zostały pobrane, nie płać ponownie. Sprawdź status w sekcji „Moje bilety”.';
  } else if (waiting) {
    title = data?.payment_review && !data.can_cancel ? 'Płatność wymaga wyjaśnienia'
      : cancelled && data?.can_cancel ? 'Zamówienie nadal oczekuje na płatność' : 'Czekamy na potwierdzenie płatności';
    message = cancelled && data?.can_cancel ? 'Możesz anulować zamówienie, aby zwolnić rezerwację.' : 'Nie ponawiaj zakupu. Status możesz sprawdzić również w sekcji „Moje bilety”.';
  } else if (status) {
    title = 'Płatność niepotwierdzona';
    message = 'Sprawdź szczegóły swojego zamówienia.';
  }

  const Icon = paid ? CheckCircle : waiting || refundPending || order.isLoading ? Clock : AlertCircle;
  return (
    <div className="flex min-h-[65vh] items-center justify-center bg-slate-50 px-4 py-10">
      <div className="w-full min-w-0 max-w-lg break-words rounded-2xl border border-slate-200 bg-white p-5 text-center text-slate-700 shadow-sm sm:p-8">
        <Icon aria-hidden className={`mx-auto mb-5 h-12 w-12 ${paid ? 'text-emerald-700' : 'text-amber-700'}`} />
        {late && data ? (
          <LatePaymentNotice order={data} variant="result" />
        ) : (
          <div role="status">
            <h1 className="mb-3 text-2xl font-bold text-slate-950">{title}</h1>
            <p>{message}</p>
            {data && <p className="mt-4 text-sm">{data.event.title} · {data.order_number}</p>}
            {paid && data?.delivery_email && (
              <p className="mt-2 break-all text-sm">Adres do wysyłki potwierdzenia <strong>{data.delivery_email}</strong></p>
            )}
          </div>
        )}
        {cancelled && waiting && data && (!data.payment_review || data.can_cancel) && (
          <PendingOrderActions order={data} />
        )}
        {available.length === 1 ? (
          <Link className="mt-6 inline-flex min-h-11 items-center justify-center rounded-xl bg-sky-800 px-5 py-3 font-semibold text-white hover:bg-sky-900"
            href={`/bilety/${available[0].ticket_code}`} prefetch={false}>
            Pokaż kupione bilety · Kod QR
          </Link>
        ) : available.length > 1 ? (
          <details className="mt-6">
            <summary className="min-h-11 cursor-pointer rounded-xl bg-sky-800 px-4 py-3 font-semibold text-white hover:bg-sky-900">
              Pokaż kupione bilety ({available.length})
            </summary>
            <ul className="mt-2 divide-y divide-slate-200 text-left">
              {available.map(ticket => (
                <li key={ticket.ticket_code}>
                  <Link href={`/bilety/${ticket.ticket_code}`} prefetch={false}
                    className="flex min-h-11 flex-wrap items-center justify-between gap-2 rounded-lg px-2 py-3 hover:bg-sky-50">
                    <span className="min-w-0 break-words font-medium">{ticket.ticket_type?.name || 'Bilet'}
                      <span className="block break-all font-mono text-sm text-slate-600">{ticket.ticket_code}</span>
                    </span>
                    <span className="text-sm font-semibold text-sky-800 underline">Pokaż kod QR</span>
                  </Link>
                </li>
              ))}
            </ul>
          </details>
        ) : null}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-4 text-sky-800">
          {hydrated && !authenticated && validNumber && (
            <Link href={`/logowanie?redirect=${encodeURIComponent(retryUrl)}`} className="btn-primary">Zaloguj się</Link>
          )}
          {stopped && TICKET_SALES_ENABLED && data && (
            <Link className="btn-primary" href={`/bilety/zakup/${data.event.id}`}>Wybierz bilety</Link>
          )}
          {allowed && (late === 'open' || waiting || refundPending || order.isError) && (
            <button type="button" className="underline" disabled={order.isFetching} onClick={() => order.refetch()}>Odśwież status</button>
          )}
          {data && <Link className="underline" href={`/bilety/zamowienie/${number}`}>Szczegóły zamówienia</Link>}
          <Link className="inline-flex min-h-11 items-center rounded-xl border border-sky-200 bg-sky-50 px-4 font-semibold hover:bg-sky-100" href="/moje-bilety">Moje bilety</Link>
        </div>
      </div>
    </div>
  );
}

export function PaymentResult({ cancelled = false }: { cancelled?: boolean }) {
  return (
    <Suspense fallback={<p role="status">Ładowanie płatności…</p>}>
      <PaymentStatus cancelled={cancelled} />
    </Suspense>
  );
}
