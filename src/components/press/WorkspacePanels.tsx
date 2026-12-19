'use client';

import { FormEvent, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bookmark, ChevronLeft, ChevronRight, Copy, KeyRound, Save, Send, Trash2 } from 'lucide-react';
import { apiClient } from '@/lib/api/client';
import { useAuthStore } from '@/stores/authStore';
import { pressExtendedFeaturesEnabled } from '@/lib/api/press';
import { PressAttachment, PressMaterial, PressPage, pressError, pressKinds, pressLocalDate, pressMedia, pressWorkflow, splitPressValues } from '@/lib/api/press';

export function QueryFailure({ error, retry }: { error: unknown; retry: () => void }) {
  return <div><p role="alert" className="press-error">{pressError(error)}</p><button onClick={retry}>Spróbuj ponownie</button></div>;
}

interface DashboardData {
  materials: number; downloads: number; saved: number; partners?: number; pending_access?: number; pending_materials?: number;
  packages: number; accounts: number; newsrooms: number; publications: number; broadcasts: number;
  staff_downloads?: number; legacy_downloads?: number; radio_packages?: number;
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
  const metrics = admin
    ? [['Pobrane pliki', data.downloads], ['Pobrane pakiety ZIP', data.packages], ['Konta pobierające', data.accounts],
       ['Redakcje pobierające', data.newsrooms], ['Zgłoszone emisje', data.broadcasts], ['Zgłoszone publikacje', data.publications]]
    : [['Dostępne materiały', data.materials], ['Moje pobrania', data.downloads], ['Zapisane', data.saved]];
  return (
    <section>
      <h2>{admin ? 'Pulpit redakcyjny' : 'Pulpit partnera'}</h2>
      {firstName && <p className="press-greeting"><strong>Cześć, {firstName}!</strong></p>}
      {admin && (
        <>
          <dl className="press-rights">
            <div><dt>Materiały do weryfikacji</dt><dd>{data.pending_materials}</dd></div>
            <div><dt>Nowe wnioski</dt><dd>{data.pending_access}</dd></div>
            <div><dt>Partnerzy</dt><dd>{data.partners}</dd></div>
            <div><dt>Wszystkie materiały</dt><dd>{data.materials}</dd></div>
          </dl>
          <h3>Aktywność partnerów</h3>
          <p className="press-muted">Każdy ZIP liczymy raz. Jego zawartość wliczamy do liczby pobranych plików. Emisje i publikacje zgłaszają sami partnerzy.</p>
        </>
      )}
      <div className="press-metrics">
        {metrics.map(([label, value]) => <div key={label}><span>{label}</span><strong>{value ?? 0}</strong></div>)}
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
            </dl>
          </section>
        )}
      </div>
    </section>
  );
}

type Preferences = { regions: string[]; topics: string[]; formats: string[]; email_frequency: string; urgent_only: boolean };

