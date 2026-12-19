'use client';

import { useId, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bookmark, BookmarkCheck, Check, Hand, Save, Trash2 } from 'lucide-react';
import { apiClient } from '@/lib/api/client';
import { pressError } from '@/lib/api/press';
import { Feedback } from './PressFeedback';
import styles from './PartnerTools.module.css';

interface BookmarkState {
  saved: boolean;
  interested: boolean;
  note: string;
  notification_sent?: boolean | null;
}

export function PartnerActions({ materialId, userId }: { materialId: number; userId: number }) {
  const notice = useId();
  const client = useQueryClient();
  const key = ['press', userId, 'bookmark', materialId];
  const url = `/press/materials/${materialId}/bookmark/`;
  const bookmark = useQuery({
    queryKey: key,
    queryFn: async ({ signal }) => (await apiClient.get<BookmarkState>(url, { signal })).data,
    retry: false,
    gcTime: 0,
  });
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<string>();
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  if (bookmark.isPending) return <p role="status">Ładowanie zapisanych informacji…</p>;
  if (bookmark.isError) return (
    <div>
      <Feedback error={pressError(bookmark.error)} />
      <button onClick={() => void bookmark.refetch()}>Wczytaj zapisane informacje ponownie</button>
    </div>
  );
  const { saved, note, interested } = bookmark.data;
  const text = draft ?? note;

  async function change(action: 'save' | 'note' | 'interest' | 'remove') {
    if (busy) return;
    if (action === 'remove' && (interested || note || text)) {
      const effect = interested ? ' Wycofasz także zgłoszone zainteresowanie.' : '';
      if (!window.confirm(`Usunąć materiał z zapisanych wraz z prywatną notatką?${effect}`)) return;
    }
    setBusy(true);
    setMessage('');
    setError('');
    try {
      await client.cancelQueries({ queryKey: key });
      let updated: BookmarkState;
      if (action === 'remove') {
        await apiClient.delete(url);
        updated = { saved: false, interested: false, note: '' };
        setDraft(undefined);
        setMessage('Usunięto z zapisanych.');
      } else {
        // A private note never changes the newsroom's public expression of interest.
        const payload = action === 'interest' ? { interested: !interested } : { note: text };
        updated = (await apiClient.put<BookmarkState>(url, payload)).data;
        if (action === 'interest') {
          if (!updated.interested) setMessage('Wycofano zainteresowanie. Materiał pozostaje w zapisanych.');
          else if (updated.notification_sent === false) {
            setError('Zgłoszenie jest widoczne w panelu redakcji IK, ale nie udało się wysłać powiadomienia e-mail.');
          } else setMessage('Zgłoszono zainteresowanie. Materiał znajdziesz w zakładce „Zapisane”.');
        } else {
          setDraft(undefined);
          setMessage(action === 'note' ? 'Zapisano prywatną notatkę.' : 'Zapisano materiał.');
        }
      }
      client.setQueryData(key, updated);
      void client.invalidateQueries({ queryKey: ['press', userId, 'materials'] });
    } catch (failure) {
      setError(pressError(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={styles.actions} aria-label="Zainteresowanie i prywatna notatka">
      <h3>{interested ? 'Zgłoszono zainteresowanie' : 'Kontakt z redakcją IK'}</h3>
      <p className={styles.hint} id={notice}>
        {interested
          ? 'Redakcja IK widzi nazwę Twojej redakcji i adres e-mail. Możesz wycofać zgłoszenie.'
          : 'Po zgłoszeniu redakcja IK zobaczy nazwę Twojej redakcji i adres e-mail. Temat trafi też do zapisanych.'}
      </p>
      <div className="press-actions">
        <button type="button" disabled={busy} onClick={() => void change('interest')} aria-describedby={notice}>
          {interested ? <Check size={17} aria-hidden /> : <Hand size={17} aria-hidden />}
          {interested ? 'Wycofaj zainteresowanie' : 'Interesuje mnie ten temat'}
        </button>
        {!saved && (
          <button type="button" disabled={busy} onClick={() => void change('save')}>
            <Bookmark size={17} aria-hidden /> Zapisz materiał
          </button>
        )}
      </div>
      {saved && <p className={styles.saved}><BookmarkCheck size={16} aria-hidden /> W zapisanych</p>}
      <details>
        <summary>Prywatna notatka</summary>
        <label>
          Tylko dla Ciebie
          <textarea
            name="note"
            rows={3}
            maxLength={3000}
            placeholder="Np. zadzwonić do organizatora w piątek"
            value={text}
            disabled={busy}
            onChange={event => {
              setDraft(event.target.value);
              setMessage('');
              setError('');
            }}
          />
        </label>
        <button type="button" disabled={busy || text === note} onClick={() => void change('note')}>
          <Save size={16} aria-hidden /> Zapisz notatkę
        </button>
      </details>
      {saved && (
        <button type="button" disabled={busy} onClick={() => void change('remove')}>
          <Trash2 size={16} aria-hidden /> Usuń z zapisanych
        </button>
      )}
      <Feedback error={error} message={message} />
    </section>
  );
}
