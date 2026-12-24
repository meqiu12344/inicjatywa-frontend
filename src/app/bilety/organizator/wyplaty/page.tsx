'use client';

import Link from 'next/link';
import { SettlementPanel, type SettlementSummary } from '../Settlement';
import { Suspense, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import { useMutation, useQuery } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { CheckCircle2, ExternalLink, RefreshCw, Ticket, Wallet } from 'lucide-react';
import { useAuthStore, useHydration } from '@/stores/authStore';
import { apiClient } from '@/lib/api/client';
import { eventsApi } from '@/lib/api/events';
import {
  connectDestination, connectErrorMessage, isPayoutPilot, payoutHistoryOnly, payoutState, TICKET_PILOT_ORIGIN,
  TICKET_LIVE_ENABLED, TICKET_SALES_ENABLED, TICKET_TEST_ENABLED, type OrganizerPayouts,
} from '@/lib/ticketSales';

const unavailable = TICKET_SALES_ENABLED
  ? 'Nie można teraz skonfigurować tego konta Stripe. Skontaktuj się z obsługą IK.'
  : 'Panel wypłat jest obecnie niedostępny.';
const loading = <p role="status">Sprawdzamy status konta…</p>;

// Stripe wraca na stały adres. W karcie zapamiętujemy tylko identyfikatory
// i czas powrotu. Dostęp i tytuł zawsze potwierdzamy na koncie organizatora.
const returnKey = 'ik:payout-return';
const center = '/bilety/organizator/centrum';

function usePayoutContext(userId?: number) {
  const search = useSearchParams();
  const expired = search.get('refresh') === 'true';
  const returned = expired || search.get('success') === 'true';
  const ids = search.getAll('event');
  let id = ids.length === 0 ? null : ids.length === 1 ? ids[0] : '';
  if (returned) {
    id = '';
    try {
      const entry = JSON.parse(sessionStorage.getItem(returnKey) || 'null');
      const age = Date.now() - entry?.time;
      if (userId && entry?.userId === userId && age >= 0 && age < 2 * 60 * 60 * 1000) {
        id = entry.id === null || typeof entry.id === 'string' ? entry.id : '';
      }
    } catch { /* Bez dostępu do pamięci poproś o ponowny wybór. */ }
  }
  if (id !== null && (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id)))) id = '';
  const query = returned ? (expired ? '?refresh=true' : '?success=true') : id === null ? '' : '?event=' + id;
  return { id, expired, returned, query };
}

function SalesReturn({ userId }: { userId: number }) {
  const { id } = usePayoutContext(userId);
  const mine = useQuery({
    queryKey: ['my-events', 'all', userId],
    queryFn: () => eventsApi.getAllMyEvents(),
    enabled: !!id, retry: 1, staleTime: 0, refetchOnMount: 'always',
  });
  if (id && mine.isFetching) return <span role="status">Sprawdzamy dostęp do wydarzenia…</span>;
  const event = id && mine.isFetchedAfterMount && !mine.isError
    ? mine.data?.find(item => String(item.id) === id) : undefined;
  const href = id === null ? center : center + '?event=' + (event?.id ?? '');
  return (
    <Link href={href} prefetch={false}
      className="inline-flex min-h-11 items-center gap-2 break-words font-semibold text-indigo-700 hover:underline">
      <Ticket className="h-5 w-5 shrink-0" aria-hidden />
      {event ? 'Wróć do sprzedaży · ' + event.title
        : id !== null ? 'Wybierz wydarzenie ponownie w Centrum sprzedaży' : 'Centrum sprzedaży biletów'}
    </Link>
  );
}

