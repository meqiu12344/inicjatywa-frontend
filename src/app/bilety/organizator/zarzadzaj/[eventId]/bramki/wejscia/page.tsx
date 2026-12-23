'use client';

import { use, useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Activity, ArrowLeft, ArrowRight, Ban, Check, CircleAlert, Copy, DoorOpen, Pause,
  Play, RefreshCw, WifiOff,
} from 'lucide-react';
import { useAuthStore, useHydration } from '@/stores/authStore';
import { apiClient } from '@/lib/api/client';
import { useGateExpiry, type GateWindow } from '@/lib/gate/useGateExpiry';

type Counts = {
  entries: number;
  offline_entries: number;
  duplicates: number;
  rejected: number;
  pending: number;
};

type GateCounts = Counts & { id: number | null; name?: string; last_entry_at: string | null };
type Device = { id: number; name: string; is_active: boolean; expired?: boolean };
type Scan = {
  id: number; mode: 'online' | 'offline'; gate: string; result: string;
  label: string; scanned_at: string; received_at: string; document_verified?: boolean;
};
type LiveReport = GateWindow & {
  live: Counts & {
    event_id: number; title: string; updated_at: string;
    tickets: number; unused: number; gates: GateCounts[];
  };
  devices: Device[];
  recent_scans: Scan[];
};

const clock = new Intl.DateTimeFormat('pl-PL', {
  timeZone: 'Europe/Warsaw', hour: '2-digit', minute: '2-digit', second: '2-digit',
});
const day = new Intl.DateTimeFormat('pl-PL', { timeZone: 'Europe/Warsaw', day: 'numeric', month: 'short' });
function time(value: string | null, reference?: string) {
  if (!value || !Number.isFinite(Date.parse(value))) return '—';
  const date = new Date(value);
  return reference && day.format(date) !== day.format(new Date(reference))
    ? day.format(date) + ', ' + clock.format(date) : clock.format(date);
}

function restricted(error: unknown) {
  const status = (error as { response?: { status?: number } } | undefined)?.response?.status;
  return status === 401 || status === 403 || status === 404;
}

export default function LiveAttendancePage({ params }: { params: Promise<{ eventId: string }> }) {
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
  return <LiveView key={eventId + ':' + user.id} eventId={eventId} userId={user.id} />;
}

function LiveView({ eventId, userId }: { eventId: string; userId: number }) {
  const [paused, setPaused] = useState(false);
  const gates = '/bilety/organizator/zarzadzaj/' + eventId + '/bramki';
  const { data, dataUpdatedAt, error, isFetching, isError, isPaused, refetch } = useQuery({
    queryKey: ['gate-devices', eventId, userId, 'live'],
    queryFn: async ({ signal }) => {
      const response = await apiClient.get<LiveReport>(
        `/tickets/organizer/event/${eventId}/gates/?live=1`, { signal, timeout: 9000 },
      );
      return response.data;
    },
    enabled: query => !paused && !restricted(query.state.error),
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchInterval: paused ? false : 10_000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  });
  const denied = restricted(error);
  const report = !denied && data?.live?.event_id === Number(eventId) ? data : null;
  const { expired, canSync } = useGateExpiry(report, dataUpdatedAt);
  const stale = isError || isPaused;
  const button = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-800 hover:border-indigo-400 disabled:opacity-60';

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 text-slate-950 sm:px-6 sm:py-9">
      <Link href={gates} className="inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-700 hover:underline">
        <ArrowLeft size={16} aria-hidden /> Obsługa wejść
      </Link>
      <header className="mb-5 mt-3 flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0 flex-1 basis-72">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Wejścia na żywo</h1>
          {report && <p className="mt-1 break-words text-sm text-slate-600 sm:text-base">{report.live.title}</p>}
        </div>
        {!denied && <div className="flex flex-wrap gap-2">
          {report && <button type="button" className={button} onClick={() => setPaused(p => !p)}>
            {paused ? <Play size={16} aria-hidden /> : <Pause size={16} aria-hidden />}
            {paused ? 'Wznów' : 'Wstrzymaj'}
          </button>}
          <button type="button" className={button} disabled={isFetching} onClick={() => void refetch()}>
            <RefreshCw size={16} aria-hidden className={isFetching ? 'motion-safe:animate-spin' : ''} /> Odśwież
          </button>
        </div>}
      </header>

      {!report ? (
        <p role="status" className="rounded-2xl border border-slate-200 bg-white p-6 text-sm">
          {denied ? 'Nie masz dostępu do podglądu tego wydarzenia.'
            : stale || data ? 'Nie udało się pobrać danych. Sprawdź połączenie i wybierz „Odśwież”.'
              : 'Pobieramy informacje o wejściach…'}
        </p>
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm text-slate-600">
            <span role="status" className="inline-flex items-center gap-2 font-semibold">
              <span className={'size-2.5 rounded-full ' + (stale ? 'bg-amber-500' : paused ? 'bg-slate-400' : 'bg-emerald-500')} />
              {stale ? 'Dane mogą być nieaktualne' : paused ? 'Odświeżanie wstrzymane' : 'Aktualizacja co 10 s'}
            </span>
            <span>Stan na <strong className="tabular-nums text-slate-800">{time(report.live.updated_at)}</strong> (czas polski)</span>
          </div>
          {stale && <p role="alert" className="mb-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-950">
            Nie udało się odświeżyć podglądu. Pokazujemy ostatnie dostępne dane. Sprawdź połączenie.
          </p>}
          {expired && <p role="status" className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-800">
            Wydarzenie zakończone. Dostęp do bramek wygasł.
            {canSync && ' Wyniki mogą się jeszcze zmienić po przesłaniu wcześniejszych skanów offline.'}
          </p>}
          <Totals live={report.live} gates={gates} />
          <div className="mt-5 grid items-start gap-5 lg:grid-cols-2">
            <GateBreakdown report={report} expired={expired} />
            <ScanHistory report={report} />
          </div>
        </>
      )}
    </div>
  );
}

