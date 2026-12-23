'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient, getErrorMessage } from '@/lib/api/client';
import { reviewPath } from '@/lib/gate/scanner';

type Decision = 'confirmed' | 'rejected';
interface Review {
  id: number;
  gate: string;
  ticket: string | null;
  scanned_at: string;
  received_at: string;
  reason: 'handoff' | 'clock' | 'late' | 'ref_late' | 'ref_used' | 'ref_pay';
  refusal?: string;
  conflict?: string;
  can_confirm: boolean;
  blocked_reason?: string;
  decision: 'pending' | Decision;
  decided_at: string | null;
  decided_by: string | null;
}

interface Reviews {
  pending: Review[];
  pending_count: number;
  history: Review[];
  history_count: number;
}

const format = new Intl.DateTimeFormat('pl-PL', {
  dateStyle: 'medium', timeStyle: 'medium', timeZone: 'Europe/Warsaw',
});
const when = (stamp: string) => format.format(new Date(stamp));

export function GateReviews({ eventId, userId }: { eventId: number; userId: number }) {
  const [history, setHistory] = useState(false);
  const [page, setPage] = useState(1);
  const queryClient = useQueryClient();
  const url = reviewPath(eventId);
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['gate-reviews', String(eventId), userId, history, page],
    queryFn: async () => (await apiClient.get<Reviews>(url, {
      params: history ? { history_page: page } : { page },
    })).data,
    refetchInterval: 30_000,
    gcTime: 0,
  });

  const resolve = useMutation({
    mutationFn: async ({ id, decision }: { id: number; decision: Decision }) => {
      const { data } = await apiClient.post(url, { review_id: id, decision });
      if (data?.id !== id || data?.decision !== decision) throw new Error('Nie można potwierdzić decyzji.');
    },
    onSuccess: () => { if (!history && data?.pending.length === 1 && page > 1) setPage(page - 1); },
    onSettled: async () => {
      await Promise.all(['gate-reviews', 'gate-devices', 'gate-refusals'].map(key =>
        queryClient.invalidateQueries({ queryKey: [key, String(eventId)] })
      ));
    },
  });
  const decide = (row: Review, decision: Decision) => {
    const prompt = decision === 'confirmed'
      ? 'Potwierdzić wejście i oznaczyć bilet jako wykorzystany?'
      : row.refusal ? 'Oznaczyć odmowę jako sprawdzoną? Status biletu pozostanie bez zmian.'
      : 'Odrzucić zapis skanu bez zmiany statusu biletu?';
    if (window.confirm(`${row.gate} · skan #${row.id} · ${when(row.scanned_at)}\n${prompt}`)) {
      resolve.mutate({ id: row.id, decision });
    }
  };
  const rows = history ? data?.history : data?.pending;
  const count = (history ? data?.history_count : data?.pending_count) ?? 0;
  const pages = Math.ceil(count / 20);
  return (
    <section id="sprawdzenie" className="mt-8 scroll-mt-24 rounded-xl border border-gray-200 bg-white p-4 text-sm">
      <h2 className="text-base font-semibold text-gray-900">Sprawdzenie skanów offline</h2>
      <p className="mt-1 text-gray-600">Tutaj trafiają spóźnione skany, wpisy z odłączonych bramek i odmowy wymagające sprawdzenia.
        Porównaj je z historią i zapytaj obsługę, kto wszedł. Godziny podano w czasie polskim.</p>
      <div className="my-3 flex flex-wrap gap-2">
        {['Do decyzji', 'Historia decyzji'].map((title, i) => <button key={title} type="button"
          className="rounded-lg border px-3 py-2 aria-pressed:bg-indigo-700 aria-pressed:text-white"
          aria-pressed={history === !!i} disabled={resolve.isPending}
          onClick={() => { setHistory(!!i); setPage(1); resolve.reset(); }}>
          {title}{data && ` (${i ? data.history_count : data.pending_count})`}
        </button>)}
      </div>
      {isLoading && <p role="status">Pobieranie skanów…</p>}
      {isError && <p role="alert" className="text-red-700">Nie udało się odświeżyć skanów.{' '}
        <button type="button" className="underline" onClick={() => void refetch()}>Spróbuj ponownie</button></p>}
      {resolve.isError && <p role="alert" className="text-red-700">{getErrorMessage(resolve.error, 'Sprawdź w historii, czy zapisano decyzję.')}</p>}
      {resolve.isSuccess && <p role="status" className="text-green-700">Zapisano decyzję dla skanu #{resolve.variables.id}.</p>}
      {rows?.length === 0 && <p className="text-gray-500">{history ? 'Brak zapisanych decyzji.' : 'Brak skanów do sprawdzenia na tej stronie.'}</p>}
      <ul className="divide-y">{rows?.map(row => (
        <li key={row.id} className="space-y-1 py-3">
          <p className="font-semibold text-gray-900">#{row.id} · {row.gate || 'Nieznana bramka'} · {row.ticket || 'Nie rozpoznano biletu'}</p>
          {row.refusal ? <div className="text-amber-900">
            <p className="font-semibold">Odmowa · {row.refusal}</p>
            <p>{row.conflict}</p>
          </div> : <p className="text-gray-700">{row.reason === 'clock' ? 'Niepewna godzina skanu'
            : row.reason === 'late' ? 'Spóźniona synchronizacja skanu' : 'Przekazano po odłączeniu bramki'}</p>}
          <p className="text-gray-600">Skan {when(row.scanned_at)} · odbiór {when(row.received_at)}</p>
          {row.decision === 'pending' ? (
            <>
              {!row.can_confirm && <p className="text-amber-800">{row.blocked_reason || 'Nie można potwierdzić tego wejścia.'}</p>}
              <div className="flex flex-wrap gap-2 pt-1">
                {row.can_confirm && <button type="button" disabled={resolve.isPending || isError}
                  className="rounded-lg bg-indigo-700 px-3 py-2 font-semibold text-white disabled:opacity-50"
                  onClick={() => decide(row, 'confirmed')}>Potwierdź wejście</button>}
                <button type="button" disabled={resolve.isPending || isError}
                  className="rounded-lg border border-red-200 px-3 py-2 font-semibold text-red-700 disabled:opacity-50"
                  onClick={() => decide(row, 'rejected')}>{row.refusal ? 'Oznacz odmowę jako sprawdzoną' : 'Odrzuć skan'}</button>
              </div>
            </>
          ) : (
            <p className={row.decision === 'confirmed' ? 'font-medium text-green-700' : 'font-medium text-red-700'}>
              {row.refusal ? 'Sprawdzono odmowę' : row.decision === 'confirmed' ? 'Potwierdzono wejście' : 'Odrzucono skan'}{row.decided_at && ` · ${when(row.decided_at)}`}
              {row.decided_by && ` · ${row.decided_by}`}
            </p>
          )}
        </li>
      ))}</ul>
      {(pages > 1 || page > 1) && <div className="mt-2 flex items-center justify-between gap-2">
        <button type="button" disabled={page === 1 || resolve.isPending} className="p-2 text-indigo-700 disabled:text-gray-400"
          onClick={() => setPage(page - 1)}>Poprzednia</button>
        <span>Strona {page}</span>
        <button type="button" disabled={page >= pages || resolve.isPending} className="p-2 text-indigo-700 disabled:text-gray-400"
          onClick={() => setPage(page + 1)}>Następna</button>
      </div>}
    </section>
  );
}
