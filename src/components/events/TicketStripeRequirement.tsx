'use client';

import { useId } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ExternalLink, LockKeyhole } from 'lucide-react';
import { apiClient } from '@/lib/api/client';
import { canConfigureTickets, organizerStripeReady, payoutState, TICKET_TEST_ENABLED, type TicketEligibility } from '@/lib/ticketSales';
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

export function TicketStripeRequirement({ status, recheckEvent, asOption = false, restriction }: {
  status: ReturnType<typeof useTicketStripeStatus>;
  recheckEvent?: () => void;
  asOption?: boolean;
  restriction?: string;
}) {
  const reasonId = useId();
  const { data, isError, isFetching } = status;
  const state = data && payoutState(data);
  const needsProfile = data && (!data.organizer_approved || !data.email_verified);
  const canOpen = !restriction && !isError && !isFetching && data
    && (needsProfile || state === 'new' || state === 'incomplete' || state === 'pending');
  return (
    <div className={asOption
      ? 'rounded-xl border-2 border-slate-200 bg-white px-5 py-4 text-sm leading-6 text-slate-700'
      : 'mt-3 rounded-xl border border-sky-200 bg-sky-50 p-4 text-sm leading-6 text-sky-950'}>
      <div className="flex items-center gap-3">
        {asOption && <input type="radio" disabled aria-label="Bilety przez naszą platformę"
          aria-describedby={reasonId} className="h-5 w-5 shrink-0 cursor-not-allowed" />}
        <strong className="flex items-center gap-2 text-base font-medium text-slate-700">
          <LockKeyhole size={18} className="shrink-0" aria-hidden />Bilety przez naszą platformę
        </strong>
      </div>
      <div className={asOption ? 'sm:pl-8' : undefined}>
        <p id={reasonId} className="mt-1" role="status">
          {restriction || (isFetching ? 'Sprawdzamy konto organizatora…'
            : isError || !data ? 'Nie udało się sprawdzić konta Stripe. Spróbuj ponownie.'
            : needsProfile ? 'Do dodania biletów potrzebujesz konta Stripe. Najpierw potwierdź adres e-mail i uzyskaj akceptację konta organizatora w IK.'
            : state === 'disabled' ? 'Konfiguracja sprzedaży biletów w IK jest obecnie niedostępna.'
            : state === 'pending' ? 'Stripe sprawdza Twoje dane. W panelu wypłat wybierz „Odśwież status”.'
            : state === 'incomplete' ? 'Dokończ konfigurację konta Stripe. Bilety dodasz po aktywacji płatności i wypłat.'
            : state === 'ready' ? 'Sprawdź ponownie, czy możesz już skonfigurować bilety na to wydarzenie.'
            : 'Aby dodać bilety przez IK, załóż konto Stripe lub połącz istniejące. Opcja odblokuje się po aktywacji płatności i wypłat.')}
        </p>
        {canOpen && (
          <p className="mt-1">
            {TICKET_TEST_ENABLED && !needsProfile && 'W Stripe użyj wyłącznie danych testowych. '}
            Panel otworzy się w nowej karcie. Po powrocie wybierz „Sprawdź ponownie”.
          </p>
        )}
        {!restriction && <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
          {canOpen && (
            <a href={needsProfile ? '/profil' : '/bilety/organizator/wyplaty'} target="_blank" rel="noopener noreferrer"
              className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-sky-800 px-3 py-2 font-semibold text-white hover:bg-sky-900">
              {needsProfile ? 'Sprawdź profil' : state === 'new' ? 'Załóż lub połącz konto Stripe' : 'Otwórz panel wypłat'}
              <ExternalLink size={15} aria-hidden />
            </a>
          )}
          <button type="button" className="min-h-10 font-semibold text-sky-800 underline disabled:opacity-60"
            disabled={isFetching} onClick={() => { void status.refetch(); recheckEvent?.(); }}>
            Sprawdź ponownie
          </button>
        </div>}
      </div>
    </div>
  );
}

export function EditTicketPanel({
  status, eligibility, loading, failed, savedPlatform, selectedPlatform, recheckEvent, showEventType, children,
}: {
  status: ReturnType<typeof useTicketStripeStatus>;
  eligibility?: TicketEligibility;
  loading: boolean;
  failed: boolean;
  savedPlatform: boolean;
  selectedPlatform: boolean;
  recheckEvent: () => void;
  showEventType: () => void;
  children: React.ReactNode;
}) {
  if (loading) return <p role="status">Sprawdzamy dostęp do biletów…</p>;
  if (failed) return (
    <div role="alert" className="space-y-2">
      <p>Nie udało się sprawdzić dostępu do biletów dla tego wydarzenia.</p>
      <button type="button" className="btn-secondary" onClick={() => recheckEvent()}>Sprawdź ponownie</button>
    </div>
  );
  if (!savedPlatform && eligibility?.has_signups) return (
    <p role="status">To wydarzenie ma już zapisy. Przed przejściem na bilety przez IK uzgodnij z obsługą portalu, co zrobić z dotychczasowymi zapisami. Do sprzedaży będzie też potrzebne aktywne konto Stripe.</p>
  );
  const eligible = canConfigureTickets(eligibility);
  const requirement = (eligibility?.stripe_required || (eligible && !status.ready))
    && <TicketStripeRequirement status={status} recheckEvent={recheckEvent} />;

  // Dostęp do wcześniejszych zamówień nie zależy od gotowości do nowej sprzedaży.
  if (savedPlatform) return <>{requirement}{children}</>;
  if (requirement) return requirement;
  if (!eligible) return (
    <p role="status">Dodawanie biletów jest niedostępne dla tego wydarzenia. Do sprzedaży przez IK potrzebujesz zatwierdzonego profilu organizatora i aktywnego konta Stripe.</p>
  );
  return (
    <div className="space-y-3">
      <h2 className="text-lg font-semibold text-gray-900">Bilety przez IK</h2>
      <p className="text-sm leading-6 text-gray-700">
        {selectedPlatform
          ? 'Wybrano „Bilety przez platformę”. Zapisz zmiany w „Danych podstawowych”, aby dodać bilety.'
          : 'W „Danych podstawowych” wybierz „Bilety przez platformę” w polu „Rodzaj wydarzenia” i zapisz zmiany. Potem dodasz ceny i liczbę biletów.'}
      </p>
      <button type="button" className="btn-secondary" onClick={showEventType}>
        {selectedPlatform ? 'Wróć do danych podstawowych' : 'Przejdź do rodzaju wydarzenia'}
      </button>
    </div>
  );
}
