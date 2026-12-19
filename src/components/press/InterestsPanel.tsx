'use client';

import { FormEvent, useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import Link from 'next/link';
import { ArrowLeft, ChevronRight, RefreshCw, Save } from 'lucide-react';
import { apiClient } from '@/lib/api/client';
import { PressPage, pressError } from '@/lib/api/press';
import { Feedback, Pages } from './PressFeedback';
import styles from './InterestsPanel.module.css';

const path = '/press/admin/interests/';
const listUrl = '/admin/prasa?pressTab=interests';
const statuses = { new: 'Nowe', contact: 'W kontakcie', closed: 'Zakończone' };
type Status = keyof typeof statuses;
type Interest = {
  id: number; case_id?: number; material_id: number; material: string; newsroom: string; email: string;
  updated_at: string; status: Status; owner_id: number | null; owner: string | null;
};
type Case = Interest & {
  case_id: number; version: number; editors: { id: number; name: string }[];
  history: { id: number; status: Status; owner: string | null; actor: string | null; created_at: string }[];
};

const stamp = (value: string) => new Date(value).toLocaleString('pl-PL', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Warsaw',
});

function Contact({ item }: { item: Interest }) {
  return (
    <>
      <div className="press-row">
        {item.case_id && <span className={styles.badge} data-state={item.status}>{statuses[item.status]}</span>}
        <time dateTime={item.updated_at} className="press-muted">{stamp(item.updated_at)}</time>
      </div>
      <h3><Link prefetch={false} href={`/admin/prasa?material=${item.material_id}`}>{item.material}</Link></h3>
      <p>
        <strong>{item.newsroom || 'Brak nazwy redakcji'}</strong>
        {item.email && <> · <a href={`mailto:${item.email}`}>{item.email}</a></>}
      </p>
    </>
  );
}

function StatusOptions() {
  return <>{Object.entries(statuses).map(([key, label]) => <option value={key} key={key}>{label}</option>)}</>;
}

function Details({ caseId, userId }: { caseId: number; userId: number }) {
  const client = useQueryClient();
  const key = ['press', userId, 'interest', caseId];
  const endpoint = `${path}${caseId}/`;
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ error?: string; message?: string }>({});
  const { data, isPending, error, refetch } = useQuery({
    queryKey: key,
    queryFn: async ({ signal }) => (await apiClient.get<Case>(endpoint, { signal })).data,
    retry: false, gcTime: 0, refetchInterval: 30000,
  });

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!data || busy) return;
    const form = new FormData(event.currentTarget);
    const owner = form.get('owner');
    setBusy(true);
    setFeedback({});
    try {
      await client.cancelQueries({ queryKey: key });
      const response = await apiClient.patch<Case>(endpoint, {
        version: data.version, owner_id: owner ? Number(owner) : null, status: form.get('status'),
      });
      client.setQueryData(key, response.data);
      setFeedback({ message: 'Zapisano obsługę zgłoszenia.' });
      void client.invalidateQueries({ queryKey: ['press', userId, 'interests'] });
    } catch (failure) {
      if (isAxiosError(failure) && [404, 409].includes(failure.response?.status ?? 0)) {
        await refetch();
        setFeedback({ error: 'Stan zgłoszenia się zmienił. Sprawdź najnowszą wersję.' });
      } else {
        setFeedback({ error: pressError(failure) });
      }
    } finally {
      setBusy(false);
    }
  }

  if (isPending) return <p role="status">Ładowanie zgłoszenia…</p>;
  if (error || !data) return (
    <>
      <Feedback error={isAxiosError(error) && error.response?.status === 404
        ? 'To zgłoszenie zostało wycofane lub jest już niedostępne.' : pressError(error)} />
      <button onClick={() => void refetch()}>Odśwież</button>
    </>
  );
  const inactive = data.owner_id && !data.editors.some(e => e.id === data.owner_id);
  return (
    <article className="press-review">
      <Contact item={data} />
      <form className={styles.edit} key={data.version} onSubmit={save} onChange={() => setFeedback({})}>
        <label>Opiekun
          <select name="owner" defaultValue={data.owner_id ?? ''} disabled={busy}>
            <option value="">Bez opiekuna</option>
            {inactive && <option disabled value={data.owner_id!}>Nieaktywny opiekun · wybierz nowego</option>}
            {data.editors.map(e => <option value={e.id} key={e.id}>{e.name}{e.id === userId ? ' (ja)' : ''}</option>)}
          </select>
        </label>
        <label>Status zgłoszenia
          <select name="status" defaultValue={data.status} disabled={busy}><StatusOptions /></select>
        </label>
        <button type="submit" className="press-primary" disabled={busy}>
          <Save size={16} aria-hidden />{busy ? 'Zapisywanie…' : 'Zapisz zmiany'}
        </button>
      </form>
      <Feedback {...feedback} />
      <h3>Historia obsługi</h3>
      <ol className={styles.history}>
        {data.history.map(entry => (
          <li key={entry.id}>
            <strong>{statuses[entry.status]}</strong> · {entry.owner ? `Opiekun – ${entry.owner}` : 'Bez opiekuna'}
            <div className="press-muted">{stamp(entry.created_at)} · {entry.actor || 'Usunięte konto'}</div>
          </li>
        ))}
        <li><strong>Zgłoszono zainteresowanie</strong><div className="press-muted">{stamp(data.updated_at)}</div></li>
      </ol>
    </article>
  );
}

