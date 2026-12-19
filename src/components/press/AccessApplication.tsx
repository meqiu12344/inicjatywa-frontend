'use client';

import { FormEvent, useState } from 'react';
import { BadgeCheck, Clock3, FilePenLine, Send, ShieldAlert, ShieldCheck } from 'lucide-react';
import { apiClient } from '@/lib/api/client';
import { pressError, pressMediums, pressStatuses, PressAccess, PressDecision } from '@/lib/api/press';
import { Feedback } from './PressFeedback';

const inputValues = (form: HTMLFormElement) => Object.fromEntries(new FormData(form).entries());

export function Application({ access, onDone }: { access: PressAccess | null; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = inputValues(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      const { data } = await apiClient.post<PressDecision>('/press/access/', values);
      setMessage(
        data.notification_sent ? 'Wniosek wysłany.' : 'Wniosek zapisany, ale wiadomość e-mail nie została wysłana.',
      );
      onDone();
    } catch (failure) {
      setError(pressError(failure));
    } finally {
      setBusy(false);
    }
  }
  const StatusIcon = access?.status === 'pending' ? Clock3 : access?.status === 'approved' ? ShieldCheck : ShieldAlert;
  return (
    <section className="press-section press-access-request">
      {access && (
        <div className="press-status" data-status={access.status}>
          <StatusIcon size={22} aria-hidden />
          <div>
            <h2>{pressStatuses[access.status]}</h2>
            <p>{access.newsroom}{access.medium && ` · ${pressMediums[access.medium]}`}</p>
            {access.status === 'pending' && <p>Wniosek trafił do redakcji IK. Po zatwierdzeniu otworzysz tu bibliotekę materiałów.</p>}
            {access.decision_note && <p>{access.decision_note}</p>}
          </div>
        </div>
      )}
      <Feedback error={error} message={message} />
      {(!access || access.status === 'rejected') && (
        <form onSubmit={submit} className="press-form">
          <div className="press-access-heading">
            <BadgeCheck size={22} aria-hidden />
            <div>
              <h2>Wniosek o dostęp dla mediów</h2>
              <p className="press-form-hint">Podaj dane swojej redakcji. Po weryfikacji uzyskasz dostęp do materiałów prasowych.</p>
            </div>
          </div>
          <div className="press-fields">
            <label>
              <span>Imię i nazwisko <em aria-hidden>*</em></span>
              <input name="full_name" required maxLength={200} defaultValue={access?.full_name} autoComplete="name" />
            </label>
            <label>
              <span>Redakcja / medium <em aria-hidden>*</em></span>
              <input
                name="newsroom"
                required
                maxLength={200}
                defaultValue={access?.newsroom}
                autoComplete="organization"
              />
            </label>
            <label>
              Rodzaj medium (opcjonalnie)
              <select name="medium" defaultValue={access?.medium ?? ''}>
                {Object.entries(pressMediums).map(([key, label]) => (
                  <option key={key} value={key}>{label}</option>
                ))}
              </select>
            </label>
            <label>
              Strona redakcji (opcjonalnie)
              <input name="website" type="text" inputMode="url" placeholder="https://" defaultValue={access?.website} />
            </label>
          </div>
          <section className="press-form-group">
            <h3><FilePenLine size={18} aria-hidden />Twoja praca w mediach</h3>
            <label>
              <span>Link do publikacji / profil autora <em aria-hidden>*</em></span>
              <input name="portfolio" type="text" inputMode="url" required placeholder="https://" defaultValue={access?.portfolio} />
            </label>
            <label>
              <span>Cel korzystania z materiałów <em aria-hidden>*</em></span>
              <textarea name="motivation" required maxLength={3000} rows={4} placeholder="Opisz krótko, gdzie i jak wykorzystasz materiały." defaultValue={access?.motivation} />
            </label>
          </section>
          <p className="press-form-hint">Pola z gwiazdką są wymagane.</p>
          <button className="press-primary" disabled={busy}>
            <Send size={17} aria-hidden />
            {busy ? 'Wysyłanie…' : 'Wyślij wniosek'}
          </button>
        </form>
      )}
    </section>
  );
}
