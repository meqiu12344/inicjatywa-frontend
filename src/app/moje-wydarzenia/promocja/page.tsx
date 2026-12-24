'use client';

import { Suspense, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ArrowUpRight, CalendarDays, ImagePlus, Search } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/hooks/useAuth';
import { OrganizerGuide } from '@/components/organizer/OrganizerGuide';
import { eventsApi } from '@/lib/api/events';
import { materialAccess, noMeeting } from './eligibility';
import { Studio } from './Studio';

const path = '/moje-wydarzenia/promocja';
const primary = 'inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary-700 px-4 font-semibold text-white hover:bg-primary-800';
const panel = 'rounded-2xl border border-slate-200 bg-white p-5 shadow-sm';
const loading = <p role="status" className="p-6 text-slate-600">Wczytuję wydarzenia…</p>;

function Problem({ retry }: { retry: () => void }) {
  return <div role="alert" className={panel}>
    <p className="mb-3">Nie udało się pobrać wydarzeń. Sprawdź połączenie i spróbuj ponownie.</p>
    <button className={primary} onClick={retry}>Spróbuj ponownie</button>
  </div>;
}

const day = new Intl.DateTimeFormat('pl-PL', { timeZone: 'Europe/Warsaw', dateStyle: 'long' });

function Picker({ owner }: { owner: number }) {
  const [term, setTerm] = useState('');
  const [limit, setLimit] = useState(12);
  const query = useQuery({
    queryKey: ['my-events', 'all', owner],
    queryFn: () => eventsApi.getAllMyEvents(),
    refetchOnMount: 'always',
  });
  if (query.isPending) return loading;
  if (query.isError) return <Problem retry={() => void query.refetch()} />;
  const events = query.data.filter(e => materialAccess(e, owner) === 'available');
  const exhausted = !events.length && query.data.some(e => materialAccess(e, owner) === 'noMeeting');
  if (!events.length) return <div className={panel}>
    <ImagePlus className="mb-3 text-primary-700" size={30} aria-hidden />
    <h2 data-guide="promo-empty" className="font-bold text-slate-950">
      {exhausted ? 'Brak kolejnego terminu w opublikowanych cyklach' : 'Tutaj przygotujesz materiały po publikacji wydarzenia'}
    </h2>
    <p className="mt-1 mb-4 text-slate-600">
      {exhausted ? 'Dodaj kolejny termin lub opublikuj nowe wydarzenie, aby przygotować materiały.'
        : 'Wybierzesz gotową grafikę do posta lub relacji, pobierzesz kod QR i skopiujesz zaproszenie.'}
    </p>
    <div className="mb-3"><OrganizerGuide section="promotion" owner={owner} /></div>
    <Link href={query.data.length ? '/moje-wydarzenia' : '/wydarzenia/dodaj'} className={primary}>
      {query.data.length ? 'Moje wydarzenia' : 'Dodaj pierwsze wydarzenie'}
    </Link>
  </div>;

  const search = term.trim().toLocaleLowerCase('pl');
  const results = events.filter(row => row.title.toLocaleLowerCase('pl').includes(search));
  return (
    <section className={panel}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-bold text-slate-950">Wybierz wydarzenie</h2>
        <OrganizerGuide section="promotion" owner={owner} />
      </div>
      <p className="mt-1 text-sm leading-6 text-slate-600">Wybierz jedno ze swoich opublikowanych wydarzeń.</p>
      <label className="relative my-4 block">
        <Search className="absolute left-3 top-3.5 text-slate-500" size={18} aria-hidden />
        <input data-guide="promo-search" type="search" aria-label="Szukaj wydarzenia" placeholder="Szukaj wydarzenia" value={term}
          onChange={event => { setTerm(event.target.value); setLimit(12); }}
          className="min-h-12 w-full rounded-xl border border-slate-300 pl-10 pr-3 outline-primary-700" />
      </label>
      <ul className="divide-y divide-slate-100">
        {results.slice(0, limit).map((row, index) => (
          <li key={row.id}>
            <Link data-guide={index === 0 ? 'promo-event' : undefined} href={path + '?wydarzenie=' + row.id} prefetch={false}
              className="group flex items-center justify-between gap-3 rounded-xl p-3 hover:bg-primary-50">
              <span className="min-w-0">
                <span className="block font-bold leading-snug text-slate-900 [overflow-wrap:anywhere]">{row.title}</span>
                <span className="mt-1 flex items-center gap-1.5 text-sm text-slate-600">
                  <CalendarDays size={15} aria-hidden />
                  {row.is_permanent ? 'Wydarzenie stałe' : day.format(new Date(row.next_occurrence?.start ?? row.start_date))}
                </span>
              </span>
              <span className="inline-flex shrink-0 items-center gap-1 text-sm font-bold text-primary-700">
                <span className="hidden sm:inline">Przygotuj materiały</span><ArrowUpRight size={20} aria-hidden />
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {!results.length && <p role="status" className="text-slate-600">Brak wyników. <button data-guide="promo-reset" className="font-semibold text-primary-700 underline" onClick={() => setTerm('')}>Wyczyść wyszukiwanie</button></p>}
      {results.length > limit && <button className="min-h-11 font-bold text-primary-700" onClick={() => setLimit(limit + 12)}>Pokaż więcej ({results.length - limit})</button>}
    </section>
  );
}

function Selected({ owner, id }: { owner: number; id: number }) {
  const query = useQuery({
    queryKey: ['organizer-materials', owner, id],
    queryFn: () => eventsApi.getEvent(id),
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });
  if (query.isPending) return loading;
  if (query.isError) return <Problem retry={() => void query.refetch()} />;
  const event = query.data;
  const access = event.id === id && event.user?.id === owner && event.visible ? materialAccess(event, owner) : 'unavailable';
  if (access === 'noMeeting') return <p role="status" className={panel}>{noMeeting} Wybierz inne wydarzenie lub dodaj kolejny termin.</p>;
  if (access !== 'available') {
    return <p role="alert" className={panel}>Nie masz dostępu do tych materiałów. Wybierz własne, aktualne i opublikowane wydarzenie.</p>;
  }
  return <Studio event={event} owner={owner} />;
}

function Center() {
  const { isAuthenticated, isLoading, isOrganizer, user } = useAuth();
  const params = useSearchParams();
  const raw = params.get('wydarzenie');
  const guide = params.get('przewodnik');
  const id = raw && /^[1-9]\d*$/.test(raw) && Number.isSafeInteger(Number(raw)) ? Number(raw) : null;
  if (isLoading) return loading;
  const redirect = new URLSearchParams();
  if (id) redirect.set('wydarzenie', String(id));
  if (guide === 'kroki' || guide === 'start') redirect.set('przewodnik', guide);
  if (!isAuthenticated || !user) return <div className={panel}>
    <p className="mb-4">Zaloguj się jako organizator, aby przygotować materiały do udostępnienia.</p>
    <Link href={'/logowanie?redirect=' + encodeURIComponent(path + (redirect.size ? '?' + redirect.toString() : ''))} className={primary}>Zaloguj się</Link>
  </div>;
  if (!isOrganizer) return <p role="alert" className={panel}>Materiały i kody QR mogą przygotowywać zatwierdzeni organizatorzy.</p>;
  if (!id) return <Picker key={user.id} owner={user.id} />;
  return <>
    <Link className="inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-primary-700 hover:underline" href={path}><ArrowLeft size={16} aria-hidden /> Zmień wydarzenie</Link>
    <Selected key={user.id + '-' + id} owner={user.id} id={id} />
  </>;
}

export default function PromotionCenterPage() {
  return <div className="mx-auto max-w-6xl px-3 py-5 text-slate-900 sm:px-6 lg:py-8">
    <Link href="/moje-wydarzenia/statystyki" className="mb-3 inline-flex min-h-8 items-center gap-2 text-sm font-semibold text-primary-700 hover:underline">
      <ArrowLeft size={16} aria-hidden /> Centrum Rozwoju Organizatora
    </Link>
    <h1 className="mb-3 text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">Materiały i QR</h1>
    <p className="mb-4 text-sm leading-6 text-slate-700">
      Tutaj bezpłatnie przygotujesz grafikę, tekst zaproszenia i kod QR. Pakiety wyróżnienia na portalu znajdziesz w sekcji{' '}
      <Link href="/promocja" className="font-semibold text-primary-700 underline">Płatna promocja</Link>.
    </p>
    <Suspense fallback={loading}><Center /></Suspense>
  </div>;
}