function Totals({ live, gates }: { live: LiveReport['live']; gates: string }) {
  // A refunded ticket may already have admitted someone. Never divide by current sales.
  const total = live.entries + live.unused;
  const rounded = total ? Math.round(live.entries / total * 100) : 0;
  const percent = live.unused && rounded === 100 ? '>99' : live.entries && rounded === 0 ? '<1' : rounded;
  return (
    <>
      <section aria-label="Frekwencja" className="grid gap-5 rounded-2xl bg-slate-950 p-5 text-white sm:p-6 md:grid-cols-[1.25fr_1fr] md:gap-8">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-sm font-medium text-sky-100">
            <DoorOpen size={18} className="text-teal-300" aria-hidden /> Potwierdzone wejścia
          </h2>
          <div className="mt-3 flex flex-wrap items-baseline gap-2 tabular-nums">
            <strong className="text-5xl font-semibold tracking-tight">{live.entries.toLocaleString('pl-PL')}</strong>
            <span className="text-lg text-slate-300">z {total.toLocaleString('pl-PL')}</span>
            {total > 0 && <span className="ml-auto text-2xl font-semibold text-teal-300">{percent}%</span>}
          </div>
          {total > 0 && <div role="progressbar" aria-label="Wykorzystane bilety" aria-valuenow={live.entries}
            aria-valuemin={0} aria-valuemax={total} aria-valuetext={percent + '%'} className="mt-4 h-2.5 overflow-hidden rounded-full bg-slate-700">
            <div className="h-full rounded-full bg-teal-400 motion-safe:transition-[width]" style={{ width: (100 * live.entries / total) + '%' }} />
          </div>}
          <p className="mt-3 text-xs leading-5 text-slate-300">{total
            ? 'Liczymy wykorzystane bilety oraz te, które nadal uprawniają do wejścia.'
            : 'Brak biletów uprawniających do wejścia.'}</p>
        </div>
        <div className="flex flex-col justify-center border-t border-slate-700 pt-4 md:border-l md:border-t-0 md:pl-8 md:pt-0">
          <dl className="grid grid-cols-2 gap-3">
            <div><dt className="text-sm text-sky-100">Do wejścia</dt><dd className="mt-1 text-3xl font-semibold tabular-nums">{live.unused.toLocaleString('pl-PL')}</dd></div>
            <div><dt className="text-sm text-sky-100">Wejścia offline</dt><dd className="mt-1 text-3xl font-semibold tabular-nums">{live.offline_entries.toLocaleString('pl-PL')}</dd></div>
          </dl>
          <p className="mt-3 flex gap-2 text-xs leading-5 text-slate-300">
            <WifiOff size={16} className="mt-0.5 shrink-0" aria-hidden />
            Skany offline wliczamy do wejść po synchronizacji telefonu.
          </p>
        </div>
      </section>
      <div className="mt-4 grid grid-cols-3 gap-2 sm:gap-4">
        {[
          { Icon: Copy, label: 'Duplikaty', value: live.duplicates, color: 'text-indigo-700' },
          { Icon: Ban, label: 'Odrzucone', value: live.rejected, color: 'text-red-700' },
          { Icon: CircleAlert, label: 'Do decyzji', value: live.pending, color: 'text-amber-700' },
        ].map(({ Icon, label, value, color }) => (
          <div key={label} className="flex flex-col gap-1 rounded-xl border border-slate-200 bg-white p-2.5 sm:flex-row sm:items-center sm:gap-3 sm:p-4">
            <Icon className={color} size={19} aria-hidden />
            <span className="text-xs font-medium text-slate-700 sm:text-sm">{label}</span>
            <strong className="text-xl tabular-nums sm:ml-auto sm:text-2xl">{value.toLocaleString('pl-PL')}</strong>
          </div>
        ))}
      </div>
      <Link href={gates + '/odmowy'}
        className="mt-2 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-indigo-700 hover:underline">
        <Ban size={16} aria-hidden /> Historia odmów wejścia <ArrowRight size={16} aria-hidden />
      </Link>
      {live.pending > 0 && <Link href={gates + '#sprawdzenie'}
        className="mt-3 flex items-center justify-between gap-2 rounded-xl bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-950 hover:underline">
        Sprawdź skany czekające na Twoją decyzję <ArrowRight size={18} className="shrink-0" aria-hidden />
      </Link>}
    </>
  );
}