function StripeStatus({ userId }: { userId: number }) {
  const { id, expired, returned } = usePayoutContext(userId);
  const manualRefresh = useRef(false);
  const status = useQuery({
    queryKey: ['organizer-payouts', userId],
    queryFn: async () => {
      const { data } = await apiClient.get<OrganizerPayouts & { settlement?: SettlementSummary }>('/tickets/organizer/payouts/', {
        params: returned || manualRefresh.current ? { refresh: true } : undefined,
      });
      return data;
    },
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  const connect = useMutation({
    mutationFn: async (account: OrganizerPayouts) => {
      const { data } = await apiClient.post<{ url: string }>('/tickets/organizer/connect-stripe/');
      const url = connectDestination(account, data.url);
      if (!url) throw new Error('Nieprawidłowy link do Stripe.');
      if (useAuthStore.getState().user?.id !== userId) return;
      try {
        sessionStorage.removeItem(returnKey);
        sessionStorage.setItem(returnKey, JSON.stringify({ userId, id, time: Date.now() }));
      } catch { /* Brak pamięci nie blokuje konfiguracji konta. */ }
      window.location.assign(url);
    },
    retry: false,
  });
  const refresh = (
    <button
      type="button"
      className="inline-flex items-center gap-2 rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium hover:bg-gray-50 disabled:opacity-50"
      disabled={connect.isPending || connect.isSuccess}
      onClick={() => {
        connect.reset();
        manualRefresh.current = true;
        void status.refetch();
      }}
    >
      <RefreshCw className="h-4 w-4" aria-hidden="true" />
      Odśwież status
    </button>
  );
  if (status.isFetching) return loading;
  const data = status.data;
  if (isAxiosError(status.error) && status.error.response?.status === 403) {
    if (!TICKET_SALES_ENABLED) return <p>{unavailable}</p>;
    return <p role="alert">Do połączenia ze Stripe potrzebujesz zatwierdzonego konta organizatora i potwierdzonego adresu e-mail.</p>;
  }
  if (status.isError || !data) return (
    <>
      <p className="mb-4" role="alert">Nie udało się sprawdzić statusu konta Stripe. Spróbuj ponownie.</p>
      {refresh}
    </>
  );

  const state = payoutState(data);
  if (state === 'simulation') return <p>Zakupy działają w trybie symulacji. Podłączenie konta Stripe nie jest potrzebne.</p>;
  const historyOnly = payoutHistoryOnly(data);
  if (state === 'disabled' && !historyOnly) return <p>{unavailable}</p>;

  const account = data.payout_account;
  const pilot = isPayoutPilot(data);
  return (
    <section className="space-y-4">
      <h2 className="text-xl font-semibold text-gray-900">Stripe Connect</h2>
      {pilot && (
        <div className="rounded-lg bg-sky-50 p-4 text-sm text-sky-950">
          <p className="font-semibold">Pilotaż wypłat • Sprzedaż biletów jest wyłączona</p>
          <p className="mt-1">Konfigurujesz rzeczywiste konto Stripe organizatora. Połączenie konta nie uruchomi sprzedaży biletów w portalu.</p>
        </div>
      )}
      {TICKET_LIVE_ENABLED && !historyOnly && (
        <p className="rounded-lg bg-sky-50 p-4 text-sm text-sky-950">
          To rzeczywiste konto Stripe organizatora. Po aktywacji płatności i wypłat przygotuj bilety w Centrum sprzedaży.
          IK zatwierdza sprzedawcę osobno dla każdego wydarzenia.
        </p>
      )}
      {TICKET_TEST_ENABLED && (
        <p className="rounded-lg bg-amber-50 p-4 text-sm text-amber-950">
          Tryb testowy. W formularzu Stripe podawaj wyłącznie dane testowe. Płatności i wypłaty są symulowane.
        </p>
      )}
      <div role="status">
        {historyOnly ? (
          <p>Możesz sprawdzić stan konta i rozliczenia. Konfiguracja Stripe jest zamknięta.
            {!TICKET_SALES_ENABLED && ' Sprzedaż biletów przez portal jest wyłączona.'}
          </p>
        ) : state === 'ready' ? (
          <p className="flex items-center gap-2 font-semibold text-emerald-800">
            <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
            {pilot ? 'Konto Stripe jest przygotowane do pilotażu.'
              : TICKET_TEST_ENABLED ? 'Konto jest gotowe do przyjmowania płatności testowych.' : 'Konto jest gotowe do przyjmowania płatności.'}
          </p>
        ) : expired ? (
          <p>Poprzedni link do Stripe wygasł lub został już użyty. Kliknij poniżej, aby uzyskać nowy link.</p>
        ) : state === 'new' ? (
          <p>Sprzedaż biletów przez IK wymaga konta Stripe z aktywnymi płatnościami i wypłatami. Kliknij „Połącz konto Stripe”, aby założyć konto organizatora. Po wypełnieniu formularza wrócisz na tę stronę.</p>
        ) : state === 'pending' ? (
          <p>Stripe otrzymał dane. Konto czeka na aktywację. Sprawdź w Stripe, czy trzeba coś uzupełnić.</p>
        ) : (
          <p>Konfiguracja konta jest niepełna. Dokończ formularz w Stripe.</p>
        )}
      </div>
      {account?.connected && (
        <dl className="divide-y divide-gray-100 text-sm">
          {[
            { label: 'Dane organizatora', value: account.details_submitted ? 'Przesłane' : 'Do uzupełnienia' },
            { label: pilot || historyOnly ? 'Płatności na koncie Stripe' : 'Płatności', value: account.charges_enabled ? 'Aktywne' : 'Nieaktywne' },
            { label: pilot || historyOnly ? 'Wypłaty z konta Stripe' : 'Wypłaty', value: account.payouts_enabled ? 'Aktywne' : 'Nieaktywne' },
          ].map(({ label, value }) => (
            <div className="flex flex-wrap justify-between gap-2 py-2" key={label}>
              <dt>{label}</dt>
              <dd className="font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {!historyOnly && connect.isError && (
        <p className="text-red-700" role="alert">
          {connectErrorMessage(isAxiosError<{ code?: unknown }>(connect.error) ? connect.error.response?.data?.code : undefined)}
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        {(state === 'new' || state === 'pending' || state === 'incomplete') && (
          <button
            type="button"
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-700 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-800 disabled:opacity-50"
            disabled={connect.isPending || connect.isSuccess}
            onClick={() => connect.mutate(data)}
          >
            {connect.isPending || connect.isSuccess ? 'Otwieramy Stripe…' : state === 'new' ? 'Połącz konto Stripe' : 'Kontynuuj w Stripe'}
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
        {refresh}
      </div>
      {data.settlement && (historyOnly || state === 'ready' || data.settlement.orders > 0) && (
        <SettlementPanel data={data.settlement} />
      )}
    </section>
  );
}

function PayoutPanel() {
  const { query } = usePayoutContext();
  const { user, isAuthenticated, isOrganizer, profile } = useAuthStore();
  const hydrated = useHydration();
  if (!TICKET_SALES_ENABLED && !TICKET_PILOT_ORIGIN) return <p>{unavailable}</p>;
  if (!hydrated) return loading;
  if (!TICKET_SALES_ENABLED && (!user || !isAuthenticated || !isOrganizer() || !profile?.email_verified)) {
    return <p>{unavailable}</p>;
  }
  if (!user || !isAuthenticated) return (
    <Link className="text-indigo-700 underline" href={'/logowanie?redirect=' + encodeURIComponent('/bilety/organizator/wyplaty' + query)}>
      Zaloguj się, aby otworzyć panel wypłat.
    </Link>
  );
  if (!isOrganizer()) return <p>Do konfiguracji wypłat potrzebujesz uprawnień organizatora.</p>;
  if (!profile?.email_verified) return (
    <p>Przed konfiguracją wypłat potwierdź adres e-mail w <Link className="text-indigo-700 underline" href="/profil">swoim profilu</Link>.</p>
  );
  return <StripeStatus key={user.id} userId={user.id} />;
}

export default function OrganizerPayoutPage() {
  const { isAuthenticated, isOrganizer, user } = useAuthStore();
  const hydrated = useHydration();
  return (
    <div className="min-h-screen bg-gray-50 py-12 px-4">
      <div className="max-w-3xl mx-auto">
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-8">
          <div className="flex items-center gap-3 mb-6">
            <Wallet className="w-8 h-8 text-indigo-600" />
            <h1 className="text-3xl font-bold text-gray-900">Panel wypłat</h1>
          </div>
          <Suspense fallback={loading}>
            <PayoutPanel />
          </Suspense>
          <nav aria-label="Nawigacja organizatora" className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-1">
            {hydrated && isAuthenticated && user && isOrganizer() && (
              <Suspense fallback={null}><SalesReturn key={user.id} userId={user.id} /></Suspense>
            )}
            <Link href="/moje-wydarzenia" className="inline-flex min-h-11 items-center text-indigo-600 hover:underline">
              ← Wróć do moich wydarzeń
            </Link>
          </nav>
        </div>
      </div>
    </div>
  );
}
