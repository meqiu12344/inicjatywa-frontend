'use client';

import { Suspense, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { CheckCircle, Clock, AlertCircle } from 'lucide-react';
import { apiClient } from '@/lib/api/client';
import { isAwaitingPayment, isRefundPending, latePaymentState, TICKET_SALES_ENABLED, TICKET_TEST_ENABLED, type ExistingPayment } from '@/lib/ticketSales';
import { LatePaymentNotice } from '../LatePaymentNotice';
import { PendingOrderActions } from '../PendingOrderActions';
import { useAuthStore, useHydration } from '@/stores/authStore';

type Order = ExistingPayment & {
  tickets?: { status: string }[];
  event: { id: number; title: string };
};

function PaymentStatus({ cancelled }: { cancelled: boolean }) {
  const number = useSearchParams().get('order_number') || '';
  const { isAuthenticated: authenticated, user } = useAuthStore();
  const hydrated = useHydration();
  const client = useQueryClient();
  const validNumber = /^TKT-[a-zA-Z0-9-]+$/.test(number);
  const url = `/tickets/order/${number}/`;

  const order = useQuery({
    queryKey: ['payment-result', number, user?.id],
    queryFn: async () => {
      const response = await apiClient.get<Order>(url);
      if (response.data.order_number !== number) throw new Error('Nieprawidłowy numer zamówienia.');
      return response.data;
    },
    enabled: hydrated && authenticated && validNumber,
    staleTime: 0,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: true,
    refetchInterval: query => latePaymentState(query.state.data) === 'open' ? 60000
      : isRefundPending(query.state.data) ? 15000
      : isAwaitingPayment(query.state.data?.status) && query.state.dataUpdateCount < 15 ? 3000 : false,
  });
  const status = order.data?.status;
  const late = latePaymentState(order.data);
  const refundPending = isRefundPending(order.data);
  const paid = !late && !order.isError && !refundPending && status === 'paid';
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
    message = 'Sprawdź zamówienie na swoim koncie przed ponowieniem zakupu.';
  } else if (refundPending) {
    title = 'Zwrot w toku';
    message = 'Do czasu zakończenia zwrotu nie możesz użyć biletów z tego zamówienia.';
  } else if (paid) {
    title = 'Zakup udany!';
    message = TICKET_TEST_ENABLED ? 'Testowa płatność została potwierdzona. Nie pobraliśmy pieniędzy.' : 'Płatność została potwierdzona.';
  } else if (stopped) {
    title = status === 'failed' ? 'Płatność odrzucona' : status === 'expired' ? 'Zamówienie wygasło' : 'Zakup anulowany';
    message = 'Jeśli pieniądze zostały pobrane, nie płać ponownie. Sprawdź status w sekcji „Moje bilety”.';
  } else if (waiting) {
    title = order.data?.payment_review && !order.data.can_cancel ? 'Płatność wymaga wyjaśnienia'
      : cancelled && order.data?.can_cancel ? 'Zamówienie nadal oczekuje na płatność' : 'Czekamy na potwierdzenie płatności';
    message = cancelled && order.data?.can_cancel ? 'Możesz anulować zamówienie, aby zwolnić rezerwację.' : 'Nie ponawiaj zakupu. Status możesz sprawdzić również w sekcji „Moje bilety”.';
  } else if (status) {
    title = status === 'refunded' ? 'Zamówienie zwrócone' : 'Płatność niepotwierdzona';
    message = 'Sprawdź szczegóły swojego zamówienia.';
  }

  const Icon = paid ? CheckCircle : waiting || refundPending || order.isLoading ? Clock : AlertCircle;
  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 py-12 px-4 flex items-center justify-center">
      <div className="min-w-0 max-w-lg bg-slate-800 border border-slate-700 rounded-2xl p-8 text-center text-slate-200">
        <Icon className={`w-12 h-12 mx-auto mb-6 ${paid ? 'text-green-400' : 'text-amber-400'}`} />
        {late && order.data ? (
          <LatePaymentNotice order={order.data} variant="result" />
        ) : (
          <div role="status">
            <h1 className="text-2xl font-bold text-white mb-3">{title}</h1>
            <p>{message}</p>
            {order.data && <p className="mt-4 text-sm">{order.data.event.title} · {order.data.order_number}</p>}
          </div>
        )}
        {cancelled && waiting && order.data && !order.isError && (!order.data.payment_review || order.data.can_cancel) && (
          <PendingOrderActions order={order.data} dark />
        )}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-4">
          {hydrated && !authenticated && validNumber && (
            <Link href={`/logowanie?redirect=${encodeURIComponent(retryUrl)}`} className="btn-primary">Zaloguj się</Link>
          )}
          {stopped && TICKET_SALES_ENABLED && order.data && (
            <Link className="btn-primary" href={`/bilety/zakup/${order.data.event.id}`}>Wybierz bilety</Link>
          )}
          {(late === 'open' || waiting || refundPending || order.isError) && (
            <button type="button" className="underline" disabled={order.isFetching} onClick={() => order.refetch()}>Odśwież status</button>
          )}
          {order.data && <Link className="underline" href={`/bilety/zamowienie/${number}`}>Szczegóły zamówienia</Link>}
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
