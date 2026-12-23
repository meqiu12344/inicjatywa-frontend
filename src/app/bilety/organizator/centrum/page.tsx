'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Check, ChevronRight, CircleAlert, Clock3, DoorOpen, LockKeyhole, Mail, Plus, RefreshCw, Ticket } from 'lucide-react';
import { apiClient } from '@/lib/api/client';
import { eventsApi } from '@/lib/api/events';
import { getOrganizerStatus } from '@/lib/organizerStatus';
import { TICKET_TEST_ENABLED, TICKET_LIVE_ENABLED } from '@/lib/ticketSales';
import { useAuthStore, useHydration } from '@/stores/authStore';
import type { EventListItem } from '@/types';
import { buildGuide, centerPath, support, type GuideData, type Step } from './guide';

const date = new Intl.DateTimeFormat('pl-PL', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Warsaw' });
const statusText = { done: 'Gotowe', waiting: 'Do weryfikacji', todo: 'Do zrobienia', locked: 'Niedostępne' };
const statusColor = {
  done: 'bg-emerald-50 text-emerald-800', waiting: 'bg-amber-50 text-amber-900',
  todo: 'bg-sky-50 text-sky-800', locked: 'bg-slate-100 text-slate-600',
};
const loading = <p className="rounded-2xl bg-white p-8 text-slate-600" role="status">Sprawdzamy postęp przygotowań…</p>;

function Action({ action, primary = false }: { action: NonNullable<Step['action']>; primary?: boolean }) {
  const style = primary
    ? 'inline-flex min-h-11 w-full items-center justify-between gap-2 rounded-xl bg-white px-4 py-3 text-sm font-bold text-sky-900 hover:bg-sky-50'
    : 'inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-sky-800 hover:underline';
  if (action.href.startsWith('mailto:')) return <a className={style} href={action.href}>{action.label}<Mail size={16} aria-hidden /></a>;
  return <Link className={style} href={action.href} prefetch={false}>{action.label}<ArrowRight size={16} aria-hidden /></Link>;
}

function Summary({ data, event }: { data: GuideData; event?: EventListItem }) {
  const code = event && getOrganizerStatus(event).code;
  const { count, steps, next, enabled, simulation } = buildGuide(data, code === 'pending' || code === 'ai_draft');
  const percent = Math.round(count * 100 / steps.length);
  const closed = !TICKET_TEST_ENABLED && !TICKET_LIVE_ENABLED;
  const current = data.event;
  const complete = count === steps.length;
  const state = enabled ? (simulation ? 'Symulacja zakupu' : TICKET_TEST_ENABLED ? 'Zakup testowy dostępny' : 'Sprzedaż trwa')
    : closed ? 'Sprzedaż wyłączona' : complete ? 'Zakup niedostępny' : 'Przygotowanie sprzedaży';
  const review = complete && !enabled && !closed;
  const action = enabled && event?.slug
    ? { href: '/wydarzenia/' + encodeURIComponent(event.slug), label: 'Zobacz wydarzenie' }
    : review ? steps[3].action : next?.action ?? (closed && current
      ? { href: 'mailto:' + support + '?subject=' + encodeURIComponent('Pilotaż sprzedaży biletów • wydarzenie nr ' + current.id), label: 'Zapytaj IK o pilotaż' }
      : undefined);
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,0.82fr)_minmax(0,1.58fr)]">
      <aside className="min-w-0 space-y-4">
        <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-sky-950 via-sky-900 to-sky-800 p-6 text-white shadow-sm">
          <Ticket size={136} strokeWidth={1} className="pointer-events-none absolute -right-7 -top-5 -rotate-12 text-white/10" aria-hidden />
          <div className="relative">
            <div className="flex items-center gap-4">
              <div className="relative h-20 w-20 shrink-0" role="progressbar" aria-label="Przygotowanie sprzedaży" aria-valuenow={percent} aria-valuemax={100} aria-valuemin={0}>
                <svg viewBox="0 0 80 80" className="h-full w-full -rotate-90" aria-hidden>
                  <circle cx="40" cy="40" r="35" strokeWidth="6" stroke="currentColor" className="text-white/20" fill="none" />
                  <circle cx="40" cy="40" r="35" strokeWidth="6" pathLength="100" strokeDasharray={percent + ' 100'} strokeLinecap={percent ? 'round' : 'butt'} stroke="currentColor" className="text-teal-300" fill="none" />
                </svg>
                <span className="absolute inset-0 grid place-items-center text-xl font-bold">{percent}%</span>
              </div>
              <div aria-live="polite">
                <p className="text-sm text-sky-100">Postęp przygotowań</p>
                <p className="mt-1 text-xl font-bold">{count} z {steps.length} kroków</p>
              </div>
            </div>
            <div className="my-5 border-t border-dashed border-white/35" />
            <p className="text-xs font-bold uppercase tracking-widest text-teal-200">{enabled ? 'Dostępność' : next ? 'Następny krok' : 'Status'}</p>
            <h2 className="mt-2 text-xl font-bold leading-tight">{enabled ? state : next?.title ?? (complete ? 'Przygotowania zakończone' : 'Dostęp do sprzedaży')}</h2>
            <p className="mt-3 text-sm leading-6 text-sky-50">{enabled
              ? 'Bilety dostępne teraz: ' + current?.available + '. Sprawdź ofertę na stronie wydarzenia.'
              : next?.detail ?? (review ? (current?.checkout_mode === 'disabled'
                ? 'Zakup dla tego wydarzenia jest jeszcze niedostępny. Odśwież postęp lub skontaktuj się z IK.'
                : current?.checkout_message || 'Sprawdź dostępne miejsca i daty sprzedaży.')
                : 'IK udostępnia sprzedaż dla wybranych wydarzeń. Przygotowanie oferty nie uruchamia płatności.')}</p>
            {action && <div className="mt-5"><Action action={action} primary /></div>}
          </div>
        </section>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 text-sm leading-6">
          <h2 className="flex items-center gap-2 font-bold text-slate-900">
            {enabled ? <Check className="text-emerald-700" size={19} aria-hidden /> : <LockKeyhole className="text-slate-500" size={17} aria-hidden />}
            {state}
          </h2>
          <p className="mt-2 text-slate-600">{TICKET_TEST_ENABLED
            ? 'To środowisko testowe. Używaj tylko danych testowych. Nikt nie zostanie obciążony za zakup biletu.'
            : enabled ? 'Klient widzi aktualną ofertę i może zapłacić za bilet.'
            : closed ? 'Klienci nie mogą teraz kupić biletu w portalu. Ukończenie kroków nie włącza sprzedaży.'
            : 'Zakup wymaga aktywnego konta Stripe, zatwierdzenia sprzedawcy przez IK oraz dostępnych biletów na opublikowane wydarzenie.'}</p>
          <p className="mt-4 border-t border-slate-100 pt-4 text-slate-600">Potrzebujesz pomocy? {event && <>Podaj numer wydarzenia <b>{event.id}</b>. </>}
            <a href={'mailto:' + support} className="break-all font-semibold text-sky-800 hover:underline">{support}</a>
          </p>
        </div>
      </aside>

      <section aria-label="Przewodnik krok po kroku" className="min-w-0 rounded-3xl border border-slate-200 bg-white px-5 shadow-sm sm:px-7">
        <ol className="divide-y divide-slate-100">
          {steps.map((step, index) => {
            const Icon = step.state === 'done' ? Check : step.state === 'locked' ? LockKeyhole : step.state === 'waiting' ? Clock3 : null;
            return (
              <li key={step.title} className="flex gap-3 py-5 sm:gap-4">
                <span className={'grid h-9 w-9 shrink-0 place-items-center rounded-full font-bold ' + statusColor[step.state]} aria-hidden>
                  {Icon ? <Icon size={18} /> : index + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-bold leading-6 text-slate-900"><span className="sr-only">Krok {index + 1}. </span>{step.title}</h2>
                    <span className={'rounded-full px-2.5 py-1 text-xs font-semibold ' + statusColor[step.state]}>{statusText[step.state]}</span>
                  </div>
                  <p className="mt-1.5 text-sm leading-6 text-slate-600">{step.detail}</p>
                  {step.action && <Action action={step.action} />}
                </div>
              </li>
            );
          })}
        </ol>
      </section>
    </div>
  );
}

