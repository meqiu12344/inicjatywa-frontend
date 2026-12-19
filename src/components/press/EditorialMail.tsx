'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { RefreshCw } from 'lucide-react';
import { apiClient } from '@/lib/api/client';
import type { PressPage } from '@/lib/api/press';
import { Feedback, Pages } from './PressFeedback';

type Job = {
  id: number;
  access_id: number | null;
  label: string;
  attempts: number;
  created_at: string;
  next_attempt_at: string | null;
};

type MailStatus = PressPage<Job> & {
  last_run: string | null;
  last_failures: number | null;
  pending: number;
};

const path = '/press/admin/mail/';
const stamp = (value: string) => new Date(value).toLocaleString('pl-PL', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Warsaw',
});

export function EditorialMail({ userId }: { userId: number }) {
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ error?: string; message?: string }>({});
  const { data, error, refetch, isFetching } = useQuery({
    queryKey: ['press', userId, 'editorial-mail', page],
    queryFn: async () => (await apiClient.get<MailStatus>(path, { params: { page } })).data,
    retry: false,
    refetchInterval: 60_000,
    gcTime: 0,
  });

  async function retry({ id, attempts }: Job) {
    setBusy(true);
    setFeedback({});
    try {
      const { data: response } = await apiClient.post<{ result: 'sent' | 'failed' | 'skipped' }>(path, { id, attempts });
      if (response.result === 'sent') setFeedback({ message: 'E-mail wysłany.' });
      else if (response.result === 'skipped') setFeedback({ message: 'Stan wiadomości uległ zmianie. Pominięto wysyłkę.' });
      else setFeedback({ error: 'Wysyłka nie powiodła się. Sprawdź stan kolejki.' });
    } catch {
      setFeedback({ error: 'Nie udało się potwierdzić wysyłki. Odśwież kolejkę przed kolejną próbą.' });
    } finally {
      await refetch();
      setBusy(false);
    }
  }

  // The new UI can reach the old backend during a rolling release.
  if (!data && (!error || (isAxiosError(error) && error.response?.status === 404))) return null;

  return (
    <section className="press-review" aria-label="Wiadomości redakcyjne">
      <div className="press-row">
        <h3>Wiadomości redakcyjne</h3>
        <button type="button" disabled={busy || isFetching} onClick={() => void refetch()}>
          <RefreshCw size={15} aria-hidden /> Odśwież kolejkę
        </button>
      </div>
      {error && <Feedback error="Nie udało się odświeżyć stanu wiadomości." />}
      {data && (
        <>
          <p>W kolejce {data.pending} · Po nieudanej próbie {data.count}</p>
          <p className="press-muted">
            {data.last_run
              ? `Ostatnia kontrola automatyczna · ${stamp(data.last_run)} · Błędy podczas kontroli ${data.last_failures}`
              : 'Oczekiwanie na pierwszą automatyczną kontrolę kolejki.'}
          </p>
          {data.results.map(job => (
            <div className="press-row" key={job.id}>
              <p>
                <strong>{job.label}</strong> · {job.access_id ? `Wniosek nr ${job.access_id}` : `Wiadomość nr ${job.id}`}
                <br />
                <span className="press-muted">
                  {stamp(job.created_at)} · Liczba prób {job.attempts}<br />
                  {job.next_attempt_at ? `Kolejna próba od ${stamp(job.next_attempt_at)}` : 'Wymaga ręcznego ponowienia'}
                </span>
              </p>
              <button type="button" disabled={busy || isFetching || !!error} onClick={() => void retry(job)}>
                Ponów wysyłkę
              </button>
            </div>
          ))}
          <Pages data={data} page={page} setPage={setPage} />
        </>
      )}
      <Feedback {...feedback} />
    </section>
  );
}
