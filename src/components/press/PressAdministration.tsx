'use client';

import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { ArrowLeft, BarChart3, Bell, CalendarDays, Check, ChartNoAxesColumn, FilePenLine, FileText, LayoutDashboard, PieChart, Send, Users, X } from 'lucide-react';
import { apiClient } from '@/lib/api/client';
import { pressStamp } from '@/lib/pressTime';
import {
  pressAccessFields,
  pressError,
  pressMedia,
  pressMediums,
  pressExtendedFeaturesEnabled,
  pressStatuses,
  PressAccess,
  PressAccessField,
  PressDecision,
  PressDownload,
  PressPage,
} from '@/lib/api/press';
import { clearMaterialSelection, Library } from './MaterialLibrary';
import { Feedback, Pages } from './PressFeedback';
import { Dashboard } from './WorkspacePanels';
import { InterestsPanel } from './InterestsPanel';
import { PressReports } from './PressReports';
import { PressCalendar } from './PressCalendar';
import { PressPilot } from './PressPilot';
import { EditorialMail } from './EditorialMail';
import { CorrectionHistory } from './AccessCorrections';

function RightsHistory({ entry }: { entry: PressDownload }) {
  const rights = entry.rights_snapshot;
  if (!rights) return <span className="press-muted">Brak zapisu historycznego</span>;
  return (
    <details>
      <summary>Warunki z dnia {entry.action === 'preview' ? 'podglądu' : 'pobrania'}</summary>
      <dl>
        <dt>Autor</dt><dd>{rights.author}</dd>
        <dt>Podpis</dt><dd>{rights.credit}</dd>
        <dt>Licencja</dt><dd style={{ whiteSpace: 'pre-wrap' }}>{rights.license}</dd>
        {rights.rights_owner && <><dt>Właściciel praw</dt><dd>{rights.rights_owner}</dd></>}
        {rights.source && <><dt>Źródło</dt><dd>{rights.source}</dd></>}
        {rights.allowed_media.length > 0 && (
          <><dt>Dozwolone media</dt><dd>{rights.allowed_media.map(medium => pressMedia[medium] || medium).join(', ')}</dd></>
        )}
        {rights.license_expires_at && <><dt>Ważność licencji</dt><dd>{pressStamp(rights.license_expires_at)}</dd></>}
        {rights.embargo_until && (
          <><dt>Embargo ({rights.embargo_mode === 'block' ? 'blokada' : 'informacja'})</dt>
            <dd>{pressStamp(rights.embargo_until)}</dd></>
        )}
      </dl>
    </details>
  );
}

