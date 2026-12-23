'use client';

import { useQuery } from '@tanstack/react-query';
import { ExternalLink, LockKeyhole } from 'lucide-react';
import { apiClient } from '@/lib/api/client';
import { organizerStripeReady, payoutState, TICKET_TEST_ENABLED } from '@/lib/ticketSales';
import type { GuideData } from '@/app/bilety/organizator/centrum/guide';

export function useTicketStripeStatus(userId: number | undefined, enabled: boolean) {
  const { data, isError, isFetching, refetch } = useQuery({
    queryKey: ['ticket-setup', userId, null],
    queryFn: async ({ signal }) =>
      (await apiClient.get<GuideData>('/tickets/organizer/guide/', { signal })).data,
    enabled: !!userId && enabled,
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: true,
  });
  const ready = !!userId && enabled && !isError && organizerStripeReady(data)
    && (data?.checkout_mode === 'simulation' || (data?.email_verified === true && data.organizer_approved === true));
  return { data, ready, isError, isFetching, refetch };
}

export function TicketStripeRequirement({ status, recheckEvent }: {
  status: ReturnType<typeof useTicketStripeStatus>;
  recheckEvent?: () => void;
}) {
  const { data, isError, isFetching } = status;
  const state = data && payoutState(data);
  const needsProfile = data && (!data.organizer_approved || !data.email_verified);
  const canOpen = !isError && data && (needsProfile || state === 'new' || state === 'incomplete' || state === 'pending');
  return (
    <div className="mt-3 rounded-xl border border-sky-200 bg-sky-50 p-4 text-sm leading-6 text-sky-950">
      <strong className="flex items-center gap-2"><LockKeyhole size={17} aria-hidden />Bilety przez naszą platformę</strong>
      <p className="mt-1" role="status">
        {isFetching ? 'Sprawdzamy konto organizatora…'
          : isError || !data ? 'Nie udało się sprawdzić konta Stripe. Spróbuj ponownie.'
          : needsProfile ? 'Najpierw potwierdź adres e-mail i uzyskaj akceptację konta organizatora w IK.'
          : state === 'disabled' ? 'Konfiguracja sprzedaży biletów w IK jest obecnie niedostępna.'
          : state === 'pending' ? 'Stripe sprawdza Twoje dane. W panelu wypłat wybierz „Odśwież status”.'
          : state === 'ready' ? 'Sprawdź ponownie, czy możesz już skonfigurować bilety na to wydarzenie.'
          : 'Aby sprzedawać bilety w IK, połącz konto Stripe i aktywuj płatności oraz wypłaty. Konto utworzysz przez panel wypłat.'}
      </p>
      {canOpen && (
        <p className="mt-1">
          {TICKET_TEST_ENABLED && !needsProfile && 'W Stripe użyj wyłącznie danych testowych. '}
          Otworzymy nową kartę. Po zakończeniu wróć do tego formularza.
        </p>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
        {canOpen && (
          <a href={needsProfile ? '/profil' : '/bilety/organizator/wyplaty'} target="_blank" rel="noopener noreferrer"
            className="inline-flex min-h-10 items-center gap-1 font-semibold text-sky-800 underline">
            {needsProfile ? 'Sprawdź profil' : state === 'new' ? 'Połącz konto Stripe' : 'Otwórz panel wypłat'}
            <ExternalLink size={15} aria-hidden />
          </a>
        )}
        <button type="button" className="min-h-10 font-semibold text-sky-800 underline disabled:opacity-60"
          disabled={isFetching} onClick={() => { void status.refetch(); recheckEvent?.(); }}>
          Sprawdź ponownie
        </button>
      </div>
    </div>
  );
}
