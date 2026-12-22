'use client';

import Link from 'next/link';
import { use, useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { DoorOpen, Plus, ScanLine, Copy, Check, ShieldAlert } from 'lucide-react';
import { useAuthStore, useHydration } from '@/stores/authStore';
import { apiClient, getErrorMessage } from '@/lib/api/client';
import { entryWindowLabel, type EntryWindow } from '@/lib/gate/entryWindow';
import { GateReviews } from './GateReviews';

interface Props {
  params: Promise<{ eventId: string }>;
}

interface GateDevice {
  id: number;
  name: string;
  is_active: boolean;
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

interface GateListResponse extends EntryWindow {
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
  const resolvedParams = use(params);
  const eventId = resolvedParams.eventId;
  const router = useRouter();
  const { isAuthenticated, user } = useAuthStore();
  const [copyMessage, setCopyMessage] = useState('');
  const [conflicts, setConflicts] = useState(false);
  const hydrated = useHydration();
  const queryClient = useQueryClient();

  const [newName, setNewName] = useState('');
  const [issuedToken, setIssuedToken] = useState<{ id: number; name: string; token: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (hydrated && !isAuthenticated) {
      router.push('/logowanie?redirect=/moje-wydarzenia');
    }
  }, [hydrated, isAuthenticated, router]);

  const { data, isLoading, isError } = useQuery({
    queryKey: ['gate-devices', eventId, user?.id],
    queryFn: async () => {
      const res = await apiClient.get(`/tickets/organizer/event/${eventId}/gates/`);
      return res.data as GateListResponse;
    },
    enabled: hydrated && isAuthenticated && !!eventId,
    refetchInterval: 30_000,
    gcTime: 0,
  });

  const revoke = useMutation({
    mutationFn: (id: number) => apiClient.patch(`/tickets/organizer/event/${eventId}/gates/`, { device_id: id }),
    onSuccess: (_, id) => {
      if (issuedToken?.id === id) setIssuedToken(null);
      setFormError(null);
      queryClient.invalidateQueries({ queryKey: ['gate-devices', eventId] });
    },
    onError: (error) => setFormError(getErrorMessage(error, 'Nie udało się odłączyć bramki.')),
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      const res = await apiClient.post(`/tickets/organizer/event/${eventId}/gates/`, {
        name: newName.trim(),
      });
      return res.data as { id: number; name: string; token: string };
    },
    onSuccess: (created) => {
      setIssuedToken(created);
      setNewName('');
      setFormError(null);
      queryClient.invalidateQueries({ queryKey: ['gate-devices', eventId] });
    },
    onError: (error) => {
      setFormError(getErrorMessage(error, 'Nie udało się utworzyć bramki.'));
    },
  });

  const handleCopy = async () => {
    if (!issuedToken) return;
    try {
      await navigator.clipboard.writeText(issuedToken.token);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard niedostępny */
    }
  };

  if (!hydrated || !isAuthenticated) return null;

  const devices = data?.devices ?? [];
  const recent = (conflicts ? data?.recent_conflicts : data?.recent_scans) ?? [];

  return (
    <div className="max-w-3xl mx-auto px-4 py-8">
      <div className="flex flex-wrap gap-3 items-center justify-between mb-6">
        <div className="flex items-center gap-2">
          <DoorOpen className="w-7 h-7 text-indigo-600" />
          <h1 className="text-2xl font-bold text-gray-900">Bramki skanujące</h1>
        </div>
        <Link
          href={`/bilety/skaner/${eventId}`}
          className="flex items-center gap-2 px-4 py-2 bg-gray-900 text-white rounded-lg text-sm font-medium hover:bg-gray-800 transition-colors"
        >
          <ScanLine className="w-4 h-4" />
          Otwórz skaner
        </Link>
      </div>

      <section className="mb-6 space-y-2 rounded-xl bg-indigo-50 p-4 text-sm text-indigo-950">
        {data && <p className="font-semibold">{entryWindowLabel(data)}</p>}
        <p>Wejście otwiera się 2 godziny przed startem, a przy samym dniu od północy.
          Bez godziny zakończenia bilety obowiązują do końca ostatniego dnia.
          Wydarzenia stałe wymagają połączenia z internetem.</p>
        <p>Utwórz osobną bramkę dla każdego urządzenia. Przekaż obsłudze link i osobno token.
          Pracownik może sprawdzać bilety bez logowania na Twoje konto.</p>
        <button type="button" className="font-semibold text-indigo-700 underline" onClick={async () => {
          const link = window.location.origin + '/bilety/skaner/' + eventId;
          try { await navigator.clipboard.writeText(link); setCopyMessage('Skopiowano sam link.'); }
          catch { setCopyMessage(link); }
        }}>Kopiuj link do skanera</button>
        <p role="status" className="break-all">{copyMessage}</p>
      </section>

      {/* Issued token banner (shown once) */}
      {issuedToken && (
        <div className="mb-6 rounded-xl border border-amber-300 bg-amber-50 p-4">
          <div className="flex items-start gap-2 mb-2">
            <ShieldAlert className="w-5 h-5 text-amber-600 mt-0.5" />
            <div>
              <p className="font-semibold text-amber-900">Token bramki „{issuedToken.name}”</p>
              <p className="text-sm text-amber-800">
                Zapisz teraz — nie będzie ponownie widoczny. Wklej go w skanerze (ustawienia bramki).
              </p>
            </div>
          </div>
          <div className="flex gap-2">
            <code className="flex-1 bg-white border border-amber-200 rounded-lg px-3 py-2 text-sm break-all">
              {issuedToken.token}
            </code>
            <button
              onClick={handleCopy}
              className="flex items-center gap-1 px-3 py-2 bg-amber-600 text-white rounded-lg text-sm font-medium hover:bg-amber-700 transition-colors"
            >
              {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              {copied ? 'Skopiowano' : 'Kopiuj'}
            </button>
          </div>
          <button
            onClick={() => setIssuedToken(null)}
            className="mt-2 text-xs text-amber-700 hover:text-amber-900"
          >
            Zapisałem token — ukryj
          </button>
        </div>
      )}

      {/* Create form */}
      <div className="mb-8 rounded-xl border border-gray-200 bg-white p-4">
        <label className="block text-sm font-medium text-gray-700 mb-1">Nazwa nowej bramki</label>
        <div className="flex gap-2">
          <input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && newName.trim() && createMutation.mutate()}
            placeholder="np. Brama A / Wejście główne"
            className="flex-1 border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          <button
            onClick={() => createMutation.mutate()}
            disabled={!newName.trim() || createMutation.isPending}
            className="flex items-center gap-1 px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium disabled:opacity-50 hover:bg-indigo-700 transition-colors"
          >
            <Plus className="w-4 h-4" />
            {createMutation.isPending ? 'Tworzenie...' : 'Utwórz bramkę'}
          </button>
        </div>
        {formError && <p className="mt-2 text-sm text-red-600">{formError}</p>}
      </div>

      {/* Device list */}
      {isLoading ? (
        <p className="text-gray-500">Ładowanie bramek...</p>
      ) : isError ? (
        <p className="text-red-600">Nie udało się pobrać listy bramek.</p>
      ) : devices.length === 0 ? (
        <p className="text-gray-500">Brak bramek. Utwórz pierwszą powyżej.</p>
      ) : (
        <ul className="space-y-2">
          {devices.map((d) => (
            <li
              key={d.id}
              className="flex flex-wrap items-center gap-3 justify-between rounded-xl border border-gray-200 bg-white px-4 py-3"
            >
              <div>
                <p className="font-medium text-gray-900">{d.name}</p>
                <p className="text-xs text-gray-500">
                  Ostatnia aktywność: {formatDate(d.last_seen_at)} · utworzono {formatDate(d.created_at)}
                </p>
              </div>
              <span
                className={`text-xs px-2 py-1 rounded-full ${
                  d.is_active ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'
                }`}
              >
                {d.is_active ? 'Aktywna' : 'Nieaktywna'}
              </span>
              {d.is_active && <button type="button" disabled={revoke.isPending}
                className="rounded-lg border border-red-200 px-3 py-2 text-sm font-medium text-red-700 disabled:opacity-50"
                onClick={() => {
                  if (window.confirm(`Wyłączyć bramkę „${d.name}”? Najpierw zsynchronizuj skaner. Po wyłączeniu tokenu niewysłane skany trzeba przekazać do sprawdzenia na urządzeniu. Bez internetu bramka może działać do 30 minut od pobrania listy.`)) revoke.mutate(d.id);
                }}>Wyłącz bramkę</button>}
            </li>
          ))}
        </ul>
      )}

      {data && user && <GateReviews key={`${eventId}:${user.id}`} eventId={Number(eventId)} userId={user.id} />}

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
