'use client';

import Link from 'next/link';
import { use, useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { Activity, Ban, ChevronDown, Clock3, History, ScanLine, QrCode, Smartphone, ChevronRight, RefreshCw, ClipboardCheck } from 'lucide-react';
import { useAuthStore, useHydration } from '@/stores/authStore';
import { apiClient, getErrorMessage } from '@/lib/api/client';
import { entryWindowLabel, type EntryWindow } from '@/lib/gate/entryWindow';
import { useGateExpiry, type GateWindow } from '@/lib/gate/useGateExpiry';
import { GateReviews } from './GateReviews';
import { GatePairing, type PairingTarget } from './GatePairing';

interface Props {
  params: Promise<{ eventId: string }>;
}

interface GateDevice {
  id: number;
  name: string;
  is_active: boolean;
  expired?: boolean;
  last_seen_at: string | null;
  created_at: string;
}

interface GateHistory {
  id: number;
  mode: string;
  gate: string;
  document_verified?: boolean;
  result: string;
  label: string;
  scanned_at: string;
  received_at: string;
}

interface GateListResponse extends EntryWindow, GateWindow {
  live: { event_id: number; title: string; updated_at: string; entries: number; unused: number; pending: number };
  devices: GateDevice[];
  recent_scans: GateHistory[];
  recent_conflicts: GateHistory[];
}

const formatDate = (value?: string | null) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('pl-PL', { dateStyle: 'medium', timeStyle: 'medium', timeZone: 'Europe/Warsaw' }).format(date) + ' (czas polski)';
};

export default function OrganizerGatesPage({ params }: Props) {
  const { eventId } = use(params);
  const router = useRouter();
  const { isAuthenticated, user } = useAuthStore();
  const hydrated = useHydration();
  useEffect(() => {
    if (hydrated && !isAuthenticated) router.push('/logowanie?redirect=/moje-wydarzenia');
  }, [hydrated, isAuthenticated, router]);

  if (!hydrated || !isAuthenticated || !user?.id) return null;
  if (!/^[1-9]\d*$/.test(eventId) || !Number.isSafeInteger(Number(eventId))) {
    return <p className="p-8 text-center">Nieprawidłowy numer wydarzenia.</p>;
  }
  return <Gates key={`${eventId}:${user.id}`} eventId={eventId} userId={user.id} />;
}

function nextPhone(devices: GateDevice[]) {
  // Include disconnected phones so names in the scan history stay distinct.
  let highest = 0;
  for (const { name } of devices) {
    const number = /^telefon\s+(\d{1,10})$/i.exec(name.trim());
    if (number) highest = Math.max(highest, Number(number[1]));
  }
  return 'Telefon ' + (highest + 1);
}

const clock = new Intl.DateTimeFormat('pl-PL', {
  timeZone: 'Europe/Warsaw', hour: '2-digit', minute: '2-digit', second: '2-digit',
});

function restricted(error: unknown) {
  const status = (error as { response?: { status?: number } })?.response?.status;
  return status === 401 || status === 403 || status === 404;
}

