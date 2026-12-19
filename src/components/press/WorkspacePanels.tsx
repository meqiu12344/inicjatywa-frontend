'use client';

import { FormEvent, useState } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, Bookmark, Building2, Copy, Download, FileText, KeyRound, Newspaper, Radio, RefreshCw, Save, Send, Trash2, Users } from 'lucide-react';
import { apiClient } from '@/lib/api/client';
import { useAuthStore } from '@/stores/authStore';
import { PressAttachment, PressMaterial, PressPage, pressError, pressLocalDate, pressMedia, pressWorkflow } from '@/lib/api/press';
import { Feedback, Pages } from './PressFeedback';

export function QueryFailure({ error, retry }: { error: unknown; retry: () => void }) {
  return <div><p role="alert" className="press-error">{pressError(error)}</p><button onClick={retry}>Spróbuj ponownie</button></div>;
}

interface DashboardData {
  pending_file_removals?: number;
  materials: number; downloads: number; saved: number; partners?: number; pending_access?: number; pending_materials?: number;
  packages: number; accounts: number; newsrooms: number; publications: number; broadcasts: number;
  staff_downloads?: number; legacy_downloads?: number; radio_packages?: number; interested?: number;
  storage?: { upload_backend: 'cloudinary' | 'local'; cloud_files: number; local_files: number; max_file_size: number };
  file_formats: { file_format: string; count: number }[];
  recent_usage?: { id: number; material_title: string; newsroom: string; kind: 'broadcast' | 'publication'; created_at: string }[];
  recent_downloads: { id: number; attachment__original_name: string; attachment__material__title: string; created_at: string }[];
}

