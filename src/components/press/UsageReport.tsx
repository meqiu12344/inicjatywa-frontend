'use client';

import { useEffect, useId, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Radio, Newspaper } from 'lucide-react';
import { apiClient } from '@/lib/api/client';
import { PressMaterial, pressError } from '@/lib/api/press';
import { useAuthStore } from '@/stores/authStore';
import styles from './UsageReport.module.css';

const options = [
  { kind: 'broadcast', label: 'Zgłoś emisję', done: 'Emisja zgłoszona', name: 'emisji', icon: Radio },
  { kind: 'publication', label: 'Zgłoś publikację', done: 'Publikacja zgłoszona', name: 'publikacji', icon: Newspaper },
] as const;
type Kind = (typeof options)[number]['kind'];
type Links = Partial<Record<Kind, string>>;
type Usage = { reported: Kind[]; links?: Links };

function useReporterId(material: PressMaterial) {
  const user = useAuthStore(state => state.user);
  const now = new Date();
  if (!user || user.is_staff || !material.published || material.audience === 'internal' ||
      (material.available_from && new Date(material.available_from) > now) ||
      (material.license_expires_at && new Date(material.license_expires_at) <= now) ||
      (material.embargo_until && new Date(material.embargo_until) > now)) return null;
  return user.id;
}

type ReportProps = { material: PressMaterial; targetId: string };

export function UsageShortcut({ material, targetId }: ReportProps) {
  const userId = useReporterId(material);
  if (!userId) return null;
  function showReport() {
    const report = document.getElementById(targetId);
    if (!(report instanceof HTMLDetailsElement)) return;
    report.open = true;
    report.querySelector('summary')?.focus({ preventScroll: true });
    report.scrollIntoView({ block: 'start' });
  }
  return (
    <button type="button" aria-controls={targetId} onClick={showReport}>
      <Newspaper size={18} aria-hidden />Zgłoś publikację lub emisję
    </button>
  );
}

export function UsageReport({ material, targetId }: ReportProps) {
  const userId = useReporterId(material);
  if (!userId) return null;
  return <UsagePanel key={`${userId}-${material.id}`} userId={userId} materialId={material.id} targetId={targetId} />;
}

function UsagePanel({ userId, materialId, targetId }: { userId: number; materialId: number; targetId: string }) {
  const notice = useId();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [drafts, setDrafts] = useState<Links>({});
  const [feedback, setFeedback] = useState<{ kind: Kind; error?: string; message?: string }>();
  const client = useQueryClient();
  const key = ['press', userId, 'usage', materialId];
  const url = `/press/materials/${materialId}/usage/`;
  const query = useQuery({
    queryKey: key,
    queryFn: async ({ signal }) => (await apiClient.get<Usage>(url, { signal })).data,
    enabled: open,
    retry: false,
    gcTime: 0,
  });
  useEffect(() => {
    if (!open || query.isPending) return;
    // The form is taller than the loading state at the very end of a long material.
    const report = document.getElementById(targetId);
    const summary = report?.querySelector('summary');
    if (summary && document.activeElement === summary) {
      const { top } = summary.getBoundingClientRect();
      if (top > window.innerHeight / 3 && top < window.innerHeight) report?.scrollIntoView({ block: 'start' });
    }
  }, [open, query.isPending, targetId]);
  async function change(kind: Kind, reported: boolean, link: string) {
    if (busy) return;
    setBusy(true);
    setFeedback(undefined);
    try {
      await client.cancelQueries({ queryKey: key });
      const { data } = await apiClient.put<Usage>(url, { kind, reported, publication_url: link });
      client.setQueryData(key, data);
      setDrafts(previous => ({ ...previous, [kind]: undefined }));
      if (!reported) setFeedback({ kind, message: 'Wycofano zgłoszenie.' });
      else if (query.data?.reported.includes(kind)) {
        setFeedback({ kind, message: link ? 'Zapisano link.' : 'Usunięto link. Zgłoszenie pozostało w raporcie.' });
      }
      void client.invalidateQueries({ queryKey: ['press', userId, 'dashboard'] });
      void client.invalidateQueries({ queryKey: ['press', userId, 'reports'] });
    } catch (failure) {
      setFeedback({ kind, error: pressError(failure) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <details id={targetId} className={`press-section ${styles.report}`} onToggle={event => setOpen(event.currentTarget.open)}>
      <summary>Zgłoś wykorzystanie materiału</summary>
      <p className="press-muted" id={notice}>
        Pobranie pliku nie zgłasza publikacji ani emisji. Na tym koncie możesz zgłosić jedną emisję i jedną publikację tego materiału.
        Powtórki nie wymagają kolejnego zgłoszenia. Link trafi do raportu dla IK i organizatora.
        Podaj tylko publiczny adres, bez prywatnych danych i kodów dostępu.
      </p>
      {query.isPending ? <p role="status">Sprawdzanie zgłoszeń…</p> : query.isError ? (
        <><p className="press-error" role="alert">{pressError(query.error)}</p>
          <button type="button" onClick={() => void query.refetch()}>Spróbuj ponownie</button></>
      ) : (
        <div className={styles.grid}>
          {options.map(({ kind, label, icon: Icon, done, name }) => {
            const reported = query.data.reported.includes(kind);
            const saved = query.data.links?.[kind] ?? '';
            const value = drafts[kind] ?? saved;
            const changed = value.trim() !== saved;
            return (
              <form key={kind} className={styles.entry} onSubmit={event => {
                event.preventDefault();
                if (!reported || changed) void change(kind, true, value.trim());
              }}>
                {reported && <strong role="status" className={styles.done}><Check size={16} aria-hidden />{done}</strong>}
                <label>
                  Publiczny link do {name} (opcjonalnie)
                  <input
                    name="publication_url" type="url" maxLength={1000} placeholder="https://…"
                    disabled={busy} value={value} aria-describedby={notice} autoComplete="off"
                    onChange={event => {
                      setDrafts({ ...drafts, [kind]: event.target.value });
                      if (feedback?.kind === kind) setFeedback(undefined);
                    }}
                  />
                </label>
                {!reported ? (
                  <button type="submit" disabled={busy}><Icon size={16} aria-hidden />{label}</button>
                ) : (
                  <>
                    {changed && (
                      <button type="submit" disabled={busy}>
                        {value.trim() ? 'Zapisz' : 'Usuń'} link do {name}
                      </button>
                    )}
                    <button type="button" disabled={busy} onClick={() => void change(kind, false, '')}>
                      Cofnij zgłoszenie {name}
                    </button>
                  </>
                )}
                {feedback?.kind === kind && (feedback.error
                  ? <span role="alert" className="press-error">{feedback.error}</span>
                  : <span role="status">{feedback.message}</span>)}
              </form>
            );
          })}
        </div>
      )}
    </details>
  );
}
