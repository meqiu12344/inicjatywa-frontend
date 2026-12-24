'use client';

import { FormEvent, useId, useRef, useState } from 'react';
import { isAxiosError } from 'axios';
import { CorrectionHistory } from './AccessCorrections';
import styles from './AccessCorrections.module.css';
import { BadgeCheck, Clock3, FilePenLine, Send, ShieldAlert, ShieldCheck } from 'lucide-react';
import { apiClient } from '@/lib/api/client';
import { pressError, pressMediums, pressStatuses, pressAccessFields, PressAccess, PressAccessField, PressDecision } from '@/lib/api/press';
import { Feedback } from './PressFeedback';

const inputValues = (form: HTMLFormElement) => Object.fromEntries(new FormData(form).entries());

export function Application({ access, onDone }: { access: PressAccess | null; onDone: () => void }) {
  const form = useRef<HTMLFormElement>(null);
  const correcting = access?.status === 'needs_info';
  const fields = correcting ? access.corrections?.[0]?.fields ?? [] : [];
  const mark = (key: PressAccessField) => fields.includes(key)
    ? <span className={styles.mark}>Wskazane przez redakcję</span> : null;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const errorId = useId();
  function focusField(name: string) {
    const control = form.current?.elements.namedItem(name);
    if (control instanceof HTMLElement) {
      control.focus({ preventScroll: true });
      control.scrollIntoView({ block: 'center' });
    }
  }
  function validation(name: string) {
    if (!fieldErrors[name]) return {};
    return {
      'aria-invalid': true,
      'aria-describedby': `${errorId}-${name}`,
      onChange: () => setFieldErrors(previous => ({ ...previous, [name]: '' })),
    };
  }
  function hint(name: string) {
    return fieldErrors[name] && (
      <small role="alert" id={`${errorId}-${name}`} className="text-sm font-medium text-red-800">
        {fieldErrors[name]}
      </small>
    );
  }
  function showFailure(failure: unknown) {
    const labels: Record<string, string> = { ...pressAccessFields, response: 'Odpowiedź dla redakcji' };
    const data = isAxiosError(failure) && failure.response?.status === 400 ? failure.response.data : null;
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      setError(pressError(failure));
      return;
    }
    const errors: Record<string, string> = {};
    for (const control of Array.from(form.current?.elements ?? [])) {
      const key = control.getAttribute('name');
      if (!key || !Object.prototype.hasOwnProperty.call(data, key)) continue;
      const message = data[key];
      const text = (Array.isArray(message) ? message : [message]).filter(line => typeof line === 'string').join(' ');
      const limit = text.match(/^Ensure this field has no more than (\d+) characters/i);
      if (limit) {
        errors[key] = 'Maksymalna liczba znaków to ' + limit[1] + '.';
        continue;
      }
      errors[key] = /^(This field (is required|may not be (blank|null))|To pole (jest wymagane|nie może być puste))/i.test(text)
        ? 'Uzupełnij to pole.'
        : !text || /^(Enter a valid URL|Wprowadź (poprawny|prawidłowy) adres URL)/i.test(text)
          ? ['website', 'portfolio'].includes(key) ? 'Podaj poprawny adres strony, np. https://przyklad.pl.' : 'Sprawdź wartość tego pola.'
          : text;
    }
    const keys = Object.keys(errors);
    const general = data.detail ?? data.non_field_errors;
    const message = Array.isArray(general) ? general.join(' ') : general;
    const first = labels[keys[0]];
    setError(typeof message === 'string' ? message : first
      ? 'Sprawdź pole „' + first + '”' + (keys.length > 1 ? ' i pozostałe wskazane odpowiedzi.' : '.')
      : 'Sprawdź dane we wniosku i spróbuj ponownie.');
    setFieldErrors(errors);
    if (keys.length) focusField(keys[0]);
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = { ...inputValues(event.currentTarget), revision: access?.revision };
    setBusy(true);
    setFieldErrors({});
    setError('');
    setMessage('');
    try {
      const { data } = await apiClient.post<PressDecision>('/press/access/', values);
      setMessage(
        data.notification_sent
          ? (correcting ? 'Wniosek przekazany ponownie do oceny.' : 'Wniosek wysłany.')
          : 'Wniosek zapisany. Wiadomość czeka na ponowną wysyłkę.',
      );
      onDone();
    } catch (failure) {
      showFailure(failure);
      if (isAxiosError(failure) && failure.response?.status === 409) onDone();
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
            {access.decision_note && <p className={styles.note}>{access.decision_note}</p>}
            {correcting && fields.length > 0 && (
              <>
                <p>Przejdź do wskazanego pola</p>
                <div className={styles.links}>
                  {fields.map(key => (
                    <button type="button" key={key} onClick={() => focusField(key)}>{pressAccessFields[key]}</button>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      )}
      <Feedback error={error} message={message} />
      <CorrectionHistory corrections={access?.corrections?.filter(item => item.responded_at)} />
      {(!access || access.status === 'rejected' || correcting) && (
        <form key={access?.revision} ref={form} onSubmit={submit} className={`press-form ${styles.form}`}>
          <div className="press-access-heading">
            <BadgeCheck size={22} aria-hidden />
            <div>
              <h2>{correcting ? 'Uzupełnij wniosek' : 'Wniosek o dostęp dla mediów'}</h2>
              <p className="press-form-hint">{correcting
                ? 'Popraw dane lub odpowiedz na prośbę redakcji. Po wysłaniu ten sam wniosek wróci do oceny.'
                : 'Podaj dane swojej redakcji. Po weryfikacji uzyskasz dostęp do materiałów prasowych.'}</p>
            </div>
          </div>
          <div className="press-fields">
            <label data-requested={fields.includes('full_name') || undefined}>
              {mark('full_name')}
              <span>Imię i nazwisko <em aria-hidden>*</em></span>
              <input name="full_name" {...validation('full_name')} required maxLength={200} defaultValue={access?.full_name} autoComplete="name" />
              {hint('full_name')}
            </label>
            <label data-requested={fields.includes('newsroom') || undefined}>
              {mark('newsroom')}
              <span>Redakcja / medium <em aria-hidden>*</em></span>
              <input
                name="newsroom" {...validation('newsroom')}
                required
                maxLength={200}
                defaultValue={access?.newsroom}
                autoComplete="organization"
              />
              {hint('newsroom')}
            </label>
            <label data-requested={fields.includes('medium') || undefined}>
              {mark('medium')}
              Rodzaj medium (opcjonalnie)
              <select name="medium" {...validation('medium')} defaultValue={access?.medium ?? ''}>
                {Object.entries(pressMediums).map(([key, label]) => (
                  <option key={key} value={key}>{label}</option>
                ))}
              </select>
              {hint('medium')}
            </label>
            <label data-requested={fields.includes('website') || undefined}>
              {mark('website')}
              Strona redakcji (opcjonalnie)
              <input name="website" {...validation('website')} type="text" inputMode="url" placeholder="https://" defaultValue={access?.website} />
              {hint('website')}
            </label>
          </div>
          <section className="press-form-group">
            <h3><FilePenLine size={18} aria-hidden />Twoja praca w mediach</h3>
            <label data-requested={fields.includes('portfolio') || undefined}>
              {mark('portfolio')}
              <span>Link do publikacji / profil autora <em aria-hidden>*</em></span>
              <input name="portfolio" {...validation('portfolio')} type="text" inputMode="url" required placeholder="https://" defaultValue={access?.portfolio} />
              {hint('portfolio')}
            </label>
            <label data-requested={fields.includes('motivation') || undefined}>
              {mark('motivation')}
              <span>Cel korzystania z materiałów <em aria-hidden>*</em></span>
              <textarea name="motivation" {...validation('motivation')} required maxLength={3000} rows={4} placeholder="Opisz krótko, gdzie i jak wykorzystasz materiały." defaultValue={access?.motivation} />
              {hint('motivation')}
            </label>
          </section>
          {correcting && (
            <label>
              Odpowiedź dla redakcji (opcjonalnie)
              <textarea name="response" {...validation('response')} rows={3} maxLength={3000} placeholder="Możesz doprecyzować informacje z wniosku." />
              {hint('response')}
            </label>
          )}
          <p className="press-form-hint">Pola z gwiazdką są wymagane.</p>
          <button className="press-primary" disabled={busy}>
            <Send size={17} aria-hidden />
            {busy ? 'Wysyłanie…' : correcting ? 'Prześlij ponownie do oceny' : 'Wyślij wniosek'}
          </button>
        </form>
      )}
    </section>
  );
}