export function Dashboard({ userId, admin = false }: { userId: number; admin?: boolean }) {
  const firstName = useAuthStore(state => state.user?.first_name || state.user?.username);
  const query = useQuery({ queryKey: ['press', userId, 'dashboard'], queryFn: async () => (await apiClient.get<DashboardData>('/press/dashboard/')).data, retry: false, gcTime: 0 });
  if (query.isPending) return <p role="status">Ładowanie pulpitu…</p>;
  if (query.isError) return <QueryFailure error={query.error} retry={() => void query.refetch()} />;
  const data = query.data;
  const metrics: [string, number, typeof Download][] = admin
    ? [['Pobrane pliki', data.downloads, Download], ['Pobrane pakiety ZIP', data.packages, Archive], ['Konta pobierające', data.accounts, Users],
       ['Redakcje pobierające', data.newsrooms, Building2], ['Zgłoszone emisje', data.broadcasts, Radio], ['Zgłoszone publikacje', data.publications, Newspaper]]
    : [['Dostępne materiały', data.materials, FileText], ['Moje pobrania', data.downloads, Download], ['Zapisane', data.saved, Bookmark]];
  return (
    <section>
      <h2>{admin ? 'Pulpit redakcyjny' : 'Pulpit partnera'}</h2>
      {firstName && <p className="press-greeting">Cześć, {firstName}!</p>}
      {admin && (
        <>
          <dl className="press-inbox">
            <div data-pending={!!data.pending_materials}><dt>Materiały do weryfikacji</dt><dd>{data.pending_materials}</dd></div>
            <div data-pending={!!data.pending_access}><dt>Nowe wnioski</dt><dd>{data.pending_access}</dd></div>
            <div><dt>Partnerzy</dt><dd>{data.partners}</dd></div>
            <div><dt>Wszystkie materiały</dt><dd>{data.materials}</dd></div>
            <div><dt>Aktualne zgłoszenia zainteresowania</dt><dd>{data.interested ?? 0}</dd></div>
          </dl>
          <h3>Aktywność partnerów</h3>
          <p className="press-muted">Każdy ZIP liczymy raz. Jego zawartość wliczamy do liczby pobranych plików. Emisje i publikacje zgłaszają sami partnerzy.</p>
        </>
      )}
      <div className="press-metrics">
        {metrics.map(([label, value, Icon]) => (
          <div key={label}>
            <span className="press-stat-icon"><Icon size={20} aria-hidden /></span>
            <div><span>{label}</span><strong>{value ?? 0}</strong></div>
          </div>
        ))}
      </div>
      {admin && (
        <p className="press-muted">
          {data.radio_packages !== undefined && <>Pakiety radiowe wśród pobranych ZIP-ów · <strong>{data.radio_packages}</strong> z {data.packages}. </>}
          Poza statystykami partnerów pozostaje {data.staff_downloads ?? 0} pobrań plików przez personel
          oraz {data.legacy_downloads ?? 0} starszych pobrań bez zapisanej roli. Podglądy są w historii.
        </p>
      )}
      <div className="press-dashboard-grid">
        <section>
          <h3>Pobrania według typu pliku</h3>
          {data.file_formats.length === 0 && <p className="press-muted">Brak pobrań.</p>}
          {data.file_formats.map(row => (
            <div className="press-bar" key={row.file_format}>
              <span>{row.file_format === 'other' ? 'Inny' : row.file_format.toUpperCase()}<b>{row.count}</b></span>
              <meter min={0} max={Math.max(data.downloads, 1)} value={row.count} />
            </div>
          ))}
        </section>
        {admin && (
          <section>
            <h3>Ostatnie zgłoszenia redakcji</h3>
            {!data.recent_usage?.length && <p className="press-muted">Brak zgłoszonych emisji i publikacji.</p>}
            {data.recent_usage?.map(item => (
              <div className="press-activity" key={item.id}>
                <strong>{item.material_title}</strong>
                <span>{item.kind === 'broadcast' ? 'Emisja' : 'Publikacja'} · {item.newsroom}</span>
                <time>{new Date(item.created_at).toLocaleString('pl-PL')}</time>
              </div>
            ))}
          </section>
        )}
        <section>
          <h3>{admin ? 'Ostatnie pobrania partnerów' : 'Moja ostatnia aktywność'}</h3>
          {data.recent_downloads.length === 0 && <p className="press-muted">Brak aktywności.</p>}
          {data.recent_downloads.map(item => (
            <div className="press-activity" key={item.id}>
              <strong>{item.attachment__material__title}</strong>
              <span>{item.attachment__original_name}</span>
              <time>{new Date(item.created_at).toLocaleString('pl-PL')}</time>
            </div>
          ))}
        </section>
        {admin && data.storage && (
          <section>
            <h3>Magazyn plików</h3>
            <dl className="press-rights">
              <div><dt>Nowe załączniki</dt><dd>{data.storage.upload_backend === 'cloudinary' ? 'Cloudinary · dostęp chroniony' : 'Prywatny katalog lokalny'}</dd></div>
              <div><dt>Cloudinary / lokalne</dt><dd>{data.storage.cloud_files} / {data.storage.local_files}</dd></div>
              <div><dt>Limit pojedynczego pliku</dt><dd>{Math.round(data.storage.max_file_size / 1024 / 1024)} MiB</dd></div>
              {!!data.pending_file_removals && (
                <div><dt>Pliki czekające na usunięcie z magazynu</dt><dd>{data.pending_file_removals}</dd></div>
              )}
            </dl>
          </section>
        )}
      </div>
    </section>
  );
}

type BookmarkState = { saved: boolean; note: string };

