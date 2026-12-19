'use client';

import { FormEvent, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, Save, SlidersHorizontal } from 'lucide-react';
import { apiClient } from '@/lib/api/client';
import { pressError, pressExtendedFeaturesEnabled, pressKinds, splitPressValues } from '@/lib/api/press';
import { Feedback } from './PressFeedback';
import styles from './PartnerTools.module.css';

interface Preferences {
  regions: string[];
  topics: string[];
  formats: string[];
  email_frequency: 'off' | 'immediate' | 'daily' | 'weekly';
  urgent_only: boolean;
  available_regions?: string[];
  available_topics?: string[];
}

function Suggestions({ name, label, initial, choices = [], onEdit }: {
  name: 'regions' | 'topics'; label: string; initial: string[]; choices?: string[]; onEdit: () => void;
}) {
  const [text, setText] = useState(initial.join(', '));
  const selected = splitPressValues(text);
  const matches = choices.filter(value => !value.includes(',') && !selected.includes(value));
  return (
    <div>
      <label>
        {label}
        <input
          name={name}
          value={text}
          onChange={event => setText(event.target.value)}
          placeholder={name === 'regions' ? 'Np. Mazowsze, Małopolska' : 'Np. Muzyka, Kultura'}
        />
      </label>
      {matches.length > 0 && (
        <div className={styles.suggestions} role="group" aria-label={`Podpowiedzi · ${label}`}>
          {matches.slice(0, 6).map(value => (
            <button type="button" key={value} onClick={() => {
              setText([...selected, value].join(', '));
              onEdit();
            }}>
              + {value}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function SettingsForm({ initial, userId }: { initial: Preferences; userId: number }) {
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [frequency, setFrequency] = useState<string>(initial.email_frequency);

  function clearFeedback() {
    setError('');
    setMessage('');
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const regions = [...new Set(splitPressValues(form.get('regions')))];
    const topics = [...new Set(splitPressValues(form.get('topics')))];
    const formats = form.getAll('formats').map(String);
    if (!pressExtendedFeaturesEnabled && initial.formats.includes('program')) formats.push('program');
    setMessage('');
    if (regions.length > 30 || topics.length > 30 || [...regions, ...topics].some(item => item.length > 100)) {
      setError('Wpisz maksymalnie 30 regionów i 30 tematów. Każda nazwa może mieć do 100 znaków.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      const { data } = await apiClient.put<Preferences>('/press/preferences/', {
        regions, topics, formats,
        email_frequency: frequency,
        urgent_only: form.has('urgent_only'),
      });
      client.setQueryData(['press', userId, 'preferences'], { ...initial, ...data });
      void client.invalidateQueries({ queryKey: ['press', userId, 'materials'] });
      setMessage('Ustawienia zapisane.');
    } catch (failure) {
      setError(pressError(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className={`press-form ${styles.preferences}`} onSubmit={save} onChange={clearFeedback}>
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
          <Suggestions name="regions" label="Regiony" initial={initial.regions} choices={initial.available_regions} onEdit={clearFeedback} />
          <Suggestions name="topics" label="Tematy" initial={initial.topics} choices={initial.available_topics} onEdit={clearFeedback} />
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
