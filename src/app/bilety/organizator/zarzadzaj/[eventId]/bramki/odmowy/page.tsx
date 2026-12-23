'use client';

import { use, useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Activity, ArrowLeft, Ban, Check, ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';
import { useAuthStore, useHydration } from '@/stores/authStore';
import { apiClient } from '@/lib/api/client';

type Refusal = {
  id: number;
  gate: string;
  mode: 'online' | 'offline';
  result: string;
  label: string;
  conflict?: string;
  review_pending?: boolean;
  scanned_at: string;
  received_at: string;
};

type History = {
  event_id: number;
  title: string;
  page: number;
  pages: number;
  count: number;
  results: Refusal[];
};

const date = new Intl.DateTimeFormat('pl-PL', {
  dateStyle: 'medium', timeStyle: 'medium', timeZone: 'Europe/Warsaw',
});

function Stamp({ value }: { value: string }) {
  if (!Number.isFinite(Date.parse(value))) return <>—</>;
  return <time className="tabular-nums" dateTime={value}>{date.format(new Date(value))}</time>;
}

function group(result: string) {
  switch (result) {
    case 'missing_document':
    case 'invalid_document':
    case 'no_entitlement':
      return 'Kontrola dokumentu';
    case 'already_used':
    case 'duplicate':
      return 'Duplikat';
    case 'rejected':
      return 'Decyzja organizatora';
    default:
      return 'Weryfikacja biletu';
  }
}

function restricted(error: unknown) {
  const status = (error as { response?: { status?: number } })?.response?.status;
  return status === 401 || status === 403 || status === 404;
}

export default function RefusalHistoryPage({ params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = use(params);
  const { isAuthenticated, user } = useAuthStore();
  const hydrated = useHydration();
  const router = useRouter();
  useEffect(() => {
    if (hydrated && !isAuthenticated) router.replace('/logowanie?redirect=/moje-wydarzenia');
  }, [hydrated, isAuthenticated, router]);

  if (!hydrated || !isAuthenticated || !user?.id) return null;
  if (!/^[1-9]\d*$/.test(eventId) || !Number.isSafeInteger(Number(eventId))) {
    return <p className="p-8 text-center">Nieprawidłowy numer wydarzenia.</p>;
  }
  return <HistoryView key={eventId + ':' + user.id} eventId={eventId} userId={user.id} />;
}

const button = 'inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-800 hover:border-indigo-400 disabled:opacity-50';

function HistoryView({ eventId, userId }: { eventId: string; userId: number }) {
  const [page, setPage] = useState(1);
  const heading = useRef<HTMLHeadingElement>(null);
  const gates = '/bilety/organizator/zarzadzaj/' + eventId + '/bramki';
  const query = useQuery({
    queryKey: ['gate-refusals', eventId, userId, page],
    queryFn: async ({ signal }) => {
      const { data } = await apiClient.get<History>(
        `/tickets/organizer/event/${eventId}/gates/?refusals=1&page=${page}`,
        { signal, timeout: 9000 },
      );
      return data;
    },
    enabled: query => !restricted(query.state.error),
    retry: false,
    gcTime: 0,
    staleTime: 0,
  });
  const denied = restricted(query.error);
  const history = !denied && query.data?.event_id === Number(eventId) && query.data.page === page
    && Array.isArray(query.data.results) ? query.data : null;
  const stale = query.isError || query.isPaused;

  function changePage(next: number) {
    setPage(next);
    heading.current?.focus();
    heading.current?.scrollIntoView?.({ block: 'start' });
  }

  return (
    <div className="mx-auto max-w-4xl space-y-5 px-4 py-6 text-slate-950 sm:py-8">
      <nav className="flex flex-wrap justify-between gap-x-4 text-sm font-semibold text-indigo-700">
        <Link href={gates} className="inline-flex min-h-11 items-center gap-2 hover:underline">
          <ArrowLeft size={16} aria-hidden /> Obsługa wejść
        </Link>
        <Link href={gates + '/wejscia'} className="inline-flex min-h-11 items-center gap-2 hover:underline">
          <Activity size={16} aria-hidden /> Wejścia na żywo
        </Link>
      </nav>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <h1 ref={heading} tabIndex={-1} className="scroll-mt-24 text-2xl font-bold tracking-tight sm:text-3xl">Historia odmów wejścia</h1>
          {history && <p className="mt-1 break-words font-medium text-slate-700">{history.title}</p>}
        </div>
        {!denied && <button type="button" className={button} disabled={query.isFetching} onClick={() => void query.refetch()}>
          <RefreshCw size={16} aria-hidden className={query.isFetching ? 'motion-safe:animate-spin' : ''} /> Odśwież
        </button>}
      </header>
      {!history ? <p role="status" className="rounded-xl bg-white p-5 text-sm">
        {denied ? 'Nie masz dostępu do historii tego wydarzenia.'
          : stale || query.data ? 'Nie udało się pobrać historii. Sprawdź połączenie i wybierz „Odśwież”.'
            : 'Pobieramy historię odmów…'}
      </p> : (
        <>
          {stale && <p role="alert" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-950">
            Dane mogą być nieaktualne. Sprawdź połączenie i wybierz „Odśwież”.
          </p>}
          <section aria-label="Odmowy wejścia" className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="bg-slate-950 px-4 py-4 text-white sm:px-6">
              <h2 className="flex items-center gap-2 font-semibold">
                <Ban className="size-5 text-rose-200" aria-hidden /> Zarejestrowane odmowy
                <span className="ml-auto text-xl tabular-nums">{history.count.toLocaleString('pl-PL')}</span>
              </h2>
              <p className="mt-1 text-sm leading-5 text-slate-200">
                Lista obejmuje też próby ponownego użycia biletu. Odmowy offline pojawiają się po synchronizacji telefonu.
              </p>
            </div>
            {history.results.length === 0 ? <p role="status" className="flex items-center gap-2 p-5 text-sm text-slate-700">
              <Check size={18} aria-hidden className="text-teal-700" />{page === 1 ? 'Brak odmów wejścia.' : 'Na tej stronie nie ma już odmów.'}
            </p> : (
              <>
                <p className="border-b border-slate-100 px-4 py-3 text-xs text-slate-600 sm:px-6">Godziny podano w czasie polskim.</p>
                <ol className="divide-y divide-slate-100">
                  {history.results.map(row => (
                    <li key={row.id} className="grid gap-2 px-4 py-4 text-sm sm:grid-cols-[1.3fr_1fr_1.2fr] sm:gap-5 sm:px-6">
                      <div className="min-w-0 break-words">
                        <p className="font-semibold text-red-800">{row.label}</p>
                        <p className="mt-0.5 text-xs text-slate-600">{group(row.result)}</p>
                        {row.conflict && <div className="mt-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-950">
                          <p>{row.conflict}</p>
                          {row.review_pending ? <Link className="font-semibold underline" href={gates + '#sprawdzenie'}>
                            Sprawdź odmowę w panelu bramek
                          </Link> : <span className="font-semibold">Sprawdzono odmowę</span>}
                        </div>}
                      </div>
                      <div className="flex min-w-0 items-baseline gap-2 sm:block">
                        <p className="min-w-0 break-words font-medium">{!row.gate || row.gate === '—' ? 'Bez przypisanej bramki' : row.gate}</p>
                        <p className="text-xs text-slate-600 sm:mt-0.5">{row.mode === 'offline' ? 'Offline' : 'Online'}</p>
                      </div>
                      <div>
                        <p><Stamp value={row.scanned_at} /></p>
                        {row.mode === 'offline' && <p className="mt-0.5 text-xs text-slate-600">Odebrano <Stamp value={row.received_at} /></p>}
                      </div>
                    </li>
                  ))}
                </ol>
              </>
            )}
          </section>
          {(history.pages > 1 || page > 1) && <nav aria-label="Strony historii odmów" className="flex flex-wrap items-center justify-between gap-2">
            <button type="button" className={button} disabled={page === 1} onClick={() => changePage(page - 1)}>
              <ChevronLeft size={16} aria-hidden /> Poprzednia
            </button>
            <span role="status" className="text-sm tabular-nums">Strona {page} z {history.pages}</span>
            <button type="button" className={button} disabled={page >= history.pages} onClick={() => changePage(page + 1)}>
              Następna <ChevronRight size={16} aria-hidden />
            </button>
          </nav>}
        </>
      )}
    </div>
  );
}