function GateBreakdown({ report, expired }: { report: LiveReport; expired: boolean }) {
  const { live, devices } = report;
  const byGate = new Map(live.gates.map(row => [row.id, row]));
  const rows: { name: string; id: number | null; status?: string; stats?: GateCounts }[] =
    devices.map(d => ({ name: d.name, id: d.id, stats: byGate.get(d.id),
      status: d.expired || (expired && d.is_active) ? 'Dostęp wygasł' : !d.is_active ? 'Wyłączona' : undefined }));
  const unpaired = byGate.get(null);
  if (unpaired) rows.push({ name: unpaired.name || 'Bez przypisanej bramki', id: null, stats: unpaired });

  return (
    <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
      <h2 className="flex items-center gap-2 text-lg font-semibold">
        <DoorOpen size={20} aria-hidden className="text-indigo-600" /> Wejścia według bramek
      </h2>
      {!rows.length && <p className="mt-4 text-sm text-slate-600">Nie ma jeszcze bramek ani potwierdzonych wejść.</p>}
      <ul className="mt-2 divide-y divide-slate-100">
        {rows.map(({ id, name, status, stats }) => {
          const entries = stats?.entries ?? 0;
          return (
            <li key={id ?? 'other'} className="py-4 last:pb-1">
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="min-w-0 break-words font-semibold">{name}
                  {status && <span className="ml-2 text-xs font-normal text-slate-500">{status}</span>}
                </h3>
                <span className="text-lg font-bold tabular-nums">{entries.toLocaleString('pl-PL')}</span>
              </div>
              <div aria-hidden className="my-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
                <div className="h-full rounded-full bg-indigo-500"
                  style={{ width: (live.entries ? Math.min(100, entries / live.entries * 100) : 0) + '%' }} />
              </div>
              <p className="text-xs leading-5 text-slate-600">
                {stats?.last_entry_at ? 'Ostatnie wejście ' + time(stats.last_entry_at, live.updated_at) : !entries && 'Brak wejść'}
                {!!stats?.offline_entries && <span> · Offline {stats.offline_entries}</span>}
              </p>
              {stats && (stats.duplicates + stats.pending + stats.rejected > 0) && (
                <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs font-medium">
                  {stats.duplicates > 0 && <span className="text-indigo-700">Duplikaty {stats.duplicates}</span>}
                  {stats.rejected > 0 && <span className="text-red-700">Odrzucone {stats.rejected}</span>}
                  {stats.pending > 0 && <span className="text-amber-800">Do decyzji {stats.pending}</span>}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function ScanHistory({ report }: { report: LiveReport }) {
  const [issuesOnly, setIssuesOnly] = useState(false);
  const recent = report.recent_scans.filter(scan => !issuesOnly || scan.result !== 'admit');
  return (
    <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <Activity size={20} aria-hidden className="text-indigo-600" /> Ostatnie skany
        </h2>
        <label className="flex min-h-9 cursor-pointer items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" className="size-4 accent-indigo-600" checked={issuesOnly} onChange={event => setIssuesOnly(event.target.checked)} />
          Tylko bez wejścia
        </label>
      </div>
      <p className="mt-1 text-xs leading-5 text-slate-600">Ostatnie 20 prób w kolejności odbioru przez serwer.</p>
      {!recent.length && <p className="mt-5 text-sm text-slate-600">
        {issuesOnly && report.recent_scans.length ? 'Wszystkie ostatnie skany zakończyły się wejściem.' : 'Nie odnotowano jeszcze skanów.'}
      </p>}
      <ul className="mt-2 max-h-[34rem] divide-y divide-slate-100 overflow-y-auto">
        {recent.map(scan => {
          const ok = scan.result === 'admit';
          const pending = scan.result === 'review';
          const duplicate = scan.result === 'duplicate' || scan.result === 'already_used';
          const Icon = ok ? Check : pending ? CircleAlert : duplicate ? Copy : Ban;
          const style = ok ? 'text-emerald-700 bg-emerald-50' : pending ? 'text-amber-800 bg-amber-50'
            : duplicate ? 'text-indigo-700 bg-indigo-50' : 'text-red-700 bg-red-50';
          return (
            <li key={scan.id} className="flex items-start gap-3 py-3 pr-1 text-sm">
              <span className={'rounded-full p-2 ' + style}><Icon size={16} aria-hidden /></span>
              <div className="min-w-0 flex-1 break-words">
                <p className="font-semibold">{scan.label}</p>
                <p className="mt-0.5 text-xs leading-5 text-slate-600">
                  {!scan.gate || scan.gate === '—' ? 'Bez przypisanej bramki' : scan.gate}
                  {scan.mode === 'offline' && ' · Offline'}
                  {ok && scan.document_verified === true && ' · Dokument sprawdzony'}
                </p>
              </div>
              <time dateTime={scan.scanned_at} className="max-w-24 text-right text-xs leading-5 tabular-nums text-slate-600">
                {time(scan.scanned_at, report.live.updated_at)}
              </time>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
