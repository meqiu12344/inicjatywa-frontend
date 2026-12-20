'use client';

import { OrganizerGuide } from '@/components/organizer/OrganizerGuide';
import { useEffect, useState } from 'react';
import { useOrganizerReport } from './useOrganizerReport';
import { isAxiosError } from 'axios';
import Link from 'next/link';
import { ArrowLeft, CalendarDays, ChartNoAxesCombined, GraduationCap, ImagePlus, Plus, RefreshCw } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { dates, reportDays, reportPeriods, type Metric } from './report';
import { Highlights, Trend } from './Trend';
import { ProfileOverview, Engagement } from './Overview';
import EventResults, { type TableState } from './EventResults';
import { QualitySummary } from './Quality';
import { Suggestions } from './Suggestions';
import { Achievements } from './GrowthPanel';

const primary = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary-700 px-4 text-sm font-semibold text-white hover:bg-primary-800';
const login = '/logowanie?redirect=%2Fmoje-wydarzenia%2Fstatystyki';

function Access({ guest }: { guest: boolean }) {
  const [returnPath] = useState(() => {
    if (typeof window === 'undefined') return login;
    if (window.location.hash === '#odznaki') return login + '%23odznaki';
    const guide = new URLSearchParams(window.location.search).get('przewodnik');
    return guide === 'kroki' || guide === 'start' ? login + encodeURIComponent('?przewodnik=' + guide) : login;
  });
  return (
    <div className="mx-auto my-12 max-w-lg rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
      <ChartNoAxesCombined className="mx-auto mb-4 text-primary-700" size={36} aria-hidden />
      <h1 className="text-2xl font-bold text-slate-900">{guest ? 'Centrum Rozwoju Organizatora' : 'Brak dostępu'}</h1>
      <p className="my-4 text-slate-600">{guest ? 'Zaloguj się, aby zobaczyć wyniki swoich wydarzeń.' : 'Pulpit jest dostępny dla zatwierdzonego organizatora.'}</p>
      <Link href={guest ? returnPath : '/zostan-organizatorem'} className={primary}>{guest ? 'Zaloguj się' : 'Zostań organizatorem'}</Link>
    </div>
  );
}

// One return from an editor or report in this tab. Never put private search text in the URL or browser storage.
type ReturnView = { owner: number; days: number; incomplete: boolean; table?: TableState; expires: number };
let returnView: ReturnView | undefined;