function RequestChanges({ busy, send, cancel }: {
  busy: boolean;
  send: (note: string, fields: PressAccessField[]) => void;
  cancel: () => void;
}) {
  const [note, setNote] = useState('');
  const input = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { input.current?.focus(); }, []);
  return (
    <form className="press-form press-maintain" onSubmit={event => {
      event.preventDefault();
      if (busy || !note.trim()) return;
      const fields = new FormData(event.currentTarget).getAll('fields') as PressAccessField[];
      send(note.trim(), fields);
    }}>
      <label>
        Co trzeba uzupełnić?
        <textarea required ref={input} rows={3} maxLength={3000} disabled={busy}
          placeholder="Podaj proszę link do podpisanego przez Ciebie artykułu."
          value={note} onChange={event => setNote(event.target.value)} />
      </label>
      <fieldset disabled={busy}>
        <legend>Pola do uzupełnienia (opcjonalnie)</legend>
        <div className="press-fields">
          {Object.entries(pressAccessFields).map(([field, label]) => (
            <label key={field} className="press-checkbox">
              <input type="checkbox" name="fields" value={field} />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      <div>
        <p className="press-muted">Dziennikarz zobaczy Twoją wiadomość i wskazane pola. Po uzupełnieniu wniosek wróci do oceny.</p>
        <div className="press-actions">
          <button type="submit" className="press-primary" disabled={busy || !note.trim()}>
            <Send size={17} aria-hidden />Wyślij prośbę
          </button>
          <button type="button" disabled={busy} onClick={cancel}>Anuluj</button>
        </div>
      </div>
    </form>
  );
}

type ReviewResult = { message?: string; error?: string; decided?: boolean };

function Review({ access, onDecision }: { access: PressAccess; onDecision: (result: ReviewResult) => Promise<void> }) {
  const [note, setNote] = useState('');
  const [requesting, setRequesting] = useState(false);
  const [mediumDraft, setMediumDraft] = useState<string | null>(null);
  const medium = mediumDraft ?? access.medium ?? '';
  const mediumChanged = medium !== (access.medium ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function handleFailure(failure: unknown) {
    if (isAxiosError(failure) && failure.response?.status === 409) {
      await onDecision({ error: 'Wniosek zmienił się w trakcie oceny. Sprawdź aktualne dane przed ponowną decyzją.' });
    } else {
      setError(pressError(failure));
    }
  }
  async function persistMedium() {
    const { data } = await apiClient.patch<PressAccess>(`/press/admin/access/${access.id}/medium/`, {
      medium, revision: access.revision,
    });
    if (data.id !== access.id || data.status !== access.status || data.medium !== medium ||
        (access.revision != null && (data.revision == null || data.revision <= access.revision))) {
      throw new Error('Nie udało się potwierdzić zapisu rodzaju medium.');
    }
    return data.revision;
  }
  async function saveMedium() {
    if (busy || !mediumChanged) return;
    setBusy(true);
    setError('');
    try {
      await persistMedium();
      await onDecision({ message: 'Zapisano rodzaj medium. Status dostępu pozostał bez zmian.' });
      setMediumDraft(null);
    } catch (failure) {
      await handleFailure(failure);
    } finally {
      setBusy(false);
    }
  }
  async function decide(status: string, decisionNote = note, fields?: PressAccessField[]) {
    if (busy || (mediumChanged && status !== 'approved')) return;
    setBusy(true);
    setError('');
    let savedMedium = false;
    try {
      let revision = access.revision;
      if (mediumChanged) {
        revision = await persistMedium();
        savedMedium = true;
      }
      const { data } = await apiClient.post<PressDecision>(`/press/admin/access/${access.id}/decision/`, {
        status,
        decision_note: decisionNote,
        ...(revision != null ? { revision } : {}),
        fields,
      });
      const saved = savedMedium ? 'Rodzaj medium i decyzja zapisane' : status === 'needs_info' ? 'Prośba zapisana' : 'Decyzja zapisana';
      await onDecision({
        decided: true,
        message: data.notification_sent ? `${saved}, e-mail wysłany.` : `${saved}. Wiadomość czeka na ponowną wysyłkę.`,
      });
    } catch (failure) {
      if (savedMedium) {
        await onDecision({ error: 'Zapisano rodzaj medium. Nie udało się potwierdzić zatwierdzenia. Sprawdź aktualny status wniosku przed ponowieniem.' });
      } else {
        await handleFailure(failure);
      }
    } finally {
      setBusy(false);
    }
  }
  async function technical(enabled: boolean) {
    setBusy(true);
    setError('');
    try {
      await apiClient.post(`/press/admin/access/${access.id}/technical/`, { enabled });
      await onDecision({ message: enabled ? 'Przyznano dostęp techniczny.' : 'Cofnięto dostęp techniczny i unieważniono klucz.' });
    } catch (failure) {
      setError(pressError(failure));
    } finally {
      setBusy(false);
    }
  }
  return (
    <article className="press-review">
      <div className="press-row">
        <h3>{access.full_name}</h3>
        <div className="press-actions">
          {access.resubmitted && <span className="press-tag">Uzupełniony</span>}
          <span className="press-tag" data-status={access.status}>{pressStatuses[access.status]}</span>
        </div>
      </div>
      <p>
        <strong>{access.newsroom}</strong> · <a href={`mailto:${access.email}`}>{access.email}</a>
      </p>
      <p className="press-muted">
        Ostatnie logowanie · {access.last_login ? (
          <time dateTime={access.last_login}>
            {new Date(access.last_login).toLocaleString('pl-PL', {
              dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Warsaw',
            })}
          </time>
        ) : 'brak danych'}
      </p>
      {access.status === 'needs_info' ? (
        <p>Rodzaj medium · {pressMediums[access.medium ?? '']}</p>
      ) : <div className="press-actions" style={{ alignItems: 'end' }}>
        <label>
          Rodzaj medium
          <select
            name="medium"
            disabled={busy || requesting}
            value={medium}
            onChange={event => setMediumDraft(event.target.value)}
          >
            {Object.entries(pressMediums).map(([key, label]) => (
              <option key={key} value={key}>{label}</option>
            ))}
          </select>
        </label>
        <button type="button" disabled={busy || requesting || !mediumChanged} onClick={() => void saveMedium()}>
          Zapisz rodzaj medium
        </button>
      </div>}
      <p className="press-body">{access.motivation}</p>
      <div className="press-actions">
        <a href={access.portfolio} target="_blank" rel="noopener noreferrer">
          Publikacje autora
        </a>
        {access.website && (
          <a href={access.website} target="_blank" rel="noopener noreferrer">
            Strona redakcji
          </a>
        )}
      </div>
      {access.status === 'needs_info' ? (
        <p className="press-body"><strong>Oczekiwanie na odpowiedź dziennikarza</strong>{'\n'}{access.decision_note}</p>
      ) : access.decision_note && <p><strong>Ostatnia decyzja</strong> · {access.decision_note}</p>}
      <CorrectionHistory corrections={access.corrections} />
      {pressExtendedFeaturesEnabled && access.status === 'approved' && (
        <label className="press-checkbox press-technical">
          <input
            type="checkbox"
            checked={access.api_enabled ?? false}
            disabled={busy}
            onChange={event => void technical(event.target.checked)}
          />
          Dostęp techniczny API / RSS
        </label>
      )}
      {mediumChanged && <p className="press-muted">Zatwierdzenie zapisze wybrany rodzaj medium. Przed inną decyzją zapisz go oddzielnie lub przywróć poprzedni wybór.</p>}
      <Feedback error={error} />
      {requesting && access.status === 'pending' ? (
        <RequestChanges busy={busy} send={(note, fields) => void decide('needs_info', note, fields)}
          cancel={() => { setError(''); setRequesting(false); }} />
      ) : access.status !== 'rejected' && access.status !== 'needs_info' && (
        <>
          <label>
            Uzasadnienie decyzji
            <textarea rows={2} maxLength={3000} disabled={busy} value={note} onChange={event => setNote(event.target.value)} />
          </label>
          <div className="press-actions">
            {(access.status === 'pending' || access.status === 'suspended') && (
              <button className="press-primary" disabled={busy} onClick={() => void decide('approved')}>
                <Check size={18} />
                {mediumChanged ? 'Zapisz i zatwierdź' : access.status === 'suspended' ? 'Przywróć dostęp' : 'Zatwierdź'}
              </button>
            )}
            {access.status === 'pending' && access.revision != null && (
              <button disabled={busy || mediumChanged} onClick={() => { setError(''); setRequesting(true); }}>
                <FilePenLine size={17} aria-hidden />Poproś o uzupełnienie
              </button>
            )}
            {access.status === 'pending' && (
              <button disabled={busy || mediumChanged || !note.trim()} onClick={() => void decide('rejected')}>
                <X size={18} />
                Odrzuć
              </button>
            )}
            {access.status === 'approved' && (
              <button disabled={busy || mediumChanged || !note.trim()} onClick={() => void decide('suspended')}>
                <X size={18} />
                Zawieś dostęp
              </button>
            )}
          </div>
        </>
      )}
    </article>
  );
}

export function Administration({ userId }: { userId: number }) {
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  const [selectedTab, setTab] = useState(searchParams.has('material') ? 'materials' : 'dashboard');
  // Follow links from the interests panel even when navigation reuses this instance.
  const tab = searchParams.get('pressTab') === 'pilot' ? 'pilot' :
    searchParams.get('pressTab') === 'calendar' ? 'calendar' :
    searchParams.has('material') ? 'materials' :
    searchParams.get('pressTab') === 'interests' ? 'interests' :
    searchParams.get('pressTab') === 'access' ? 'access' :
    searchParams.get('pressTab') === 'reports' ? 'reports' : selectedTab;
  const [feedback, setFeedback] = useState<ReviewResult>({});
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState('pending');
  const application = searchParams.get('application');
  const single = application !== null;
  const invalid = single && (!/^[1-9]\d*$/.test(application) || !Number.isSafeInteger(Number(application)));
  const params = single ? { application } : { page, status: filter };
  const requests = useQuery({
    queryKey: ['press', userId, 'requests', params],
    queryFn: async () =>
      (await apiClient.get<PressPage<PressAccess>>('/press/admin/access/', { params })).data,
    enabled: tab === 'access' && !invalid,
    retry: false,
    gcTime: 0,
  });
  const downloads = useQuery({
    queryKey: ['press', userId, 'downloads', page],
    queryFn: async () =>
      (await apiClient.get<PressPage<PressDownload>>('/press/admin/downloads/', { params: { page } })).data,
    enabled: tab === 'downloads',
    retry: false,
    gcTime: 0,
  });
  const visible = requests.data?.results.filter(item => !single || String(item.id) === application);
  function showList() {
    window.history.pushState(null, '', '/admin/prasa?pressTab=access');
    setPage(1);
    setFilter('pending');
  }
  async function onDecision(result: ReviewResult) {
    setFeedback(result);
    void queryClient.invalidateQueries({ queryKey: ['press', userId, 'editorial-mail'] });
    if (single && result.decided && new URLSearchParams(window.location.search).get('application') === application) {
      showList();
    } else {
      await requests.refetch();
    }
  }
  return (
    <div className="press-workspace">
      <nav className="press-sidebar" aria-label="Zarządzanie prasą">
        {[
          { key: 'dashboard', label: 'Pulpit', icon: LayoutDashboard },
          { key: 'calendar', label: 'Kalendarz', icon: CalendarDays },
          { key: 'reports', label: 'Raporty', icon: PieChart },
          { key: 'pilot', label: 'Pilotaż', icon: ChartNoAxesColumn },
          { key: 'access', label: 'Partnerzy', icon: Users },
          { key: 'materials', label: 'Materiały', icon: FileText },
          { key: 'interests', label: 'Zainteresowanie tematami', icon: Bell },
          { key: 'downloads', label: 'Historia pobrań', icon: BarChart3 },
        ].map(({ key, label, icon: Icon }) => (
          <button
            aria-current={tab === key ? 'page' : undefined}
            key={key}
            onClick={() => {
              setFeedback({});
              if (key === 'reports' || key === 'interests' || key === 'calendar' || key === 'pilot') {
                if (tab !== key || searchParams.has('interest') || searchParams.has('material')) window.history.pushState(null, '', `/admin/prasa?pressTab=${key}`);
              } else {
                if (searchParams.has('interest') || single || tab === 'calendar' || tab === 'pilot') window.history.pushState(null, '', '/admin/prasa');
                else if (tab !== key) clearMaterialSelection();
                setTab(key);
              }
              setPage(1);
            }}
          >
            <Icon size={18} />
            {label}
          </button>
        ))}
      </nav>
      <div className="press-workspace-content">
        {tab === 'calendar' && <PressCalendar userId={userId} admin />}
        {tab === 'pilot' && <PressPilot userId={userId} />}
        {tab === 'dashboard' && <Dashboard userId={userId} admin />}
        {tab === 'reports' && <PressReports userId={userId} scope="admin" />}
        {tab === 'interests' && <InterestsPanel userId={userId} page={page} setPage={setPage}
          caseId={searchParams.get('interest')} />}
        {tab === 'materials' && <Library admin userId={userId} />}
        {tab === 'access' && (
          <>
            <h2>Partnerzy</h2>
            <p className="press-muted">Sprawdź wnioski redakcji i zarządzaj dostępem do materiałów.</p>
            <EditorialMail userId={userId} />
            <Feedback message={feedback.message} error={feedback.error} />
            {single ? (
              <div className="press-row press-toolbar">
                {!invalid && <h3>Wniosek nr {application}</h3>}
                <button type="button" onClick={() => { setFeedback({}); showList(); }}>
                  <ArrowLeft size={17} aria-hidden />Lista wniosków
                </button>
              </div>
            ) : (
              <label className="press-filter">
                Status
                <select
                  value={filter}
                  onChange={event => {
                    setFeedback({});
                    setFilter(event.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">Wszystkie</option>
                  {Object.entries(pressStatuses).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {invalid ? <Feedback error="Nieprawidłowy numer wniosku." /> :
              requests.isPending && <p role="status">Ładowanie wniosków…</p>}
            {requests.isError ? (
              <>
                <Feedback error={pressError(requests.error)} />
                <button onClick={() => void requests.refetch()}>Spróbuj ponownie</button>
              </>
            ) : (
              <>
                {visible?.map(access => (
                  <Review
                    key={`${access.id}-${access.status}-${access.revision}`}
                    access={access}
                    onDecision={onDecision}
                  />
                ))}
                {visible?.length === 0 && (
                  <p className="press-empty">{single ? 'Wniosek jest niedostępny.' : 'Brak wniosków w tym statusie.'}</p>
                )}
                {!single && <Pages data={requests.data} page={page} setPage={setPage} />}
              </>
            )}
          </>
        )}
        {tab === 'downloads' && (
          <>
            <h2>Historia pobrań</h2>
            <p className="press-muted">Każdy wiersz odpowiada jednemu plikowi. Rozwiń warunki, aby sprawdzić licencję z dnia pobrania.</p>
            {downloads.isPending && <p role="status">Ładowanie historii…</p>}
            {downloads.isError ? (
              <>
                <Feedback error={pressError(downloads.error)} />
                <button onClick={() => void downloads.refetch()}>Spróbuj ponownie</button>
              </>
            ) : (
              <>
                <div className="press-table">
                  <table>
                    <thead>
                      <tr>
                        <th>Data</th>
                        <th>Konto</th>
                        <th>Materiał</th>
                        <th>Plik</th>
                        <th>Rodzaj</th>
                        <th>Prawa</th>
                      </tr>
                    </thead>
                    <tbody>
                      {downloads.data?.results.map(entry => (
                        <tr key={entry.id}>
                          <td>{new Date(entry.created_at).toLocaleString('pl-PL')}</td>
                          <td>
                            {entry.email || 'Usunięte konto'}
                            <div className="press-muted">
                              {entry.was_staff == null ? 'Starszy wpis' : entry.was_staff ? 'Personel' : entry.newsroom || 'Partner'}
                            </div>
                          </td>
                          <td>{entry.material}</td>
                          <td>{entry.filename}</td>
                          <td>{entry.action === 'preview' ? 'Podgląd' : entry.package_id
                            ? (entry.rights_snapshot?.package_type === 'radio' ? 'ZIP radiowy · ' : 'ZIP · ') + entry.package_id.slice(0, 8)
                            : 'Pobranie'}
                            {entry.action === 'download' && (
                              <small className="press-muted"><br />{entry.received_at ? 'Odbiór potwierdzony' : 'Brak potwierdzenia odbioru'}</small>
                            )}
                          </td>
                          <td><RightsHistory entry={entry} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {downloads.data?.count === 0 && <p className="press-empty">Brak pobrań.</p>}
                <Pages data={downloads.data} page={page} setPage={setPage} />
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
