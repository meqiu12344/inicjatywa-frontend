'use client';

import { FormEvent, useId, useRef, useState } from 'react';
import { isAxiosError } from 'axios';
import { Check, ShieldCheck } from 'lucide-react';
import { apiClient } from '@/lib/api/client';
import { pressAccessFields, pressError, pressStatuses, PressAccess, PressDecision } from '@/lib/api/press';
import { Feedback } from './PressFeedback';

const inputValues = (form: HTMLFormElement) => Object.fromEntries(new FormData(form).entries());

export function Application({ access, onDone }: { access: PressAccess | null; onDone: () => void }) {
  const form = useRef<HTMLFormElement>(null);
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
    const values = inputValues(event.currentTarget);
    setBusy(true);
    setFieldErrors({});
    setMessage('');
    setError('');
    try {
      const { data } = await apiClient.post<PressDecision>('/press/access/', values);
      setMessage(
        data.notification_sent ? 'Wniosek wysłany.' : 'Wniosek zapisany, ale wiadomość e-mail nie została wysłana.',
      );
      onDone();
    } catch (failure) {
      showFailure(failure);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="press-section">
      {access && (
        <div className="press-status">
          <ShieldCheck size={24} />
          <div>
            <h2>{pressStatuses[access.status]}</h2>
            <p>{access.newsroom}</p>
            {access.decision_note && <p>{access.decision_note}</p>}
          </div>
        </div>
      )}
      <Feedback error={error} message={message} />
      {(!access || access.status === 'rejected') && (
        <form ref={form} onSubmit={submit} className="press-form">
          <h2>Wniosek o dostęp dla mediów</h2>
          <div className="press-fields">
            <label>
              Imię i nazwisko
              <input name="full_name" {...validation('full_name')} required maxLength={200} defaultValue={access?.full_name} autoComplete="name" />
              {hint('full_name')}
            </label>
            <label>
              Redakcja / medium
              <input
                name="newsroom" {...validation('newsroom')}
                required
                maxLength={200}
                defaultValue={access?.newsroom}
                autoComplete="organization"
              />
              {hint('newsroom')}
            </label>
            <label>
              Strona redakcji
              <input name="website" {...validation('website')} type="text" inputMode="url" defaultValue={access?.website} />
              {hint('website')}
            </label>
            <label>
              Link do publikacji / profil autora
              <input name="portfolio" {...validation('portfolio')} type="text" inputMode="url" required defaultValue={access?.portfolio} />
              {hint('portfolio')}
            </label>
          </div>
          <label>
            Cel korzystania z materiałów
            <textarea name="motivation" {...validation('motivation')} required maxLength={3000} rows={4} defaultValue={access?.motivation} />
            {hint('motivation')}
          </label>
          <button className="press-primary" disabled={busy}>
            <Check size={18} />
            {busy ? 'Wysyłanie…' : 'Wyślij wniosek'}
          </button>
        </form>
      )}
    </section>
  );
}
