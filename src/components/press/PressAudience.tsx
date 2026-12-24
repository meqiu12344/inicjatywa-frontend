'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiClient } from '@/lib/api/client';
import type { PressAccess, PressPage } from '@/lib/api/press';

type Partner = { id: number; label: string };

export function useRecipients(userId: number | undefined, audience: string, ids: number[], enabled: boolean) {
  const selected = enabled && audience === 'selected';
  const query = useQuery({
    queryKey: ['press', userId, 'approved-recipients'],
    enabled: selected,
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const byAccount = new Map<number, Partner>();
      for (let page = 1; ; page++) {
        const { data } = await apiClient.get<PressPage<PressAccess>>('/press/admin/access/', {
          params: { page, status: 'approved' }, signal,
        });
        const before = byAccount.size;
        for (const access of data.results) {
          if (access.status !== 'approved' || !Number.isInteger(access.user_id)) continue;
          byAccount.set(access.user_id, {
            id: access.user_id,
            label: [access.newsroom, access.full_name].filter(Boolean).join(' · ') || 'Redakcja bez nazwy',
          });
        }
        if (!data.next) break;
        if (before === byAccount.size) throw new Error('Niekompletna lista redakcji.');
      }
      return [...byAccount.values()].sort((a, b) => a.label.localeCompare(b.label, 'pl'));
    },
  });
  const partners = query.data ?? [];
  const chosen = partners.filter(partner => ids.includes(partner.id));
  const missing = ids.length - chosen.length;
  const blocked = selected && (!query.isSuccess || query.isFetching || !chosen.length || missing > 0);
  return { audience, query, partners, chosen, missing, blocked };
}

type Recipients = ReturnType<typeof useRecipients>;

export function RecipientSummary({ recipients }: { recipients: Recipients }) {
  const { audience, query, chosen, missing, partners } = recipients;
  if (audience !== 'selected') return (
    <p className="press-muted">Odbiorcy po publikacji · {audience === 'internal' ? 'tylko zespół IK' : 'wszystkie zatwierdzone redakcje'}</p>
  );
  if (query.isPaused || query.isError) return (
    <div className="press-actions">
      <p className="press-error" role="alert">Nie udało się sprawdzić odbiorców. Sprawdź połączenie z internetem.</p>
      <button type="button" onClick={() => void query.refetch()}>Spróbuj ponownie</button>
    </div>
  );
  if (query.isPending || query.isFetching) return <p role="status">Sprawdzam zatwierdzone redakcje…</p>;
  return (
    <div className="press-muted" aria-live="polite" style={{ overflowWrap: 'anywhere' }}>
      {chosen.length > 0 && <p><strong>Odbiorcy po publikacji ({chosen.length})</strong> · {chosen.map(item => item.label).join(', ')}</p>}
      {!partners.length ? <p>Brak zatwierdzonych redakcji.</p> : !chosen.length && <p>Wybierz przynajmniej jedną zatwierdzoną redakcję.</p>}
      {missing > 0 && <p className="press-error" role="alert">Część odbiorców nie ma już dostępu ({missing}). Zmień listę w edycji materiału.</p>}
    </div>
  );
}

export function AudienceFields({ recipients, setAudience, setIds }: {
  recipients: Recipients; setAudience: (value: string) => void; setIds: (value: number[]) => void;
}) {
  const [search, setSearch] = useState('');
  const { audience, query, partners, chosen, missing } = recipients;
  const visible = partners.filter(item => item.label.toLocaleLowerCase('pl').includes(search.trim().toLocaleLowerCase('pl')));
  const ids = chosen.map(item => item.id);
  return (
    <div className="grid min-w-0 gap-3">
      <label>
        Dostęp
        <select name="audience" value={audience} onChange={event => setAudience(event.target.value)}>
          <option value="partners">Wszystkie zatwierdzone redakcje</option>
          <option value="selected">Wybrane redakcje</option>
          <option value="internal">Wewnętrzny</option>
        </select>
      </label>
      <RecipientSummary recipients={recipients} />
      {audience === 'selected' && query.isSuccess && !query.isFetching && (
        <>
          {missing > 0 && <button type="button" onClick={() => setIds(ids)}>Usuń niedostępnych odbiorców ({missing})</button>}
          {partners.length > 0 && (
            <>
              <label>
                Szukaj redakcji lub osoby
                <input type="search" value={search} onChange={event => setSearch(event.target.value)}
                  onKeyDown={event => { if (event.key === 'Enter') event.preventDefault(); }} />
              </label>
              <div role="group" aria-label="Zatwierdzone redakcje" className="grid max-h-60 gap-2 overflow-auto p-1">
                {visible.map(item => (
                  <label key={item.id} className="press-checkbox" style={{ overflowWrap: 'anywhere' }}>
                    <input type="checkbox" checked={ids.includes(item.id)} disabled={missing > 0}
                      onChange={event => setIds(event.target.checked ? [...ids, item.id] : ids.filter(id => id !== item.id))} />
                    {item.label}
                  </label>
                ))}
                {!visible.length && <p role="status">Nie znaleziono redakcji. Zmień wyszukiwaną nazwę.</p>}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