export function BookmarkPanel({ materialId, userId }: { materialId: number; userId: number }) {
  const path = `/press/materials/${materialId}/bookmark/`;
  const queryClient = useQueryClient();
  const key = ['press', userId, 'bookmark', materialId];
  const query = useQuery({
    queryKey: key,
    queryFn: async () => (await apiClient.get<BookmarkState>(path)).data,
    retry: false,
    gcTime: 0,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  async function update(note: string | null) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      if (note === null) {
        await apiClient.delete(path);
        queryClient.setQueryData(key, { saved: false, note: '' });
        setMessage('Usunięto z zapisanych.');
      } else {
        const { data } = await apiClient.put<BookmarkState>(path, { note });
        queryClient.setQueryData(key, data);
        setMessage('Zapisano prywatną notatkę.');
      }
    } catch (failure) {
      setError(pressError(failure));
    } finally {
      setBusy(false);
    }
  }

  if (query.isPending) return <p role="status">Ładowanie notatki…</p>;
  if (query.isError) return <QueryFailure error={query.error} retry={() => void query.refetch()} />;
  return (
    <section className="press-section">
      <h3>{query.data.saved ? 'Zapisany materiał' : 'Zapisz materiał'}</h3>
      <Feedback error={error} message={message} />
      <form
        key={String(query.data.saved)}
        className="press-form"
        onSubmit={event => {
          event.preventDefault();
          void update(String(new FormData(event.currentTarget).get('note') ?? ''));
        }}
      >
        <label>
          Moja prywatna notatka
          <textarea name="note" disabled={busy} rows={3} maxLength={3000} defaultValue={query.data.note} />
        </label>
        <div className="press-actions">
          <button disabled={busy}><Bookmark size={18} aria-hidden />Zapisz</button>
          {query.data.saved && (
            <button type="button" disabled={busy} onClick={() => void update(null)}>
              <Trash2 size={18} aria-hidden />Usuń z zapisanych
            </button>
          )}
        </div>
      </form>
    </section>
  );
}

type ReviewEntry = { id: number; actor: string; status: string; previous_status: string; note: string; created_at: string };
const transitions: Record<string, string[]> = {
  draft: ['review'], review: ['approved', 'rejected'], approved: ['published', 'draft'],
  published: ['archived', 'draft'], archived: ['draft'], rejected: ['draft', 'review'],
};
const actionLabels: Record<string, string> = {
  review: 'Przekaż do weryfikacji', approved: 'Zaakceptuj', rejected: 'Odeślij do poprawy',
  published: 'Opublikuj', archived: 'Przenieś do archiwum', draft: 'Przywróć szkic',
};

function workflowFeedback(status: string, sent?: boolean | null) {
  const action = status === 'review'
    ? 'Przekazano materiał do weryfikacji.'
    : status === 'rejected' ? 'Odesłano materiał do poprawy.' : 'Zapisano zmianę statusu.';
  if (sent === false) return { error: `${action} Nie udało się wysłać powiadomienia e-mail. Decyzja jest widoczna w panelu.` };
  return { message: sent ? `${action} Wysłano powiadomienie e-mail.` : action };
}