function Gates({ eventId, userId }: { eventId: string; userId: number }) {
  const [conflicts, setConflicts] = useState(false);
  const [showReviews, setShowReviews] = useState(false);
  const queryClient = useQueryClient();
  const [newName, setNewName] = useState('');
  const [target, setTarget] = useState<PairingTarget | null>(null);
  const [notice, setNotice] = useState('');
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const request = useRef<AbortController | null>(null);
  const [pendingId, setPendingId] = useState<number | null>(null);
  const pollUntil = target?.pollUntil;
  const endpoint = `/tickets/organizer/event/${eventId}/gates/`;
  const result = useQuery({
    queryKey: ['gate-devices', eventId, userId, 'live'],
    queryFn: async ({ signal }) =>
      (await apiClient.get<GateListResponse>(endpoint + '?live=1', { signal, timeout: 9000 })).data,
    enabled: query => !restricted(query.state.error),
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchInterval: () => pollUntil && pollUntil > Date.now() ? 5_000 : 10_000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  });
  const denied = restricted(result.error);
  const data = !denied && result.data?.live?.event_id === Number(eventId) ? result.data : null;
  const { expired, canSync } = useGateExpiry(data, result.dataUpdatedAt);
  const stale = result.isError || result.isPaused;
  const canSetUp = !!data && !stale && !expired;
  const selected = data?.devices.find(device => device.id === target?.id);
  const connected = !!selected?.last_seen_at;
  const unavailable = selected?.is_active === false || !canSetUp;

  useEffect(() => {
    const hide = () => {
      request.current?.abort();
      request.current = null;
      setCreating(false);
      setTarget(null);
    };
    window.addEventListener('pagehide', hide);
    return () => {
      window.removeEventListener('pagehide', hide);
      request.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!data) return;
    if (pendingId !== null && data.devices.some(d => d.id === pendingId)) setPendingId(null);
  }, [data, pendingId]);

  // Deep links from the scanner and the detailed live report open the review list.
  useEffect(() => {
    const followLink = () => {
      if (window.location.hash === '#sprawdzenie') setShowReviews(true);
    };
    followLink();
    window.addEventListener('hashchange', followLink);
    return () => window.removeEventListener('hashchange', followLink);
  }, []);
  const hasReport = !!data;
  useEffect(() => {
    if (showReviews && hasReport) window.document.getElementById('sprawdzenie')?.scrollIntoView?.({ block: 'start' });
  }, [showReviews, hasReport]);

  useEffect(() => {
    if (!target || (!unavailable && !connected)) return;
    setNotice(unavailable ? 'Kod ukryto. Sprawdź stan telefonu na liście.' : `Telefon połączony z bramką „${target.name}”.`);
    setTarget(null);
  }, [target, connected, unavailable]);

  const startPairing = (id: number, name: string, token?: string) => {
    setNotice('');
    setFormError(null);
    const pollUntil = Date.now() + 180_000;
    setTarget(previous => ({ id, name, token, pollUntil, attempt: (previous?.attempt ?? 0) + 1 }));
  };

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['gate-devices', eventId, userId] });
  const revoke = useMutation({
    mutationFn: (id: number) => apiClient.patch(endpoint, { device_id: id }),
    onSuccess: (_, id) => {
      setTarget(current => current?.id === id ? null : current);
      setNotice(expired ? 'Synchronizacja zablokowana.' : 'Bramka wyłączona.');
      setFormError(null);
      return refresh();
    },
    onError: (error) => {
      setFormError(getErrorMessage(error, 'Nie udało się odłączyć bramki.'));
      void refresh();
    },
  });

  async function createGate() {
    if (!data || !canSetUp || target || request.current || creating || revoke.isPending || pendingId) return;
    const controller = new AbortController();
    request.current = controller;
    setCreating(true);
    setFormError(null);
    setNotice('');
    try {
      const res = await apiClient.post(endpoint, {
        name: newName.trim() || nextPhone(data.devices),
      }, { signal: controller.signal, timeout: 12000 });
      if (controller.signal.aborted) return;
      // Only pair the new device. Never reuse an outstanding invitation on another phone.
      setPendingId(res.data.id);
      startPairing(res.data.id, res.data.name, res.data.token);
      setNewName('');
    } catch (error) {
      if (!controller.signal.aborted) setFormError(getErrorMessage(error,
        'Nie udało się potwierdzić dodania telefonu. Sprawdź listę poniżej przed ponowieniem.'));
    } finally {
      if (request.current === controller) {
        request.current = null;
        setCreating(false);
        void refresh();
      }
    }
  }

  if (!data) {
    return <div className="mx-auto max-w-3xl px-4 py-10 text-slate-900">
      <h1 className="text-2xl font-bold">Obsługa wejść</h1>
      <p role="status" className="mt-4">{result.isLoading ? 'Ładowanie danych wydarzenia…'
        : denied ? 'Nie masz dostępu do obsługi wejść tego wydarzenia.' : 'Nie udało się pobrać danych wydarzenia.'}</p>
      {!result.isLoading && !denied && <button type="button" className="mt-3 min-h-11 font-semibold text-indigo-700"
        onClick={() => void result.refetch()}>Spróbuj ponownie</button>}
      <Link href="/moje-wydarzenia" className="mt-4 block text-sm text-indigo-700">Wróć do moich wydarzeń</Link>
    </div>;
  }

  const { live, devices } = data;
  // Include historical admissions even if a used ticket was later refunded.
  const total = live.entries + live.unused;
  const paired = expired ? 0 : devices.filter(d => d.is_active && !d.expired && d.last_seen_at).length;
  const recent = conflicts ? data.recent_conflicts : data.recent_scans;
  const timestamp = Date.parse(live.updated_at);
  const pairing = target && !unavailable && !connected;
  const waitingForList = pendingId !== null && !devices.some(d => d.id === pendingId);

  return (
    <div className="mx-auto max-w-4xl space-y-5 px-4 py-6 text-slate-950 sm:space-y-6 sm:py-8">
      <header className="min-w-0">
        <Link href={`/bilety/organizator/zarzadzaj/${eventId}`}
          className="text-sm font-medium text-indigo-700 hover:underline">← Zarządzanie biletami</Link>
        <h1 className="mt-3 text-3xl font-bold tracking-tight">Obsługa wejść</h1>
        <p className="mt-1 break-words text-base font-semibold text-slate-700">{live.title}</p>
        {!expired && data.entry_opens_at && <p className="mt-1 flex items-start gap-1.5 text-sm text-slate-600">
          <Clock3 className="mt-0.5 size-4 shrink-0" aria-hidden />{entryWindowLabel(data)}
        </p>}
      </header>

      {stale && <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-50 px-4 py-2 text-sm text-amber-950">
        Dane mogą być nieaktualne. Sprawdź połączenie.
        <button type="button" className="inline-flex min-h-11 items-center gap-2 font-semibold" onClick={() => void result.refetch()}>
          <RefreshCw className="size-4" aria-hidden />Odśwież
        </button>
      </div>}

      <section aria-label="Podsumowanie wejść" className="overflow-hidden rounded-2xl bg-slate-950 text-white shadow-sm">
        <dl className="grid grid-cols-[1.4fr_1fr] items-start gap-3 p-4 sm:grid-cols-[1.8fr_1fr] sm:gap-8 sm:px-7 sm:py-6">
          <div className="min-w-0">
            <dt className="text-sm font-medium text-sky-100">Potwierdzone wejścia</dt>
            <dd className="mt-2 flex flex-wrap items-baseline gap-x-2 tabular-nums">
              <strong className="text-4xl font-semibold tracking-tight sm:text-5xl">{live.entries.toLocaleString('pl-PL')}</strong>
              <span className="text-lg text-slate-300">z {total.toLocaleString('pl-PL')}</span>
            </dd>
            {total > 0 ? <dd role="progressbar" aria-label="Wykorzystane bilety" aria-valuenow={live.entries}
              aria-valuemin={0} aria-valuemax={total} className="mt-3 h-2 overflow-hidden rounded-full bg-slate-700">
              <div className="h-full rounded-full bg-teal-400 motion-safe:transition-[width]" style={{ width: (100 * live.entries / total) + '%' }} />
            </dd> : <dd className="mt-2 text-xs text-slate-300">Brak biletów do wykorzystania.</dd>}
          </div>
          <div className="border-l border-slate-700 pl-3 sm:pl-8">
            <dt className="text-sm font-medium text-sky-100">Połączone telefony</dt>
            <dd data-testid="paired-count" className="mt-2 text-4xl font-semibold tabular-nums sm:text-5xl">{paired}</dd>
            <dd className="mt-2 text-xs text-slate-300">{expired ? 'Dostęp wygasł' : 'Z dostępem do skanera'}</dd>
          </div>
        </dl>
        <div className="flex flex-wrap items-center justify-between gap-x-3 border-t border-slate-700 px-4 py-1 sm:px-7">
          <span className="text-xs tabular-nums text-slate-300">
            {Number.isFinite(timestamp) && 'Stan z ' + clock.format(timestamp)}
          </span>
          <Link href={`/bilety/organizator/zarzadzaj/${eventId}/bramki/odmowy`}
            className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-rose-200 hover:underline">
            <Ban className="size-4" aria-hidden />Historia odmów wejścia<ChevronRight className="size-4" aria-hidden />
          </Link>
          <Link href={`/bilety/organizator/zarzadzaj/${eventId}/bramki/wejscia`}
            className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-teal-300 hover:underline">
            <Activity className="size-4" aria-hidden />Wejścia na żywo<ChevronRight className="size-4" aria-hidden />
          </Link>
        </div>
      </section>

      {expired && <section role="status" className="space-y-1 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-800">
        <h2 className="text-base font-semibold">Dostęp do bramek wygasł</h2>
        <p>Wydarzenie zakończyło się {formatDate(data.entry_closes_at)}. Historia wejść pozostaje dostępna.</p>
        {canSync
          ? <p>Połącz telefony z internetem. Skany offline można wysłać do 12 godzin od skanu, najpóźniej {formatDate(data.sync_until)}.</p>
          : <p>Jeśli zostały niewysłane skany, zachowaj dane telefonu i przekaż je do sprawdzenia.</p>}
      </section>}

      {notice && <p role="status" className="break-words rounded-xl bg-sky-50 p-4 text-sm font-medium text-sky-950">{notice}</p>}
      {formError && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">{formError}</p>}

      {canSetUp && !pairing && <section aria-label="Skanowanie biletów" className="space-y-2">
        <div className="grid gap-3 sm:grid-cols-2">
          <a href={`/bilety/skaner/${eventId}`}
            className="flex min-h-16 items-center gap-3 rounded-xl bg-indigo-600 px-4 py-3 font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700 sm:px-5">
            <ScanLine className="size-6 shrink-0" aria-hidden />
            <span className="sm:hidden">Skanuj na tym telefonie</span>
            <span className="hidden sm:inline">Skanuj na tym urządzeniu</span>
            <ChevronRight className="ml-auto size-5 shrink-0" aria-hidden />
          </a>
          <button type="button" onClick={() => void createGate()}
            disabled={creating || waitingForList || revoke.isPending}
            className="flex min-h-16 items-center gap-3 rounded-xl border border-indigo-300 bg-white px-4 py-3 text-left font-semibold text-indigo-800 shadow-sm transition-colors hover:bg-indigo-50 disabled:opacity-60 sm:px-5">
            <QrCode className="size-6 shrink-0" aria-hidden />
            {creating ? 'Przygotowujemy kod…' : waitingForList ? 'Aktualizujemy listę…' : 'Dodaj telefon obsługi'}
            <ChevronRight className="ml-auto size-5 shrink-0" aria-hidden />
          </button>
        </div>
        <p className="text-sm leading-5 text-slate-600">Każdy telefon obsługi łączysz osobnym kodem QR. Obsługa nie potrzebuje konta.</p>
        {!data.entry_closes_at && <p className="text-sm text-amber-800">Brak daty zakończenia. Bramki działają tylko online. Po pracy wyłącz je ręcznie.</p>}
        <details className="group text-sm text-slate-700" onToggle={e => { if (!e.currentTarget.open) setNewName(''); }}>
          <summary className="inline-flex min-h-10 cursor-pointer list-none items-center gap-1 text-sm font-medium text-indigo-700 hover:underline">
            Nazwij telefon po swojemu<ChevronDown className="size-4 group-open:rotate-180" aria-hidden />
          </summary>
          <label htmlFor="gate-name" className="block font-medium">Nazwa na liście wejść (opcjonalna)</label>
          <input id="gate-name" maxLength={100} disabled={creating} value={newName} placeholder={nextPhone(devices)}
            onChange={e => setNewName(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && !e.nativeEvent.isComposing && void createGate()}
            className="mt-2 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-base" />
          <p className="mt-1 text-xs">Wpisz np. „Wejście główne” i wybierz „Dodaj telefon obsługi”.</p>
        </details>
      </section>}
      {target && pairing && (
        <GatePairing key={target.attempt} target={target} eventId={eventId}
          onRetry={() => startPairing(target.id, target.name, target.token)}
          onHide={() => setTarget(null)} />
      )}

      {devices.length > 0 && <section aria-label="Telefony obsługi" className="rounded-2xl border border-slate-200 bg-white p-4 sm:px-6">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <Smartphone className="size-5 text-indigo-600" aria-hidden />Telefony obsługi
        </h2>
        <ul className="mt-2 divide-y divide-slate-100">
          {devices.map(d => {
            const ended = d.expired || (expired && d.is_active);
            const pairedPhone = !ended && d.is_active && !!d.last_seen_at;
            return <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-3 last:pb-0">
              <div className="min-w-0 flex-1 basis-52">
                <p className="break-words font-semibold">{d.name}
                  <span className="ml-1.5 text-xs font-normal text-slate-500">#{d.id}</span>
                </p>
                <p className="mt-1 text-xs leading-5 text-slate-600">
                  <span className={pairedPhone ? 'font-semibold text-teal-700' : 'font-medium'}>
                    {ended ? 'Dostęp wygasł' : !d.is_active ? 'Wyłączona' : pairedPhone ? 'Połączony' : 'Czeka na połączenie'}
                  </span>
                  {d.last_seen_at && <> · Ostatnia aktywność {formatDate(d.last_seen_at)}</>}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {canSetUp && !target && d.is_active && !d.expired && d.last_seen_at === null && (
                  <button type="button" disabled={revoke.isPending || creating}
                    className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-indigo-50 px-3 text-sm font-semibold text-indigo-800 hover:bg-indigo-100 disabled:opacity-50"
                    onClick={() => startPairing(d.id, d.name)}>
                    <QrCode className="size-4" aria-hidden />Połącz telefon
                  </button>
                )}
                {!stale && ((d.is_active && !ended) || (canSync && ended)) && <button type="button" disabled={revoke.isPending}
                  className="min-h-11 rounded-lg px-2 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                  onClick={() => {
                    const question = expired ? `Zablokować wysyłanie zaległych skanów z bramki „${d.name}”? Niewysłane skany trzeba będzie przekazać organizatorowi z telefonu.`
                      : `Wyłączyć bramkę „${d.name}”? Najpierw zsynchronizuj skaner. Niewysłane skany trzeba będzie przekazać do sprawdzenia. Bez internetu bramka może działać do 30 minut od pobrania listy, najpóźniej do końca wydarzenia.`;
                    if (window.confirm(question)) revoke.mutate(d.id);
                  }}>{expired ? 'Zablokuj synchronizację' : 'Wyłącz bramkę'}</button>}
              </div>
            </li>;
          })}
        </ul>
      </section>}

      <div className="divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white px-4 sm:px-6">
        <section>
          <button type="button" aria-expanded={showReviews} aria-controls="gate-reviews"
            onClick={() => setShowReviews(!showReviews)} className="flex min-h-14 w-full items-center gap-2 text-left font-semibold">
            <ClipboardCheck className="size-5 shrink-0 text-indigo-600" aria-hidden />
            Skany offline
            {live.pending > 0 && <span className="rounded-full bg-amber-100 px-2 py-1 text-xs text-amber-900">Do decyzji ({live.pending})</span>}
            <ChevronDown className={`ml-auto size-4 shrink-0 ${showReviews ? 'rotate-180' : ''}`} aria-hidden />
          </button>
          <div id="gate-reviews" hidden={!showReviews} className="pb-4 [&>section]:mt-0">
            {showReviews && <GateReviews eventId={Number(eventId)} userId={userId} />}
          </div>
        </section>

        <details className="group pb-1">
          <summary className="flex min-h-14 cursor-pointer list-none items-center gap-2 font-semibold">
            <History className="size-5 text-indigo-600" aria-hidden />Historia wejść
            <ChevronDown className="ml-auto size-4 group-open:rotate-180" aria-hidden />
          </summary>
          <p className="mb-3 text-sm text-gray-600">Do 20 ostatnich prób według czasu odbioru. Przy konflikcie liczy się pierwsze wejście potwierdzone na serwerze. Sprawdź odrzucone skany z obsługą.</p>
          <div className="mb-3 flex flex-wrap gap-2">
            {['Ostatnie skany', 'Konflikty offline'].map((title, i) => <button key={title} type="button"
              className="rounded-lg border px-3 py-2 text-sm aria-pressed:bg-indigo-700 aria-pressed:text-white"
              aria-pressed={conflicts === !!i} onClick={() => setConflicts(!!i)}>{title}</button>)}
          </div>
          {!recent.length && <p className="text-sm text-gray-500">{conflicts ? 'Brak konfliktów offline.' : 'Brak skanów.'}</p>}
          <ul className="divide-y text-sm">{recent.map(row => <li key={row.id} className="py-2">
            <strong className={row.result === 'admit' ? 'text-green-700' : row.result === 'review' ? 'text-amber-700' : 'text-red-700'}>
              {row.result === 'review' ? 'Skan przekazany do sprawdzenia' : row.label}
            </strong> · {!row.gate || row.gate === '—' ? 'Bez przypisanej bramki' : row.gate} · {row.mode}
            {row.result === 'admit' && row.document_verified === true && ' · Dokument sprawdzony'}
            <div className="text-gray-600">Skan {formatDate(row.scanned_at)} · odbiór {formatDate(row.received_at)}</div>
          </li>)}</ul>
        </details>
      </div>
    </div>
  );
}