export function PreferencesPanel({ userId }: { userId: number }) {
  const query = useQuery({ queryKey: ['press', userId, 'preferences'], queryFn: async () => (await apiClient.get<Preferences>('/press/preferences/')).data, retry: false, gcTime: 0 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget); setBusy(true); setError(''); setMessage('');
    try { await apiClient.put('/press/preferences/', { regions: splitPressValues(form.get('regions')), topics: splitPressValues(form.get('topics')), formats: [...form.getAll('formats'), ...(!pressExtendedFeaturesEnabled && query.data?.formats.includes('program') ? ['program'] : [])], ...(pressExtendedFeaturesEnabled ? { email_frequency: form.get('email_frequency'), urgent_only: form.get('urgent_only') === 'on' } : {}) }); setMessage('Zainteresowania zapisane.'); }
    catch (failure) { setError(pressError(failure)); } finally { setBusy(false); }
  }
  if (query.isPending) return <p role="status">Ładowanie zainteresowań…</p>;
  if (query.isError) return <QueryFailure error={query.error} retry={() => void query.refetch()} />;
  return <form className="press-form" onSubmit={save}><h2>Moje zainteresowania</h2>{error && <p role="alert" className="press-error">{error}</p>}{message && <p role="status" className="press-success">{message}</p>}
    <label>Regiony (oddzielone przecinkami)<input name="regions" defaultValue={query.data.regions.join(', ')} /></label>
    <label>Tematy (oddzielone przecinkami)<input name="topics" defaultValue={query.data.topics.join(', ')} /></label>
    <fieldset><legend>Formaty</legend><div className="press-checks">{Object.entries(pressKinds).filter(([key]) => pressExtendedFeaturesEnabled || key !== 'program').map(([key, label]) => <label className="press-checkbox" key={key}><input type="checkbox" name="formats" value={key} defaultChecked={query.data.formats.includes(key)} />{label}</label>)}</div></fieldset>
    {pressExtendedFeaturesEnabled && <>
    <label>Powiadomienia e-mail<select name="email_frequency" defaultValue={query.data.email_frequency ?? 'off'}><option value="off">Wyłączone</option><option value="immediate">Na bieżąco</option><option value="daily">Raz dziennie</option><option value="weekly">Raz w tygodniu</option></select></label>
    <label className="press-checkbox"><input type="checkbox" name="urgent_only" defaultChecked={query.data.urgent_only} />E-maile tylko o pilnych materiałach</label>
    </>}
    <button className="press-primary" disabled={busy}><Save size={18} />Zapisz zainteresowania</button>
  </form>;
}

export function EmailAlertsToggle({ userId }: { userId: number }) {
  const query = useQuery({ queryKey: ['press', userId, 'preferences'], queryFn: async () => (await apiClient.get<Preferences>('/press/preferences/')).data, retry: false, gcTime: 0 });
  const [pending, setPending] = useState<boolean | null>(null);
  const [error, setError] = useState('');
  async function toggle(enabled: boolean) {
    setPending(enabled); setError('');
    try { await apiClient.put('/press/preferences/', { email_frequency: enabled ? 'daily' : 'off' }); await query.refetch(); }
    catch (failure) { setError(pressError(failure)); } finally { setPending(null); }
  }
  if (query.isPending) return null;
  if (query.isError) return <QueryFailure error={query.error} retry={() => void query.refetch()} />;
  return <div className="press-email-alerts">
    <label className="press-checkbox"><input type="checkbox" checked={pending ?? query.data.email_frequency !== 'off'} disabled={pending !== null} onChange={event => void toggle(event.target.checked)} />Powiadamiaj mnie e-mailem o nowych materiałach (najwyżej raz dziennie)</label>
    {error && <p role="alert" className="press-error">{error}</p>}
  </div>;
}

type BookmarkState = { saved: boolean; note: string; interested: boolean };

export function BookmarkPanel({ materialId, userId }: { materialId: number; userId: number }) {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ['press', userId, 'bookmark', materialId], queryFn: async () => (await apiClient.get<BookmarkState>(`/press/materials/${materialId}/bookmark/`)).data, retry: false, gcTime: 0 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget); setBusy(true); setError('');
    try { await apiClient.put(`/press/materials/${materialId}/bookmark/`, { note: form.get('note'), interested: form.get('interested') === 'on' }); setMessage('Zapisano.'); void queryClient.invalidateQueries({ queryKey: ['press', userId] }); }
    catch (failure) { setError(pressError(failure)); } finally { setBusy(false); }
  }
  async function remove() {
    setBusy(true); setError('');
    try { await apiClient.delete(`/press/materials/${materialId}/bookmark/`); setMessage('Usunięto z zapisanych.'); void queryClient.invalidateQueries({ queryKey: ['press', userId] }); }
    catch (failure) { setError(pressError(failure)); } finally { setBusy(false); }
  }
  if (query.isPending) return <p role="status">Ładowanie notatki…</p>;
  if (query.isError) return <QueryFailure error={query.error} retry={() => void query.refetch()} />;
  return <section className="press-section"><h3>{query.data.saved ? 'Zapisany materiał' : 'Zapisz materiał'}</h3>{error && <p role="alert" className="press-error">{error}</p>}{message && <p role="status">{message}</p>}
    <form key={String(query.data.saved)} className="press-form" onSubmit={save}><label>Moja prywatna notatka<textarea name="note" rows={3} maxLength={3000} defaultValue={query.data.note} /></label><label className="press-checkbox"><input type="checkbox" name="interested" defaultChecked={query.data.interested} />Zgłoś redakcji IK zainteresowanie tematem</label><div className="press-actions"><button disabled={busy}><Bookmark size={18} />Zapisz</button>{query.data.saved && <button type="button" disabled={busy} onClick={() => void remove()}><Trash2 size={18} />Usuń z zapisanych</button>}</div></form>
  </section>;
}

