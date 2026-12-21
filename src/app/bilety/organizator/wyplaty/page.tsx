'use client';

import Link from 'next/link';
import { Suspense, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import { useMutation, useQuery } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { CheckCircle2, ExternalLink, RefreshCw, Wallet } from 'lucide-react';
import { useAuthStore, useHydration } from '@/stores/authStore';
import { apiClient } from '@/lib/api/client';
import { connectDestination, connectErrorMessage, payoutState, TICKET_SALES_ENABLED, TICKET_TEST_ENABLED, type OrganizerPayouts } from '@/lib/ticketSales';

const unavailable = 'Płatności Stripe są obecnie niedostępne. Skontaktuj się z administratorem platformy.';
const loading = <p role="status">Sprawdzamy status konta…</p>;

function StripeStatus({ userId }: { userId: number }) {
  const search = useSearchParams();
  const expired = search.get('refresh') === 'true';
  const returned = expired || search.get('success') === 'true';
  const manualRefresh = useRef(false);
  const status = useQuery({
    queryKey: ['organizer-payouts', userId],
    queryFn: async () => {
      const { data } = await apiClient.get<OrganizerPayouts>('/tickets/organizer/payouts/', {
        params: returned || manualRefresh.current ? { refresh: true } : undefined,
      });
      return data;
    },
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: false,
  });
  const connect = useMutation({
    mutationFn: async (account: OrganizerPayouts) => {
      const { data } = await apiClient.post<{ url: string }>('/tickets/organizer/connect-stripe/');
      const url = connectDestination(account, data.url);
      if (!url) throw new Error('Nieprawidłowy link do Stripe.');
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
  if (state === 'disabled') return <p>{unavailable}</p>;

  const account = data.payout_account;
  return (
    <section className="space-y-4">
      <h2 className="text-xl font-semibold text-gray-900">Stripe Connect</h2>
      {TICKET_TEST_ENABLED && (
        <p className="rounded-lg bg-amber-50 p-4 text-sm text-amber-950">
          Tryb testowy. W formularzu Stripe podawaj wyłącznie dane testowe. Płatności i wypłaty są symulowane.
        </p>
      )}
      <div role="status">
        {state === 'ready' ? (
          <p className="flex items-center gap-2 font-semibold text-emerald-800">
            <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
            {TICKET_TEST_ENABLED ? 'Konto jest gotowe do przyjmowania płatności testowych.' : 'Konto jest gotowe do przyjmowania płatności.'}
          </p>
        ) : expired ? (
          <p>Poprzedni link do Stripe wygasł lub został już użyty. Kliknij poniżej, aby uzyskać nowy link.</p>
        ) : state === 'new' ? (
          <p>Aby sprzedawać bilety na platformie, połącz konto organizatora ze Stripe. Po wypełnieniu formularza Stripe wrócisz na tę stronę.</p>
        ) : state === 'pending' ? (
          <p>Stripe otrzymał dane. Konto czeka na aktywację. Sprawdź w Stripe, czy trzeba coś uzupełnić.</p>
        ) : (
          <p>Konfiguracja konta jest niepełna. Dokończ formularz w Stripe, aby umożliwić zakup biletów.</p>
        )}
      </div>
      {account?.connected && (
        <dl className="divide-y divide-gray-100 text-sm">
          {[
            { label: 'Dane organizatora', value: account.details_submitted ? 'Przesłane' : 'Do uzupełnienia' },
            { label: 'Płatności', value: account.charges_enabled ? 'Aktywne' : 'Nieaktywne' },
            { label: 'Wypłaty', value: account.payouts_enabled ? 'Aktywne' : 'Nieaktywne' },
          ].map(({ label, value }) => (
            <div className="flex flex-wrap justify-between gap-2 py-2" key={label}>
              <dt>{label}</dt>
              <dd className="font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {connect.isError && (
        <p className="text-red-700" role="alert">
          {connectErrorMessage(isAxiosError<{ code?: unknown }>(connect.error) ? connect.error.response?.data?.code : undefined)}
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        {state !== 'ready' && (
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
    </section>
  );
}

function PayoutPanel() {
  const { user, isAuthenticated, isOrganizer, profile } = useAuthStore();
  const hydrated = useHydration();
  if (!TICKET_SALES_ENABLED) return <p>Panel wypłat jest obecnie niedostępny.</p>;
  if (!hydrated) return loading;
  if (!user || !isAuthenticated) return (
    <Link className="text-indigo-700 underline" href="/logowanie?redirect=/bilety/organizator/wyplaty">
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
          <Link href="/moje-wydarzenia" className="mt-6 inline-block text-indigo-600 hover:underline">
            ← Wróć do moich wydarzeń
          </Link>
        </div>
      </div>
    </div>
  );
}