export function WorkflowPanel({ material, userId, admin, refresh }: {
  material: PressMaterial; userId: number; admin: boolean; refresh: () => void;
}) {
  const path = `/press/materials/${material.id}/workflow/`;
  const query = useQuery({
    queryKey: ['press', userId, 'workflow', material.id],
    queryFn: async () => (await apiClient.get<ReviewEntry[]>(path)).data,
    retry: false,
    gcTime: 0,
  });
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ error?: string; message?: string }>({});
  const actions = (transitions[material.workflow] ?? []).filter(status => admin || status === 'review');
  if (admin && (material.requires_archive || material.published) && !actions.includes('archived')) {
    actions.push('archived');
  }
  const correction = material.workflow === 'rejected' && query.data?.find(
    entry => entry.status === 'rejected' && entry.previous_status !== 'rejected' && entry.note.trim(),
  );

  async function change(status: string) {
    setBusy(true);
    setFeedback({});
    try {
      const { data } = await apiClient.post<{ notification_sent?: boolean | null }>(path, { status, note });
      setNote('');
      setFeedback(workflowFeedback(status, data.notification_sent));
      refresh();
    } catch (failure) {
      setFeedback({ error: pressError(failure) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="press-section">
      <h3>Obieg redakcyjny · {pressWorkflow[material.workflow]}</h3>
      <Feedback {...feedback} />
      {query.isPending && <p role="status">Ładowanie historii decyzji…</p>}
      {query.isError && <QueryFailure error={query.error} retry={() => void query.refetch()} />}
      {correction && (
        <div className="press-status">
          <div>
            <strong>Uwagi redakcji do poprawy</strong>
            <p className="press-body">{correction.note}</p>
          </div>
        </div>
      )}
      {actions.length > 0 && (
        <>
          <label>
            {admin ? 'Uzasadnienie decyzji' : 'Uwagi dla redakcji (opcjonalne)'}
            <textarea value={note} disabled={busy} onChange={event => setNote(event.target.value)} maxLength={3000} rows={2} />
          </label>
          {actions.includes('rejected') && (
            <p className="press-muted">Aby odesłać materiał do poprawy, opisz autorowi, co powinien zmienić.</p>
          )}
          <div className="press-actions press-workflow-actions">
            {actions.map(status => (
              <button
                type="button"
                disabled={busy || (status === 'rejected' && !note.trim())}
                key={status}
                onClick={() => void change(status)}
              >
                <Send size={16} aria-hidden />{actionLabels[status]}
              </button>
            ))}
          </div>
        </>
      )}
      {!!query.data?.length && (
        <details>
          <summary>Historia decyzji i zmian</summary>
          {query.data.map(entry => (
            <div className="press-activity" key={entry.id}>
              <strong>{pressWorkflow[entry.status]}{entry.actor && ` · ${entry.actor}`}</strong>
              {entry.note && <span className="press-body">{entry.note}</span>}
              <time dateTime={entry.created_at}>{new Date(entry.created_at).toLocaleString('pl-PL')}</time>
            </div>
          ))}
        </details>
      )}
    </section>
  );
}

export function RightsFields({ rights }: { rights?: Partial<PressAttachment> }) {
  return <><div className="press-fields"><label>Właściciel praw (opcjonalne)<input name="rights_owner" maxLength={200} defaultValue={rights?.rights_owner} /></label><label>Źródło (opcjonalne)<input name="source" maxLength={300} defaultValue={rights?.source} /></label><label>Wygaśnięcie licencji (opcjonalne)<input name="license_expires_at" type="datetime-local" defaultValue={pressLocalDate(rights?.license_expires_at)} /></label></div><fieldset><legend>Dozwolone media (opcjonalne)</legend><div className="press-checks">{Object.entries(pressMedia).map(([key, label]) => <label className="press-checkbox" key={key}><input type="checkbox" name="allowed_media" value={key} defaultChecked={rights?.allowed_media?.includes(key)} />{label}</label>)}</div></fieldset></>;
}

export function AttachmentRights({ attachment, refresh }: { attachment: PressAttachment; refresh: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget); setBusy(true); setError(''); setMessage('');
    const values = Object.fromEntries(form.entries());
    try { await apiClient.patch(`/press/attachments/${attachment.id}/rights/`, { ...values, allowed_media: form.getAll('allowed_media'), license_expires_at: values.license_expires_at ? new Date(String(values.license_expires_at)).toISOString() : null }); setMessage('Prawa pliku zapisane.'); refresh(); }
    catch (failure) { setError(pressError(failure)); } finally { setBusy(false); }
  }
  return <details className="press-file-rights"><summary>Prawa pliku: {attachment.original_name}</summary><form className="press-form" onSubmit={save}>{error && <p role="alert" className="press-error">{error}</p>}{message && <p role="status">{message}</p>}<RightsFields rights={attachment} /><label>Autor<input name="author" maxLength={200} defaultValue={attachment.author} /></label><label>Wymagany podpis<input name="credit" maxLength={300} defaultValue={attachment.credit} /></label><label>Licencja pliku<textarea name="license" rows={3} maxLength={3000} defaultValue={attachment.license} /></label><button disabled={busy}><Save size={16} />Zapisz prawa pliku</button></form></details>;
}

interface Interest {
  id: number;
  material_id: number;
  material: string;
  newsroom: string;
  email: string;
  updated_at: string;
}

export function InterestsPanel({ userId, page, setPage }: {
  userId: number; page: number; setPage: (page: number) => void;
}) {
  const query = useQuery({
    queryKey: ['press', userId, 'interests', page],
    queryFn: async () => (await apiClient.get<PressPage<Interest>>('/press/admin/interests/', { params: { page } })).data,
    retry: false,
    gcTime: 0,
  });
  return (
    <section>
      <div className="press-row">
        <h2>Zainteresowanie tematami</h2>
        <button type="button" disabled={query.isFetching} onClick={() => void query.refetch()}>
          <RefreshCw size={17} aria-hidden />Odśwież
        </button>
      </div>
      {query.isPending && <p role="status">Ładowanie zgłoszeń…</p>}
      {query.isError && (
        <>
          <QueryFailure error={query.error} retry={() => void query.refetch()} />
          {page > 1 && <button type="button" onClick={() => setPage(1)}>Wróć na pierwszą stronę</button>}
        </>
      )}
      {query.isSuccess && (
        <>
          <p role="status" className="press-muted">
            {query.data.count ? `Liczba aktywnych zgłoszeń · ${query.data.count}` : 'Brak zgłoszeń zainteresowania.'}
          </p>
          {query.data.results.map(item => (
            <article className="press-review" key={item.id}>
              <div className="press-row">
                <h3>
                  <Link prefetch={false} href={`/admin/prasa?material=${item.material_id}`}>{item.material}</Link>
                </h3>
                <time dateTime={item.updated_at} className="press-muted">
                  {new Date(item.updated_at).toLocaleString('pl-PL', { dateStyle: 'medium', timeStyle: 'short' })}
                </time>
              </div>
              <p>
                <strong>{item.newsroom || 'Brak nazwy redakcji'}</strong>
                {item.email && <> · <a href={`mailto:${item.email}`}>{item.email}</a></>}
              </p>
            </article>
          ))}
          <Pages data={query.data} page={page} setPage={setPage} />
        </>
      )}
    </section>
  );
}

export function IntegrationsPanel({ userId }: { userId: number }) {
  const query = useQuery({ queryKey: ['press', userId, 'key'], queryFn: async () => (await apiClient.get<{ enabled: boolean; has_key: boolean; last_used_at: string | null; requests: number }>('/press/key/')).data, retry: false, gcTime: 0 });
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  async function generate() { setBusy(true); setError(''); setMessage(''); try { const { data } = await apiClient.post<{ key: string }>('/press/key/'); setToken(data.key); void query.refetch(); } catch (failure) { setError(pressError(failure)); } finally { setBusy(false); } }
  async function revoke() { setBusy(true); setError(''); try { await apiClient.delete('/press/key/'); setToken(''); setMessage('Klucz unieważniony.'); void query.refetch(); } catch (failure) { setError(pressError(failure)); } finally { setBusy(false); } }
  if (query.isPending) return <p role="status">Ładowanie dostępu technicznego…</p>;
  if (query.isError) return <QueryFailure error={query.error} retry={() => void query.refetch()} />;
  return <section><h2>API i RSS</h2>{error && <p role="alert" className="press-error">{error}</p>}{message && <p role="status">{message}</p>}<p>Status: {query.data.enabled ? 'Dostęp techniczny aktywny' : 'Dostęp techniczny nieprzyznany'}</p><p>Zapytania: {query.data.requests}</p><p>Ostatnie użycie: {query.data.last_used_at ? new Date(query.data.last_used_at).toLocaleString('pl-PL') : 'Brak'}</p>
    {token && <div className="press-key"><label>Nowy klucz API<input type="password" readOnly value={token} autoComplete="off" /></label><button title="Kopiuj klucz API" aria-label="Kopiuj klucz API" onClick={async () => { try { await navigator.clipboard.writeText(token); setMessage('Klucz skopiowany.'); } catch { setError('Nie udało się skopiować klucza.'); } }}><Copy size={18} /></button></div>}
    <div className="press-actions"><button disabled={busy || !query.data.enabled} onClick={() => void generate()}><KeyRound size={18} />{query.data.has_key ? 'Zastąp klucz nowym' : 'Wygeneruj klucz'}</button>{query.data.has_key && <button disabled={busy} onClick={() => void revoke()}><Trash2 size={18} />Unieważnij klucz</button>}</div>
  </section>;
}
