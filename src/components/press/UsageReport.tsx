'use client';

import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Radio, Newspaper } from 'lucide-react';
import { apiClient } from '@/lib/api/client';
import { PressMaterial, pressError } from '@/lib/api/press';
import { useAuthStore } from '@/stores/authStore';

const options = [
  { kind: 'broadcast', label: 'Zgłoś emisję', done: 'Emisja zgłoszona', undo: 'Cofnij zgłoszenie emisji', icon: Radio },
  { kind: 'publication', label: 'Zgłoś publikację', done: 'Publikacja zgłoszona', undo: 'Cofnij zgłoszenie publikacji', icon: Newspaper },
] as const;
type Kind = (typeof options)[number]['kind'];
type Usage = { reported: Kind[] };

export function UsageReport({ material }: { material: PressMaterial }) {
  const user = useAuthStore(state => state.user);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const client = useQueryClient();
  const key = ['press', user?.id, 'usage', material.id];
  const url = `/press/materials/${material.id}/usage/`;
  const blocked = material.embargo_until && new Date(material.embargo_until) > new Date();
  const query = useQuery({
    queryKey: key,
    queryFn: async () => (await apiClient.get<Usage>(url)).data,
    enabled: open && !!user && !user.is_staff,
    retry: false,
    gcTime: 0,
  });
  if (!user || user.is_staff || blocked || !material.published) return null;

  async function change(kind: Kind, reported: boolean) {
    setBusy(true);
    setError('');
    try {
      await client.cancelQueries({ queryKey: key });
      const { data } = await apiClient.put<Usage>(url, { kind, reported });
      client.setQueryData(key, data);
      void client.invalidateQueries({ queryKey: ['press', user?.id, 'dashboard'] });
    } catch (failure) {
      setError(pressError(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="press-section" onToggle={event => setOpen(event.currentTarget.open)}>
      <summary>Zgłoś wykorzystanie materiału</summary>
      <p className="press-muted">Po emisji lub publikacji daj znać redakcji IK. Każdy rodzaj wykorzystania możesz zgłosić raz na swoim koncie.</p>
      {query.isPending ? <p role="status">Sprawdzanie zgłoszeń…</p> : query.isError ? (
        <><p className="press-error" role="alert">{pressError(query.error)}</p>
          <button type="button" onClick={() => void query.refetch()}>Spróbuj ponownie</button></>
      ) : (
        <div className="press-row" aria-live="polite">
          {options.map(({ kind, label, icon: Icon, done, undo }) =>
            query.data.reported.includes(kind) ? (
              <div key={kind}>
                <p className="press-row"><Check size={16} aria-hidden />{done}</p>
                <button type="button" disabled={busy} onClick={() => void change(kind, false)}>{undo}</button>
              </div>
            ) : (
              <button type="button" key={kind} disabled={busy} onClick={() => void change(kind, true)}>
                <Icon size={16} aria-hidden />{label}
              </button>
            ),
          )}
        </div>
      )}
      {error && <p className="press-error" role="alert">{error}</p>}
    </details>
  );
}