type ReviewEntry = { id: number; actor: string; status: string; previous_status: string; note: string; created_at: string };
const transitions: Record<string, string[]> = { draft: ['review'], review: ['approved', 'rejected'], approved: ['published', 'draft'], published: ['archived', 'draft'], archived: ['draft'], rejected: ['draft', 'review'] };

export function WorkflowPanel({ material, userId, admin, refresh }: { material: PressMaterial; userId: number; admin: boolean; refresh: () => void }) {
  const query = useQuery({ queryKey: ['press', userId, 'workflow', material.id], queryFn: async () => (await apiClient.get<ReviewEntry[]>(`/press/materials/${material.id}/workflow/`)).data, retry: false, gcTime: 0 });
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function change(status: string) { setBusy(true); setError(''); try { await apiClient.post(`/press/materials/${material.id}/workflow/`, { status, note }); setNote(''); refresh(); } catch (failure) { setError(pressError(failure)); } finally { setBusy(false); } }
  return <section className="press-section"><h3>Obieg redakcyjny: {pressWorkflow[material.workflow]}</h3>{error && <p role="alert" className="press-error">{error}</p>}<label>Uzasadnienie / uwagi<textarea value={note} onChange={event => setNote(event.target.value)} maxLength={3000} rows={2} /></label><div className="press-actions press-workflow-actions">{(transitions[material.workflow] ?? []).filter(status => admin || status === 'review').map(status => <button disabled={busy || (status === 'rejected' && !note.trim())} key={status} onClick={() => void change(status)}><Send size={16} />{status === 'review' ? 'Przekaż do weryfikacji' : pressWorkflow[status]}</button>)}</div>
    <details><summary>Historia decyzji i zmian</summary>{query.isError && <QueryFailure error={query.error} retry={() => void query.refetch()} />}{query.data?.map(entry => <div className="press-activity" key={entry.id}><strong>{pressWorkflow[entry.status]} · {entry.actor}</strong><span>{entry.note}</span><time>{new Date(entry.created_at).toLocaleString('pl-PL')}</time></div>)}</details>
  </section>;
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

interface Interest { id: number; material: string; newsroom: string; email: string; updated_at: string }

export function InterestsPanel({ userId }: { userId: number }) {
  const [page, setPage] = useState(1);
  const query = useQuery({ queryKey: ['press', userId, 'interests', page], queryFn: async () => (await apiClient.get<PressPage<Interest>>('/press/admin/interests/', { params: { page } })).data, retry: false, gcTime: 0 });
  if (query.isPending) return <p role="status">Ładowanie zainteresowań redakcji…</p>;
  if (query.isError) return <QueryFailure error={query.error} retry={() => void query.refetch()} />;
  return <section><h2>Zainteresowanie tematami</h2>{query.data.count === 0 && <p>Brak zgłoszeń zainteresowania.</p>}{query.data.results.map(item => <article className="press-review" key={item.id}><h3>{item.material}</h3><p>{item.newsroom}</p><a href={`mailto:${item.email}`}>{item.email}</a><p className="press-muted">{new Date(item.updated_at).toLocaleString('pl-PL')}</p></article>)}<nav className="press-pagination"><button aria-label="Poprzednia strona" disabled={!query.data.previous} onClick={() => setPage(page - 1)}><ChevronLeft size={18} /></button><span>{page}</span><button aria-label="Następna strona" disabled={!query.data.next} onClick={() => setPage(page + 1)}><ChevronRight size={18} /></button></nav></section>;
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
