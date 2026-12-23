'use client';

import Link from 'next/link';
import { use, useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { Activity, DoorOpen, Plus, ScanLine, QrCode } from 'lucide-react';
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
  result: string;
  label: string;
  scanned_at: string;
  received_at: string;
}

interface GateListResponse extends EntryWindow, GateWindow {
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
  return <Gates key={`${eventId}:${user.id}`} eventId={eventId} userId={user.id} />;
}

function Gates({ eventId, userId }: { eventId: string; userId: number }) {
  const [copyMessage, setCopyMessage] = useState('');
  const [conflicts, setConflicts] = useState(false);
  const queryClient = useQueryClient();

  const [newName, setNewName] = useState('');
  const [target, setTarget] = useState<PairingTarget | null>(null);
  const [notice, setNotice] = useState('');
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    const hide = () => setTarget(null);
    window.addEventListener('pagehide', hide);
    return () => window.removeEventListener('pagehide', hide);
  }, []);

  const pollUntil = target?.pollUntil;
  const { data, isLoading, isError, dataUpdatedAt } = useQuery({
    queryKey: ['gate-devices', eventId, userId],
    queryFn: async () => {
      const res = await apiClient.get(`/tickets/organizer/event/${eventId}/gates/`);
      return res.data as GateListResponse;
    },
    enabled: !!eventId,
    refetchInterval: () => pollUntil && pollUntil > Date.now() ? 5_000 : 30_000,
    refetchOnWindowFocus: 'always',
    gcTime: 0,
  });

  const { expired, canSync } = useGateExpiry(data, dataUpdatedAt);
  const canSetUp = !!data && !isError && !expired;
  const selected = data?.devices.find(device => device.id === target?.id);
  const connected = !!selected?.last_seen_at;
  const unavailable = selected?.is_active === false || !canSetUp;
  useEffect(() => {
    if (!target || (!unavailable && !connected)) return;
    setNotice(unavailable ? 'Kod ukryto. Sprawdź stan bramki na liście.' : `Telefon połączony z bramką „${target.name}”.`);
    setTarget(null);
  }, [target, connected, unavailable]);

  const startPairing = (id: number, name: string, token?: string) => {
    setNotice('');
    const pollUntil = Date.now() + 180_000;
    setTarget(previous => ({ id, name, token, pollUntil, attempt: (previous?.attempt ?? 0) + 1 }));
  };

  const revoke = useMutation({
    mutationFn: (id: number) => apiClient.patch(`/tickets/organizer/event/${eventId}/gates/`, { device_id: id }),
    onSuccess: (_, id) => {
      setTarget(current => current?.id === id ? null : current);
      setNotice('Bramka wyłączona.');
      setFormError(null);
      queryClient.invalidateQueries({ queryKey: ['gate-devices', eventId] });
    },
    onError: (error) => setFormError(getErrorMessage(error, 'Nie udało się odłączyć bramki.')),
  });

  async function createGate() {
    if (!canSetUp || creating || !newName.trim()) return;
    setCreating(true);
    try {
      const res = await apiClient.post(`/tickets/organizer/event/${eventId}/gates/`, {
        name: newName.trim(),
      });
      // Neither the fallback token nor the QR belongs in the shared mutation cache.
      startPairing(res.data.id, res.data.name, res.data.token);
      setNewName('');
      setFormError(null);
      queryClient.invalidateQueries({ queryKey: ['gate-devices', eventId] });
    } catch (error) {
      setFormError(getErrorMessage(error, 'Nie udało się utworzyć bramki.'));
    } finally {
      setCreating(false);
    }
  }

  const devices = data?.devices ?? [];
  const recent = (conflicts ? data?.recent_conflicts : data?.recent_scans) ?? [];

  return (
    <div className="max-w-3xl mx-auto px-4 py-8">
      <div className="flex flex-wrap gap-3 items-center justify-between mb-6">
        <div className="flex items-center gap-2">
          <DoorOpen className="w-7 h-7 text-indigo-600" />
          <h1 className="text-2xl font-bold text-gray-900">Bramki skanujące</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={`/bilety/organizator/zarzadzaj/${eventId}/bramki/wejscia`}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700">
            <Activity className="size-4" aria-hidden /> Wejścia na żywo
          </Link>
          {canSetUp && <a href={`/bilety/skaner/${eventId}`}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-800">
            <ScanLine className="size-4" aria-hidden /> Otwórz skaner
          </a>}
        </div>
      </div>

      {expired && <section role="status" className="mb-6 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-5 text-sm text-slate-800">
        <h2 className="text-base font-semibold">Dostęp do bramek wygasł</h2>
        <p>Wydarzenie zakończyło się {formatDate(data?.entry_closes_at)}. Historia wejść i decyzje dotyczące skanów pozostają dostępne.</p>
        {canSync
          ? <p>Poproś obsługę o połączenie telefonów z internetem. Wcześniejsze skany offline można wysłać do 12 godzin od skanu, najpóźniej {formatDate(data?.sync_until)}.</p>
          : <p>Automatyczna synchronizacja jest już zamknięta. Jeśli na telefonie zostały niewysłane skany, zachowaj dane urządzenia.</p>}
      </section>}
      {canSetUp && <section className="mb-6 space-y-2 rounded-xl bg-indigo-50 p-4 text-sm text-indigo-950">
        {data && <p className="font-semibold">{entryWindowLabel(data)}</p>}
        <p>{data?.entry_closes_at
          ? 'Po zakończeniu wydarzenia dostęp do bramek wygaśnie automatycznie. Jeśli nie podano godziny zakończenia, bramki działają do końca ostatniego dnia.'
          : 'Wydarzenie nie ma daty zakończenia. Bramki działają tylko online. Po pracy wyłącz je ręcznie.'}</p>
        <p>Utwórz osobną bramkę dla każdego telefonu. Pokaż obsłudze kod QR, aby mogła skanować bilety bez logowania na Twoje konto.</p>
        <button type="button" className="font-semibold text-indigo-700 underline" onClick={async () => {
          const link = window.location.origin + '/bilety/skaner/' + eventId;
          try { await navigator.clipboard.writeText(link); setCopyMessage('Skopiowano sam link.'); }
          catch { setCopyMessage(link); }
        }}>Kopiuj link do skanera</button>
        <p role="status" className="break-all">{copyMessage}</p>
      </section>}

      {notice && canSetUp && <p role="status" className="mb-4 break-words rounded-xl bg-sky-50 p-4 text-sm font-medium text-sky-950">{notice}</p>}
      {target && !unavailable && !connected && (
        <GatePairing key={target.attempt} target={target} eventId={eventId}
          onRetry={() => startPairing(target.id, target.name, target.token)}
          onHide={() => setTarget(null)} />
      )}

      {/* Create form */}
      {canSetUp && <div className="mb-8 rounded-xl border border-gray-200 bg-white p-4">
        <label htmlFor="gate-name" className="block text-sm font-medium text-gray-700 mb-1">Nazwa nowej bramki</label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            id="gate-name" maxLength={100} disabled={creating}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && void createGate()}
            placeholder="np. Brama A / Wejście główne"
            className="flex-1 border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          <button
            onClick={createGate}
            disabled={!newName.trim() || creating}
            className="flex min-h-11 items-center justify-center gap-1 px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium disabled:opacity-50 hover:bg-indigo-700 transition-colors"
          >
            <Plus className="w-4 h-4" />
            {creating ? 'Tworzenie...' : 'Utwórz bramkę'}
          </button>
        </div>
      </div>}
      {formError && <p role="alert" className="mb-3 text-sm text-red-600">{formError}</p>}

      {/* Device list */}
      {isLoading ? (
        <p className="text-gray-500">Ładowanie bramek...</p>
      ) : isError ? (
        <p className="text-red-600">Nie udało się pobrać listy bramek.</p>
      ) : devices.length === 0 ? (
        <p className="text-gray-500">{expired ? 'Brak bramek.' : 'Brak bramek. Utwórz pierwszą powyżej.'}</p>
      ) : (
        <ul className="space-y-2">
          {devices.map((d) => (
            <li
              key={d.id}
              className="flex flex-wrap items-center gap-3 justify-between rounded-xl border border-gray-200 bg-white px-4 py-3"
            >
              <div className="min-w-0 flex-1 basis-52 break-words">
                <p className="font-medium text-gray-900">{d.name}</p>
                <p className="text-xs text-gray-500">
                  Ostatnia aktywność: {formatDate(d.last_seen_at)} · utworzono {formatDate(d.created_at)}
                </p>
              </div>
              <span
                className={`text-xs px-2 py-1 rounded-full ${
                  !expired && d.is_active ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'
                }`}
              >
                {d.expired || (expired && d.is_active) ? 'Dostęp wygasł' : d.is_active ? 'Aktywna' : 'Wyłączona'}
              </span>
              {canSetUp && d.is_active && d.last_seen_at === null && (
                <button type="button" disabled={revoke.isPending || creating || target?.id === d.id}
                  className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-indigo-50 px-3 py-2 text-sm font-semibold text-indigo-800 hover:bg-indigo-100 disabled:opacity-50"
                  onClick={() => startPairing(d.id, d.name)}>
                  <QrCode className="size-4" aria-hidden />Połącz telefon
                </button>
              )}
              {((d.is_active && !expired) || (canSync && (d.expired || d.is_active))) && <button type="button" disabled={revoke.isPending}
                className="rounded-lg border border-red-200 px-3 py-2 text-sm font-medium text-red-700 disabled:opacity-50"
                onClick={() => {
                  const question = expired ? `Zablokować wysyłanie zaległych skanów z bramki „${d.name}”? Niewysłane skany trzeba będzie przekazać organizatorowi z telefonu.`
                    : `Wyłączyć bramkę „${d.name}”? Najpierw zsynchronizuj skaner. Po wyłączeniu tokenu niewysłane skany trzeba przekazać do sprawdzenia na urządzeniu. Bez internetu bramka może działać do 30 minut od pobrania listy, najpóźniej do końca wydarzenia.`;
                  if (window.confirm(question)) revoke.mutate(d.id);
                }}>{expired ? 'Zablokuj synchronizację' : 'Wyłącz bramkę'}</button>}
            </li>
          ))}
        </ul>
      )}

      {data && <GateReviews eventId={Number(eventId)} userId={userId} />}

      {data && <section className="mt-8 rounded-xl border border-gray-200 bg-white p-4">
        <h2 className="font-semibold text-gray-900">Historia wejść</h2>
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
          </strong> · {row.gate} · {row.mode}
          <div className="text-gray-600">Skan {formatDate(row.scanned_at)} · odbiór {formatDate(row.received_at)}</div>
        </li>)}</ul>
      </section>}

      <div className="mt-8">
        <Link
          href={`/bilety/organizator/zarzadzaj/${eventId}`}
          className="text-indigo-600 hover:text-indigo-700 text-sm"
        >
          ← Wróć do zarządzania biletami
        </Link>
      </div>
    </div>
  );
}
