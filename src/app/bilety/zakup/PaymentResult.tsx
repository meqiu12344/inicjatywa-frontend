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

type Order = ExistingPayment & {
  tickets?: { status: string }[];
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
  const waiting = !late && isAwaitingPayment(status);
  const stopped = !late && !order.isError && (status === 'cancelled' || status === 'expired' || status === 'failed');
  const retryUrl = `/bilety/zakup/${cancelled ? 'anulowano' : 'sukces'}?order_number=${number}`;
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
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 py-12 px-4 flex items-center justify-center">
      <div className="min-w-0 max-w-lg bg-slate-800 border border-slate-700 rounded-2xl p-8 text-center text-slate-200">
        <Icon className={`w-12 h-12 mx-auto mb-6 ${paid ? 'text-green-400' : 'text-amber-400'}`} />
        {late && data ? (
          <LatePaymentNotice order={data} variant="result" />
        ) : (
          <div role="status">
            <h1 className="text-2xl font-bold text-white mb-3">{title}</h1>
            <p>{message}</p>
            {data && <p className="mt-4 text-sm">{data.event.title} · {data.order_number}</p>}
            {paid && data?.delivery_email && (
              <p className="mt-2 break-all text-sm">Adres do wysyłki potwierdzenia <strong>{data.delivery_email}</strong></p>
            )}
          </div>
        )}
        {cancelled && waiting && data && (!data.payment_review || data.can_cancel) && (
          <PendingOrderActions order={data} dark />
        )}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-4">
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
          <Link className="btn bg-amber-400 text-slate-900 hover:bg-amber-300" href="/moje-bilety">Moje bilety</Link>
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
