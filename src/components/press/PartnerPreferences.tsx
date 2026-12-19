'use client';

import { FormEvent, useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, Save, SlidersHorizontal } from 'lucide-react';
import { apiClient } from '@/lib/api/client';
import { pressError, pressExtendedFeaturesEnabled, pressKinds, splitPressValues } from '@/lib/api/press';
import { Feedback } from './PressFeedback';
import { PressLabels } from './PressLabels';
import styles from './PartnerTools.module.css';

interface Preferences {
  regions: string[];
  topics: string[];
  formats: string[];
  email_frequency: 'off' | 'immediate' | 'daily' | 'weekly';
  urgent_only: boolean;
  available_regions?: string[];
  available_topics?: string[];
  alert_preview?: boolean;
}

type Preview = { count: number; reset: boolean; sample: string[] };

function fields(form: FormData, initial: Preferences) {
  const regions = [...new Set(splitPressValues(form.get('regions')))];
  const topics = [...new Set(splitPressValues(form.get('topics')))];
  const formats = form.getAll('formats').map(String);
  if (!pressExtendedFeaturesEnabled && initial.formats.includes('program')) formats.push('program');
  return { regions, topics, formats, urgent_only: form.has('urgent_only'), email_frequency: form.get('email_frequency') };
}

function SettingsForm({ initial, userId }: { initial: Preferences; userId: number }) {
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [frequency, setFrequency] = useState<string>(initial.email_frequency);

  const ref = useRef<HTMLFormElement>(null);
  const [revision, setRevision] = useState(0);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [previewError, setPreviewError] = useState(false);

  useEffect(() => {
    if (busy || frequency === 'off' || !initial.alert_preview) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      if (!ref.current) return;
      try {
        const { data } = await apiClient.post<Preview>('/press/preferences/preview/',
          fields(new FormData(ref.current), initial), { signal: controller.signal });
        if (!controller.signal.aborted) {
          setPreview(data);
          setPreviewError(false);
        }
      } catch {
        if (!controller.signal.aborted) setPreviewError(true);
      }
    }, 350);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [busy, initial, frequency, revision]);

  function clearFeedback() {
    setPreview(null);
    setPreviewError(false);
    setRevision(current => current + 1);
    setError('');
    setMessage('');
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const values = fields(form, initial);
    const { regions, topics } = values;
    setMessage('');
    if (regions.length > 30 || topics.length > 30 || [...regions, ...topics].some(item => item.length > 100)) {
      setError('Wpisz maksymalnie 30 regionów i 30 tematów. Każda nazwa może mieć do 100 znaków.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      const { data } = await apiClient.put<Preferences>('/press/preferences/', {
        ...values,
        include_existing: Boolean(preview?.reset && form.has('include_existing')),
      });
      client.setQueryData(['press', userId, 'preferences'], { ...initial, ...data });
      void client.invalidateQueries({ queryKey: ['press', userId, 'materials'] });
      setPreview(null);
      setMessage('Ustawienia zapisane.');
    } catch (failure) {
      setError(pressError(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form ref={ref} className={`press-form ${styles.preferences}`} onSubmit={save} onChange={event => {
      if (event.target instanceof HTMLInputElement && event.target.name === 'include_existing') {
        setMessage('');
        return;
      }
      clearFeedback();
    }}>
      <h2>Powiadomienia i zainteresowania</h2>
      <fieldset disabled={busy}>
        <legend><span><Bell size={18} aria-hidden /> Powiadomienia e-mail</span></legend>
        <div className={styles.settings}>
          <label>
            Częstotliwość
            <select name="email_frequency" value={frequency} onChange={event => setFrequency(event.target.value)}>
              <option value="off">Wyłączone</option>
              <option value="immediate">Na bieżąco</option>
              <option value="daily">Raz dziennie</option>
              <option value="weekly">Raz w tygodniu</option>
            </select>
          </label>
          <p className={styles.hint} aria-live="polite">
            {frequency === 'off'
              ? 'Możesz korzystać z filtra „Moje zainteresowania” w bibliotece bez włączania wiadomości e-mail.'
              : frequency === 'immediate'
                ? 'Otrzymasz wiadomość o nowych, pasujących materiałach najwyżej raz na 5 minut.'
                : 'Otrzymasz podsumowanie, gdy pojawią się materiały zgodne z Twoimi ustawieniami.'}
          </p>
        </div>
      </fieldset>
      <fieldset disabled={busy}>
        <legend><span><SlidersHorizontal size={18} aria-hidden /> Moje zainteresowania</span></legend>
        <p className={styles.hint}>
          Te ustawienia dotyczą e-maili oraz filtra „Moje zainteresowania” w bibliotece.
          Wpisz nazwy po przecinku lub wybierz podpowiedzi. Puste pole oznacza wszystkie opcje.
        </p>
        <div className={styles.settings}>
          <PressLabels name="regions" label="Regiony" initial={initial.regions.join(', ')} choices={initial.available_regions} onEdit={clearFeedback} />
          <PressLabels name="topics" label="Tematy" initial={initial.topics.join(', ')} choices={initial.available_topics} onEdit={clearFeedback} />
        </div>
        <h3>Formaty materiałów</h3>
        <div className={`press-checks ${styles.formats}`}>
          {Object.entries(pressKinds).filter(([key]) => pressExtendedFeaturesEnabled || key !== 'program').map(([key, label]) => (
            <label key={key} className="press-checkbox">
              <input type="checkbox" name="formats" value={key} defaultChecked={initial.formats.includes(key)} />
              {label}
            </label>
          ))}
        </div>
        <label className={`press-checkbox ${styles.urgent}`}>
          <input name="urgent_only" type="checkbox" defaultChecked={initial.urgent_only} />
          Tylko pilne materiały w e-mailach i filtrze „Moje zainteresowania”
        </label>
        {initial.alert_preview && frequency !== 'off' && (
          <div className={styles.preview} aria-live="polite">
            {previewError ? (
              <p>Nie udało się odświeżyć podglądu. Przy zmianie zainteresowań otrzymasz tylko nowe materiały.</p>
            ) : !preview ? <p>Sprawdzam pasujące materiały…</p> : (
              <>
                <strong>{preview.reset ? 'Dostępne teraz' : 'W kolejce do wysłania'} · {preview.count}</strong>
                {preview.sample.length > 0 && (
                  <ul>{preview.sample.map((title, index) => <li key={index}>{title}</li>)}</ul>
                )}
                {preview.reset && <p className={styles.hint}>
                  Domyślnie otrzymasz tylko materiały udostępnione od chwili zapisu, również po zakończeniu blokady.
                </p>}
                {preview.reset && preview.count > 0 && (
                  <label className="press-checkbox">
                    <input type="checkbox" name="include_existing" />
                    Uwzględnij także wcześniej dostępne materiały ({preview.count}) w wybranym harmonogramie
                  </label>
                )}
                {preview.count > 0 && <p className={styles.hint}>
                  Lista pomija materiały już wysłane lub wcześniej pominięte. Pilne mają pierwszeństwo.
                </p>}
              </>
            )}
          </div>
        )}
      </fieldset>
      <div className="press-actions">
        <button className="press-primary" type="submit" disabled={busy}><Save size={17} aria-hidden /> Zapisz ustawienia</button>
        <Feedback error={error} message={message} />
      </div>
    </form>
  );
}

export function PartnerPreferences({ userId }: { userId: number }) {
  const query = useQuery({
    queryKey: ['press', userId, 'preferences'],
    queryFn: async () => (await apiClient.get<Preferences>('/press/preferences/')).data,
    retry: false,
    refetchOnWindowFocus: false,
    gcTime: 0,
  });
  if (query.isPending) return <p role="status">Ładowanie ustawień…</p>;
  if (query.isError) return (
    <div>
      <Feedback error={pressError(query.error)} />
      <button onClick={() => void query.refetch()}>Spróbuj ponownie</button>
    </div>
  );
  return <SettingsForm userId={userId} initial={query.data} />;
}
