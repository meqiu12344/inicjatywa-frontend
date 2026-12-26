'use client';

import { useRef } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { getErrorMessage, post } from '@/lib/api/client';

export interface Delivery {
  id: number;
  status: 'sending' | 'sent' | 'partial' | 'failed';
  sent_count: number;
  fail_count: number;
  skipped_count: number;
  total: number;
  retryable: boolean;
}

export interface DeliveryHistory extends Delivery {
  title: string;
  created_at: string;
}

type SendRequest = { title: string; content: string } | { retry_id: number }
  | { draft_id: number; version: string };
type SendAttempt = { body: SendRequest & { send_key: string }; replay: boolean };

// Samo HTTP 200 lub licznik ze starszego API nie potwierdzają pełnej wysyłki.
export function validDelivery(item: Delivery): boolean {
  if (!item || !Number.isSafeInteger(item.id) || item.id < 1) return false;
  const { status, sent_count: sent, fail_count: failed, skipped_count: skipped, total } = item;
  if (status === 'sending') return true;
  if (![sent, failed, skipped, total].every(n => Number.isSafeInteger(n) && n >= 0)) return false;
  if (sent + failed + skipped !== total) return false;
  return status === (sent === 0 ? 'failed' : failed > 0 ? 'partial' : 'sent');
}

class UnknownDelivery extends Error {}

export function useNewsletterSend() {
  const client = useQueryClient();
  const busy = useRef(false);
  const mutation = useMutation({
    mutationFn: async ({ body: request }: SendAttempt) => {
      const result = await post<Delivery>('/newsletter/admin/send/', request, { timeout: 120_000 });
      if (!validDelivery(result) || ('retry_id' in request && result.id !== request.retry_id)
        || ('draft_id' in request && result.id !== request.draft_id)) {
        throw new UnknownDelivery();
      }
      return result;
    },
    networkMode: 'always',
    retry: false,
    gcTime: 0,
    onSettled: async () => {
      await client.invalidateQueries({ queryKey: ['admin-newsletter-drafts'] });
      busy.current = false;
    },
  });
  const { error, variables } = mutation;
  const code = isAxiosError(error) ? error.response?.status : undefined;
  const rejected = code != null && code >= 400 && code < 500 && code !== 409 && code !== 408;
  // Odmowa przy sprawdzaniu (np. 429) nic nie mówi o wyniku pierwotnego żądania.
  const uncertain = mutation.isError && (!rejected || variables?.replay === true);
  const message = uncertain
    ? 'Nie udało się potwierdzić wyniku. Sprawdź historię wysyłek przed rozpoczęciem nowej próby.'
    : mutation.isError ? getErrorMessage(error, 'Nie udało się rozpocząć wysyłki.') : null;

  function submit(request: SendRequest) {
    if (busy.current || error instanceof UnknownDelivery) return;
    // Po utracie odpowiedzi ponawiamy dokładnie tę samą próbę, łącznie z jej kluczem.
    const body = uncertain && variables ? variables.body : { ...request, send_key: crypto.randomUUID() };
    busy.current = true;
    mutation.mutate({ body, replay: uncertain });
  }
  return {
    submit, message, uncertain, pending: mutation.isPending, result: mutation.data,
    invalidResponse: error instanceof UnknownDelivery,
  };
}

export function DeliveryPanel({ delivery, history = false }: { delivery: Delivery; history?: boolean }) {
  const retry = useNewsletterSend();
  // Po odświeżeniu historii inny administrator mógł już zakończyć ponowienie.
  const item = history ? delivery : retry.result ?? delivery;
  if (!validDelivery(item)) return <p role="alert">Nie udało się ustalić wyniku wysyłki.</p>;
  if (item.status === 'sending') return <p role="status">Przekazywanie wiadomości do wysyłki…</p>;

  const heading = item.status === 'partial' ? 'Częściowa wysyłka'
    : item.status === 'failed' ? 'Nie przekazano żadnej wiadomości'
    : item.skipped_count ? 'Zakończono z pominięciami' : 'Przekazano wszystkie wiadomości do wysyłki';
  const color = item.status === 'sent' && !item.skipped_count
    ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
    : 'border-amber-300 bg-amber-50 text-amber-950';
  const canRetry = item.retryable === true && item.fail_count > 0 && !retry.invalidResponse;

  return (
    <div className={`space-y-2 rounded-lg border p-4 text-sm ${color}`}>
      <div role={history && !retry.result ? undefined : 'status'}>
        <p className="font-semibold">{heading}</p>
        <p>Przyjęte do wysyłki: {item.sent_count} z {item.total} · Błędy: {item.fail_count} · Pominięte: {item.skipped_count}</p>
      </div>
      {!history && <p>Przyjęcie do wysyłki nie potwierdza odbioru wiadomości.</p>}
      {item.retryable && retry.message && <p role="alert">{retry.message}</p>}
      {canRetry && (
        <button
          type="button" disabled={retry.pending}
          className="rounded-lg bg-sky-800 px-4 py-2.5 font-medium text-white hover:bg-sky-900 disabled:opacity-60"
          onClick={() => {
            if (confirm(retry.uncertain
              ? 'Sprawdzić wynik z zachowaniem identyfikatora poprzedniej próby?'
              : 'Ponowić tylko nieudane wysyłki tego wydania do nadal aktywnych i potwierdzonych odbiorców?')) {
              retry.submit({ retry_id: item.id });
            }
          }}
        >
          {retry.pending ? 'Ponawianie…' : retry.uncertain ? 'Ponów tę samą próbę' : 'Ponów tylko nieudane wysyłki'}
        </button>
      )}
    </div>
  );
}