function Feedback({ children, retry }: { children: React.ReactNode; retry?: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl border border-sky-100 bg-white p-5 text-slate-800">
      <CircleAlert size={20} aria-hidden />
      {children}
      {retry && <button className="font-semibold text-sky-800 underline" onClick={retry}>Spróbuj ponownie</button>}
    </div>
  );
}

function Guide({ userId, organizer }: { userId: number; organizer: boolean }) {
  const params = useSearchParams();
  const router = useRouter();
  const [refreshing, setRefreshing] = useState(false);
  const mine = useQuery({
    queryKey: ['my-events', 'all', userId],
    queryFn: () => eventsApi.getAllMyEvents(),
    enabled: organizer, retry: 1, staleTime: 0,
  });
  const events = organizer ? mine.data ?? [] : [];
  const requested = params.get('event');
  const current = requested !== null
    ? events.find(item => String(item.id) === requested)
    : events.find(item => item.event_type === 'platform' && getOrganizerStatus(item).code !== 'ended')
      ?? events.find(item => getOrganizerStatus(item).code !== 'ended') ?? events[0];
  const id = current?.id;
  const waiting = organizer && (!mine.isFetchedAfterMount || mine.isLoading) && mine.isFetching;
  const missing = requested !== null && !current;
  const status = useQuery({
    queryKey: ['ticket-setup', userId, id ?? null],
    queryFn: async ({ signal }) => {
      const { data } = await apiClient.get<GuideData>('/tickets/organizer/guide/', {
        params: id ? { event_id: id } : undefined, signal,
      });
      if ((data.event?.id ?? null) !== (id ?? null)) throw new Error('Nie udało się potwierdzić wyboru wydarzenia.');
      return data;
    },
    enabled: !waiting && !missing && !(organizer && mine.isError),
    gcTime: 0, staleTime: 0, retry: false, refetchOnWindowFocus: true,
  });
  async function refresh() {
    setRefreshing(true);
    try {
      if (organizer) {
        const updated = await mine.refetch();
        if (updated.isError || (id && !updated.data?.some(item => item.id === id))) return;
      }
      if (!missing) await status.refetch();
    } finally { setRefreshing(false); }
  }
  if (waiting) return loading;
  if (organizer && mine.isError) return <Feedback retry={refresh}>Nie udało się pobrać Twoich wydarzeń.</Feedback>;
  const busy = refreshing || mine.isFetching || status.isFetching;
  return (
    <>
      <div className="mb-5 flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:px-5">
        {events.length ? (
          <div className="min-w-0 flex-[1_1_300px]">
            <label htmlFor="guide-event" className="mb-1.5 block text-sm font-semibold text-slate-700">Twoje wydarzenie</label>
            <select id="guide-event" value={current?.id ?? ''} onChange={ev => router.replace(centerPath + '?event=' + ev.target.value, { scroll: false })}
              className="h-11 w-full min-w-0 truncate rounded-xl border border-slate-300 bg-white pl-3 pr-7 text-base text-slate-900 focus:border-sky-600 focus:ring-2 focus:ring-sky-300">
              {missing && <option disabled value="">Wybierz wydarzenie</option>}
              {events.map(item => (
                <option key={item.id} value={item.id}>{item.title}{!item.is_permanent && Number.isFinite(Date.parse(item.start_date)) ? ' · ' + date.format(new Date(item.start_date)) : ''} · {getOrganizerStatus(item).label}</option>
              ))}
            </select>
          </div>
        ) : <p className="my-auto flex-[1_1_240px] text-sm text-slate-600">{organizer ? 'Nie masz jeszcze wydarzeń. Zacznij od dodania pierwszego terminu.' : 'Sprawdź, jak przygotować konto organizatora.'}</p>}
        {current?.event_type === 'platform' && !status.isError && status.data?.event?.platform && status.data.event.id === current.id && (
          <Link href={`/bilety/organizator/zarzadzaj/${current.id}/bramki`} prefetch={false}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-sky-800 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-900">
            <DoorOpen size={17} aria-hidden /> Obsługa wejść
          </Link>
        )}
        {organizer && <Link href="/wydarzenia/dodaj" className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-2 text-sm font-semibold text-sky-800 hover:bg-sky-50"><Plus size={17} aria-hidden />Dodaj wydarzenie</Link>}
        <button type="button" onClick={refresh} disabled={busy} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60">
          <RefreshCw size={16} aria-hidden className={busy ? 'motion-safe:animate-spin' : ''} /><span>Odśwież<span className="hidden sm:inline"> postęp</span></span>
        </button>
      </div>
      {missing ? (
        <Feedback>Wybierz wydarzenie ze swojej listy. <Link className="font-semibold text-sky-800 underline" href={centerPath}>Wróć do Centrum</Link></Feedback>
      ) : status.isError ? (
        <Feedback retry={refresh}>Nie udało się sprawdzić postępu. Sprawdź konto i dostęp do wydarzenia.</Feedback>
      ) : !status.data || refreshing ? loading : <Summary data={status.data} event={current} />}
    </>
  );
}

function Account() {
  const hydrated = useHydration();
  const { isAuthenticated, user, profile } = useAuthStore();
  if (!hydrated) return loading;
  if (!isAuthenticated || !user) return <Feedback><Link className="font-semibold text-sky-800 underline" href={'/logowanie?redirect=' + centerPath}>Zaloguj się, aby sprawdzić przygotowanie sprzedaży.</Link></Feedback>;
  return <Guide key={user.id} userId={user.id} organizer={profile?.role === 'organizer'} />;
}

export default function TicketGuidePage() {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-10">
      <nav aria-label="Ścieżka strony" className="mb-5 flex items-center gap-1 text-sm text-slate-600">
        <Link className="font-medium text-sky-800 hover:underline" href="/moje-wydarzenia">Moje wydarzenia</Link>
        <ChevronRight size={15} aria-hidden /> Bilety
      </nav>
      <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">Centrum sprzedaży biletów</h1>
      <p className="mb-6 mt-2 text-sm leading-6 text-slate-600 sm:text-base">Sprawdź, które kroki masz już za sobą i co jeszcze trzeba przygotować.</p>
      <Suspense fallback={loading}><Account /></Suspense>
    </main>
  );
}
