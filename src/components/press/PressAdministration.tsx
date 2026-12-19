'use client';

import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BarChart3, Bell, Check, FileText, LayoutDashboard, PieChart, Users, X } from 'lucide-react';
import { apiClient } from '@/lib/api/client';
import {
  pressError,
  pressMedia,
  pressMediums,
  pressExtendedFeaturesEnabled,
  pressStatuses,
  PressAccess,
  PressDecision,
  PressDownload,
  PressPage,
} from '@/lib/api/press';
import { clearMaterialSelection, Library } from './MaterialLibrary';
import { Feedback, Pages } from './PressFeedback';
import { Dashboard } from './WorkspacePanels';
import { InterestsPanel } from './InterestsPanel';
import { PressReports } from './PressReports';
import { EditorialMail } from './EditorialMail';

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
        {rights.license_expires_at && <><dt>Ważność licencji</dt><dd>{new Date(rights.license_expires_at).toLocaleString('pl-PL')}</dd></>}
        {rights.embargo_until && (
          <><dt>Embargo ({rights.embargo_mode === 'block' ? 'blokada' : 'informacja'})</dt>
            <dd>{new Date(rights.embargo_until).toLocaleString('pl-PL')}</dd></>
        )}
      </dl>
    </details>
  );
}

function Review({ access, onDecision }: { access: PressAccess; onDecision: (message: string) => Promise<void> }) {
  const [note, setNote] = useState('');
  const [mediumDraft, setMediumDraft] = useState<string | null>(null);
  const medium = mediumDraft ?? access.medium ?? '';
  const mediumChanged = medium !== (access.medium ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function saveMedium() {
    setBusy(true);
    setError('');
    try {
      await apiClient.patch(`/press/admin/access/${access.id}/medium/`, { medium });
      await onDecision('Zapisano rodzaj medium. Status dostępu pozostał bez zmian.');
      setMediumDraft(null);
    } catch (failure) {
      setError(pressError(failure));
    } finally {
      setBusy(false);
    }
  }
  async function decide(status: string) {
    setBusy(true);
    setError('');
    try {
      const { data } = await apiClient.post<PressDecision>(`/press/admin/access/${access.id}/decision/`, {
        status,
        decision_note: note,
      });
      await onDecision(
        data.notification_sent
          ? 'Decyzja zapisana, e-mail wysłany.'
          : 'Decyzja zapisana. Wiadomość czeka na ponowną wysyłkę.',
      );
    } catch (failure) {
      setError(pressError(failure));
    } finally {
      setBusy(false);
    }
  }
  async function technical(enabled: boolean) {
    setBusy(true);
    setError('');
    try {
      await apiClient.post(`/press/admin/access/${access.id}/technical/`, { enabled });
      await onDecision(enabled ? 'Przyznano dostęp techniczny.' : 'Cofnięto dostęp techniczny i unieważniono klucz.');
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
        <span className="press-tag" data-status={access.status}>{pressStatuses[access.status]}</span>
      </div>
      <p>
        <strong>{access.newsroom}</strong> · <a href={`mailto:${access.email}`}>{access.email}</a> · ID konta {access.user_id}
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
      <div className="press-actions" style={{ alignItems: 'end' }}>
        <label>
          Rodzaj medium
          <select
            name="medium"
            disabled={busy}
            value={medium}
            onChange={event => setMediumDraft(event.target.value)}
          >
            {Object.entries(pressMediums).map(([key, label]) => (
              <option key={key} value={key}>{label}</option>
            ))}
          </select>
        </label>
        <button type="button" disabled={busy || !mediumChanged} onClick={() => void saveMedium()}>
          Zapisz rodzaj medium
        </button>
      </div>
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
      {access.decision_note && <p><strong>Ostatnia decyzja</strong> · {access.decision_note}</p>}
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
      <Feedback error={error} />
      {access.status !== 'rejected' && (
        <>
          <label>
            Uzasadnienie decyzji
            <textarea rows={2} maxLength={3000} value={note} onChange={event => setNote(event.target.value)} />
          </label>
          <div className="press-actions">
            {(access.status === 'pending' || access.status === 'suspended') && (
              <button className="press-primary" disabled={busy} onClick={() => void decide('approved')}>
                <Check size={18} />
                {access.status === 'suspended' ? 'Przywróć dostęp' : 'Zatwierdź'}
              </button>
            )}
            {access.status === 'pending' && (
              <button disabled={busy || !note.trim()} onClick={() => void decide('rejected')}>
                <X size={18} />
                Odrzuć
              </button>
            )}
            {access.status === 'approved' && (
              <button disabled={busy || !note.trim()} onClick={() => void decide('suspended')}>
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
  const tab = searchParams.has('material') ? 'materials' :
    searchParams.get('pressTab') === 'interests' ? 'interests' :
    searchParams.get('pressTab') === 'access' ? 'access' :
    searchParams.get('pressTab') === 'reports' ? 'reports' : selectedTab;
  const [message, setMessage] = useState('');
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState('pending');
  const requests = useQuery({
    queryKey: ['press', userId, 'requests', page, filter],
    queryFn: async () =>
      (await apiClient.get<PressPage<PressAccess>>('/press/admin/access/', { params: { page, status: filter } })).data,
    enabled: tab === 'access',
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
  return (
    <div className="press-workspace">
      <nav className="press-sidebar" aria-label="Zarządzanie prasą">
        {[
          { key: 'dashboard', label: 'Pulpit', icon: LayoutDashboard },
          { key: 'reports', label: 'Raporty', icon: PieChart },
          { key: 'access', label: 'Partnerzy', icon: Users },
          { key: 'materials', label: 'Materiały', icon: FileText },
          { key: 'interests', label: 'Zainteresowanie tematami', icon: Bell },
          { key: 'downloads', label: 'Historia pobrań', icon: BarChart3 },
        ].map(({ key, label, icon: Icon }) => (
          <button
            aria-current={tab === key ? 'page' : undefined}
            key={key}
            onClick={() => {
              if (key === 'reports' || key === 'interests') {
                if (tab !== key || searchParams.has('interest')) window.history.pushState(null, '', `/admin/prasa?pressTab=${key}`);
              } else {
                if (searchParams.has('interest')) window.history.pushState(null, '', '/admin/prasa');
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
            <Feedback message={message} />
            <label className="press-filter">
              Status
              <select
                value={filter}
                onChange={event => {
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
            {requests.isPending && <p role="status">Ładowanie wniosków…</p>}
            {requests.isError ? (
              <>
                <Feedback error={pressError(requests.error)} />
                <button onClick={() => void requests.refetch()}>Spróbuj ponownie</button>
              </>
            ) : (
              <>
                {requests.data?.results.map(access => (
                  <Review
                    key={access.id}
                    access={access}
                    onDecision={async message => {
                      setMessage(message);
                      void queryClient.invalidateQueries({ queryKey: ['press', userId, 'editorial-mail'] });
                      await requests.refetch();
                    }}
                  />
                ))}
                {requests.data?.count === 0 && <p className="press-empty">Brak wniosków w tym statusie.</p>}
                <Pages data={requests.data} page={page} setPage={setPage} />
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
