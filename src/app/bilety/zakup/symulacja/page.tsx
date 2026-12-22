'use client';

import { useState, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { apiClient, getErrorMessage } from '@/lib/api/client';
import { paymentNotice, TICKET_TEST_ENABLED } from '@/lib/ticketSales';
import { formatPln } from '@/lib/utils/polish';
import { useAuthStore, useHydration } from '@/stores/authStore';

type Outcome = 'success' | 'failed' | 'cancelled';
interface Order {
  order_number: string;
  status: string;
  checkout_mode: string;
  email_changed?: boolean;
  total: string;
  event: { title: string };
  tickets: { ticket_code: string; ticket_type: { name: string } }[];
}

function Simulation() {
  const number = useSearchParams().get('order_number') || '';
  const validNumber = /^TKT-[a-zA-Z0-9-]+$/.test(number);
  const router = useRouter();
  const hydrated = useHydration();
  const { profile, isAuthenticated, user } = useAuthStore();
  const verified = isAuthenticated && profile?.email_verified === true;
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const orderUrl = `/tickets/order/${number}/`;
  const { data: order, isLoading, isError, refetch } = useQuery({
    queryKey: ['simulation', number, user?.id],
    queryFn: async () => (await apiClient.get<Order>(orderUrl)).data,
    enabled: hydrated && verified && validNumber,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
  const eligible = verified && validNumber && !isError && order?.order_number === number
    && order.checkout_mode === 'simulation';

  const finish = async (outcome: Outcome) => {
    if (!eligible || order?.status !== 'pending' || order.email_changed || busy) return;
    setBusy(true);
    setMessage('');
    try {
      const result = outcome === 'cancelled'
        ? await apiClient.post(`${orderUrl}cancel/`)
        : await apiClient.post(`${orderUrl}simulate/`, { outcome });
      const page = result.data.status === 'paid' ? 'sukces' : 'anulowano';
      router.replace(`/bilety/zakup/${page}?order_number=${number}`);
    } catch (error) {
      setMessage(getErrorMessage(error, 'Nie udało się potwierdzić wyniku. Sprawdź status zamówienia.'));
      await refetch();
      setBusy(false);
    }
  };

  return (
    <div className="container-page max-w-xl">
      <section className="card space-y-5 p-6 sm:p-8">
        <h1 className="text-2xl">Symulacja płatności</h1>
        <p className="rounded-lg bg-amber-50 p-4 text-amber-900">{paymentNotice('simulation')}</p>
        {!hydrated || isLoading ? (
          <p role="status">Pobieranie zamówienia…</p>
        ) : !isAuthenticated && validNumber ? (
          <Link className="btn-primary" href={`/logowanie?redirect=${encodeURIComponent('/bilety/zakup/symulacja?order_number=' + number)}`}>
            Zaloguj się do konta kupującego
          </Link>
        ) : !eligible || !order ? (
          <p role="alert">Symulacja tego zamówienia jest niedostępna.</p>
        ) : (
          <>
            <div>
              <p className="text-sm text-slate-500">{order.order_number}</p>
              <h2 className="mt-1 text-lg">{order.event.title}</h2>
              <p className="mt-2">Liczba biletów — {order.tickets.length}</p>
              <p className="mt-1 text-xl font-bold">{formatPln(order.total)}</p>
            </div>
            {order.status === 'pending' && order.email_changed ? (
              <p role="status">Adres konta zmienił się po rezerwacji. <Link className="underline" href={`/bilety/zamowienie/${number}`}>Sprawdź i anuluj nieopłaconą rezerwację.</Link></p>
            ) : order.status === 'pending' ? (
              <fieldset className="flex flex-col gap-3" disabled={busy}>
                <button className="btn-primary" type="button" onClick={() => finish('success')}>Potwierdź płatność testową</button>
                <button className="btn border border-rose-200 text-rose-800 hover:bg-rose-50" type="button" onClick={() => finish('failed')}>
                  Symuluj odrzucenie płatności
                </button>
                <button className="btn text-slate-700 hover:bg-slate-100" type="button" onClick={() => finish('cancelled')}>Anuluj zamówienie</button>
              </fieldset>
            ) : (
              <Link className="btn-primary" href={`/bilety/zamowienie/${number}`}>Sprawdź wynik zamówienia</Link>
            )}
          </>
        )}
        {message && <p role="alert" className="text-red-700">{message}</p>}
      </section>
    </div>
  );
}

export default function TicketPaymentSimulationPage() {
  if (!TICKET_TEST_ENABLED) return <p className="container-page">Symulacja płatności jest niedostępna.</p>;
  return <Suspense fallback={<p role="status">Ładowanie…</p>}><Simulation /></Suspense>;
}