export function InterestsPanel({ userId, page, setPage, caseId }: {
  userId: number; page: number; setPage: (page: number) => void; caseId?: string | null;
}) {
  const [search, setSearch] = useState('');
  const [phrase, setPhrase] = useState('');
  const [status, setStatus] = useState('');
  const [owner, setOwner] = useState('');
  useEffect(() => {
    if (phrase === search.trim()) return;
    const timer = window.setTimeout(() => { setPhrase(search.trim()); setPage(1); }, 300);
    return () => window.clearTimeout(timer);
  }, [search, phrase, setPage]);
  const params = { page, search: phrase, status, owner };
  const query = useQuery({
    queryKey: ['press', userId, 'interests', params],
    queryFn: async ({ signal }) => (await apiClient.get<PressPage<Interest> & { workflow?: boolean }>(path, { params, signal })).data,
    enabled: !caseId, retry: false, gcTime: 0, refetchInterval: caseId ? false : 60000,
  });
  if (caseId) return (
    <section>
      <div className="press-row">
        <h2>Zgłoszenie zainteresowania</h2>
        <Link prefetch={false} href={listUrl} className={styles.back}><ArrowLeft size={16} aria-hidden />Lista zgłoszeń</Link>
      </div>
      {/^[1-9]\d*$/.test(caseId) && Number.isSafeInteger(Number(caseId))
        ? <Details key={caseId} caseId={Number(caseId)} userId={userId} />
        : <Feedback error="Nieprawidłowy numer zgłoszenia." />}
    </section>
  );
  return (
    <section>
      <div className="press-row">
        <h2>Zainteresowanie tematami</h2>
        <button type="button" disabled={query.isFetching} onClick={() => void query.refetch()}>
          <RefreshCw size={17} aria-hidden />Odśwież
        </button>
      </div>
      {(!query.data || query.data.workflow) && (
        <div className={styles.filters}>
          <label>Wyszukaj zgłoszenie
            <input type="search" maxLength={150} value={search} placeholder="Temat, redakcja lub e-mail"
              onChange={event => setSearch(event.target.value)} />
          </label>
          <label>Status
            <select value={status} onChange={e => { setStatus(e.target.value); setPage(1); }}>
              <option value="">Wszystkie</option><StatusOptions />
            </select>
          </label>
          <label>Opiekun
            <select value={owner} onChange={e => { setOwner(e.target.value); setPage(1); }}>
              <option value="">Wszyscy</option><option value="me">Przypisane do mnie</option>
              <option value="unassigned">Bez opiekuna</option>
            </select>
          </label>
        </div>
      )}
      {query.isPending && <p role="status">Ładowanie zgłoszeń…</p>}
      {query.isError && <Feedback error={pressError(query.error)} />}
      {query.isSuccess && (
        <>
          <p role="status" className="press-muted">
            {query.data.count ? `Liczba aktywnych zgłoszeń · ${query.data.count}` :
              phrase || status || owner ? 'Nie znaleziono pasujących zgłoszeń.' : 'Brak zgłoszeń zainteresowania.'}
          </p>
          {query.data.results.map(item => (
            <article className="press-review" key={item.id}>
              <Contact item={item} />
              {item.case_id && (
                <div className={`press-row ${styles.footer}`}>
                  <span>{item.owner ? `Opiekun – ${item.owner}` : 'Bez opiekuna'}</span>
                  <Link prefetch={false} href={`${listUrl}&interest=${item.case_id}`}>
                    Obsłuż zgłoszenie <ChevronRight size={16} aria-hidden />
                  </Link>
                </div>
              )}
            </article>
          ))}
          <Pages data={query.data} page={page} setPage={setPage} />
        </>
      )}
    </section>
  );
}