function Dashboard({ owner }: { owner: number }) {
  const [initial] = useState(() => {
    if (typeof window === 'undefined') return;
    const search = new URLSearchParams(window.location.search);
    const saved = returnView?.owner === owner && returnView.expires > Date.now()
      && !search.has('przewodnik') && !window.location.hash ? returnView : undefined;
    return { ...saved, days: reportDays(search.get('days')) ?? saved?.days ?? 30 };
  });
  useEffect(() => { returnView = undefined; }, []);
  const [days, setDays] = useState(initial?.days ?? 30);
  const [badgesOpen, setBadgesOpen] = useState(false);
  const [incomplete, setIncomplete] = useState(initial?.incomplete ?? false);
  function remember(table?: TableState) {
    returnView = { owner, days, incomplete, table, expires: Date.now() + 30 * 60_000 };
  }
  const [resultsView, setResultsView] = useState(0);
  function showEvents(needsWork: boolean) {
    // The shortcut opens the entire list even after a previous search.
    setIncomplete(needsWork);
    setResultsView(previous => previous + 1);
  }
  const [metric, setMetric] = useState<Metric>('views');
  const query = useOrganizerReport(owner, days);
  const status = isAxiosError(query.error) ? query.error.response?.status : undefined;
  if (status === 401 || status === 403) return <Access guest={status === 401} />;
  const data = query.data;
  return (
    <div className="mx-auto max-w-7xl space-y-5 px-3 py-5 sm:px-6 lg:py-8"
      onClickCapture={event => {
        const link = (event.target as Element).closest('a');
        if (link?.pathname.endsWith('/edytuj') && !event.ctrlKey && !event.metaKey && !event.shiftKey) remember();
      }}>
      <header>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <Link href="/moje-wydarzenia" className="inline-flex min-h-8 items-center gap-2 text-sm font-semibold text-primary-700 hover:underline">
            <ArrowLeft size={16} aria-hidden /> Moje wydarzenia
          </Link>
          {data && !query.isError && <OrganizerGuide section="dashboard" owner={owner} />}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">Centrum Rozwoju Organizatora</h1>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <label className="inline-flex min-h-11 items-center rounded-xl border border-slate-200 bg-white px-2">
              <CalendarDays size={17} className="ml-1 shrink-0 text-primary-700" aria-hidden />
              <select data-guide="period" aria-label="Okres analizy" className="min-h-10 rounded-lg bg-white px-2 text-sm font-semibold text-slate-800"
                value={days} onChange={event => {
                  setDays(Number(event.target.value));
                  setResultsView(previous => previous + 1);
                  const url = new URL(window.location.href);
                  if (url.searchParams.has('days')) {
                    url.searchParams.set('days', event.target.value);
                    window.history.replaceState(null, '', url.href);
                  }
                }}>
                {reportPeriods.map(value => <option value={value} key={value}>Ostatnie {value} dni</option>)}
              </select>
            </label>
            <button type="button" onClick={() => void query.refetch()} disabled={query.isFetching} aria-label="Odśwież wyniki" title="Odśwież wyniki"
              className="flex size-11 items-center justify-center rounded-xl border border-slate-200 bg-white text-primary-700 hover:bg-primary-50">
              <RefreshCw size={17} aria-hidden className={query.isFetching ? 'motion-safe:animate-spin' : ''} />
            </button>
            <Link href="/moje-wydarzenia/akademia" prefetch={false}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-primary-200 bg-white px-3 text-sm font-semibold text-primary-800 hover:bg-primary-50">
              <GraduationCap size={19} aria-hidden /> Akademia organizatora
            </Link>
            <Link data-guide="materials" href="/moje-wydarzenia/promocja" prefetch={false}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-primary-200 bg-white px-3 text-sm font-semibold text-primary-800 hover:bg-primary-50">
              <ImagePlus size={18} aria-hidden /> Centrum promocji
            </Link>
            <Link href="/wydarzenia/dodaj" className={primary}><Plus size={18} aria-hidden />Dodaj wydarzenie</Link>
          </div>
        </div>
        {data && !query.isError && <p className="mt-2 text-sm leading-6 text-slate-600">
          {dates(data.daily)} · do {data.as_of.slice(11, 16)} czasu polskiego.
          {' '}Porównanie z okresem {dates(data.previous_daily)}
          {data.previous_as_of && <> · do {data.previous_as_of.slice(11, 16)}</>}.
        </p>}
      </header>
      {query.isPending ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-slate-600" role="status">Wczytuję statystyki za {days} dni…</div>
      ) : query.isError ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-6" role="alert">
          <p className="mb-4 text-slate-700">Nie udało się pobrać wyników. Spróbuj ponownie za chwilę.</p>
          <button type="button" className={primary} onClick={() => void query.refetch()}>Spróbuj ponownie</button>
        </div>
      ) : data && (
        <>
          <Achievements data={data} open={badgesOpen} setOpen={setBadgesOpen} />
          <QualitySummary data={data} showEvents={showEvents} />
          <Suggestions key={days} data={data} />
          <Highlights data={data} metric={metric} select={setMetric} />
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1.9fr)_minmax(320px,1fr)]">
            <Trend data={data} metric={metric} select={setMetric} />
            <ProfileOverview data={data} />
          </div>
          <EventResults key={resultsView} data={data} incomplete={incomplete} changeFilter={setIncomplete}
            initial={resultsView === 0 ? initial?.table : undefined} remember={remember} />
          <Engagement data={data} />
        </>
      )}
    </div>
  );
}

export default function OrganizerAnalyticsPage() {
  const { isAuthenticated, isLoading, user } = useAuth();
  if (isLoading) return <p role="status" className="p-8 text-center text-slate-600">Sprawdzam dostęp…</p>;
  if (!isAuthenticated || !user?.id) return <Access guest />;
  return <Dashboard key={user.id} owner={user.id} />;
}
