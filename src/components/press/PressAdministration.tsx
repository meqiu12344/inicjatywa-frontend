'use client';

import { useState } from 'react';
import { isAxiosError } from 'axios';
import { useQuery } from '@tanstack/react-query';
import { BarChart3, Bell, Check, FileText, LayoutDashboard, Users, X } from 'lucide-react';
import { apiClient } from '@/lib/api/client';
import {
  pressError,
  pressMediums,
  pressExtendedFeaturesEnabled,
  pressStatuses,
  PressAccess,
  PressDecision,
  PressDownload,
  PressPage,
} from '@/lib/api/press';
import { Library } from './MaterialLibrary';
import { Feedback, Pages } from './PressFeedback';
import { Dashboard, InterestsPanel } from './WorkspacePanels';

type ReviewResult = { message?: string; error?: string; decided?: boolean };

function Review({ access, onDecision }: { access: PressAccess; onDecision: (result: ReviewResult) => Promise<void> }) {
  const [note, setNote] = useState('');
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
  async function decide(status: string) {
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
        decision_note: note,
        ...(revision != null ? { revision } : {}),
      });
      const saved = savedMedium ? 'Rodzaj medium i decyzja zapisane' : 'Decyzja zapisana';
      await onDecision({
        decided: true,
        message: data.notification_sent ? `${saved}, e-mail wysłany.` : `${saved}. Nie udało się wysłać e-maila.`,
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
        <span className="press-tag">{pressStatuses[access.status]}</span>
      </div>
      <p>
        {access.newsroom} · {access.email}
      </p>
      {access.medium !== undefined && <div className="press-actions" style={{ alignItems: 'end' }}>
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
      {access.decision_note && <p>Ostatnia decyzja: {access.decision_note}</p>}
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
      {access.status !== 'rejected' && (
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
  const [tab, setTab] = useState('dashboard');
  const [feedback, setFeedback] = useState<ReviewResult>({});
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
          { key: 'access', label: 'Partnerzy', icon: Users },
          { key: 'materials', label: 'Materiały', icon: FileText },
          { key: 'interests', label: 'Zainteresowanie tematami', icon: Bell },
          { key: 'downloads', label: 'Historia pobrań', icon: BarChart3 },
        ].map(({ key, label, icon: Icon }) => (
          <button
            aria-current={tab === key ? 'page' : undefined}
            key={key}
            onClick={() => {
              setTab(key);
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
        {tab === 'interests' && <InterestsPanel userId={userId} />}
        {tab === 'materials' && <Library admin userId={userId} />}
        {tab === 'access' && (
          <>
            <Feedback message={feedback.message} error={feedback.error} />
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
                    key={`${access.id}-${access.status}-${access.revision}`}
                    access={access}
                    onDecision={async result => {
                      setFeedback(result);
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
                      </tr>
                    </thead>
                    <tbody>
                      {downloads.data?.results.map(entry => (
                        <tr key={entry.id}>
                          <td>{new Date(entry.created_at).toLocaleString('pl-PL')}</td>
                          <td>{entry.email || 'Usunięte konto'}</td>
                          <td>{entry.material}</td>
                          <td>{entry.filename}</td>
                          <td>{entry.action === 'preview' ? 'Podgląd' : 'Pobranie'}</td>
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
