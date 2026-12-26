import { useRef, useState } from 'react';
import { isAxiosError } from 'axios';
import { Loader2, Mail, Send } from 'lucide-react';
import toast from 'react-hot-toast';
import { account, light } from '@/components/account/LightPage';
import { getErrorMessage, post } from '@/lib/api/client';
import { messageResult, type MessageAttempt, type MessageResult } from './registrationActions';

interface Feedback {
  kind: 'partial' | 'failed' | 'uncertain' | 'rejected' | 'invalid';
  text: string;
}

export function ParticipantMessage({ eventId, recipients }: { eventId: string; recipients?: number }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const sending = useRef(false);
  const [pending, setPending] = useState(false);
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [retry, setRetry] = useState<MessageAttempt | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);

  const reset = () => {
    setRetry(null);
    setFeedback(null);
    setSubject('');
    setMessage('');
  };

  const createAnother = () => {
    if (window.confirm('Usunąć ten szkic i rozpocząć nową wiadomość do wszystkich aktywnych uczestników? Część osób mogła już otrzymać poprzednią.')) {
      reset();
    }
  };

  const send = async () => {
    if (sending.current || (!recipients && !retry)) return;
    if (subject.trim().length < 5 || message.trim().length < 20) {
      setFeedback({ kind: 'invalid', text: 'Wpisz temat (minimum 5 znaków) i treść (minimum 20 znaków).' });
      return;
    }

    const request = retry ?? { subject, message, message_id: crypto.randomUUID(), attempt: 1 };
    const uncertain = (text: string) => {
      // Ten sam klucz i numer próby pozwalają odczytać wynik mimo przerwanego połączenia.
      setRetry(request);
      setFeedback({ kind: 'uncertain', text });
    };

    sending.current = true;
    setPending(true);
    try {
      const result = await post<MessageResult>(`/events/${eventId}/registrations/send-message/`, request, {
        timeout: 120_000,
      });
      if (!dialog.current) return;
      const outcome = messageResult(request, result);
      if (!outcome) {
        uncertain('Nie udało się potwierdzić wyniku. Ponów tę samą próbę, aby sprawdzić jej stan.');
      } else if (outcome.retry) {
        setRetry(outcome.retry);
        setFeedback(outcome);
      } else {
        if (outcome.kind === 'sent') toast.success(outcome.text);
        else toast(outcome.text, { duration: 7000 });
        reset();
        dialog.current.close();
      }
    } catch (error) {
      if (!dialog.current) return;
      const response = isAxiosError(error) ? error.response : undefined;
      if (response?.status === 409 && response.data?.code === 'in_progress') {
        uncertain('Wysyłka jeszcze trwa. Za chwilę ponów tę samą próbę, aby sprawdzić wynik.');
      } else if (!response || response.status >= 500 || response.status === 408) {
        uncertain('Brak potwierdzenia z serwera. Część wiadomości mogła zostać przekazana do wysyłki. Ponów tę samą próbę.');
      } else {
        const conflict = response.status === 409;
        if (conflict) setRetry(request);
        setFeedback({
          kind: conflict ? 'rejected' : 'invalid',
          text: getErrorMessage(error, 'Serwer odrzucił żądanie wysyłki.'),
        });
      }
    } finally {
      sending.current = false;
      setPending(false);
    }
  };

  const locked = pending || !!retry;
  const label = !retry ? 'Wyślij wiadomość'
    : feedback?.kind === 'uncertain' ? 'Ponów tę samą próbę'
    : 'Ponów tylko nieudane';

  return (
    <>
      {(!!recipients || retry || pending) && (
        <button type="button" onClick={() => dialog.current?.showModal()} className={`${account.primary} w-full sm:w-auto`}>
          <Mail size={17} aria-hidden /> {retry || pending ? 'Wróć do wysyłki' : 'Wyślij wiadomość'}
        </button>
      )}
      <dialog ref={dialog} aria-labelledby="registration-message-title" aria-describedby="registration-message-recipients"
        className={`${light.panel} fixed inset-0 m-auto max-h-[92dvh] w-[calc(100%-1.5rem)] max-w-lg overflow-y-auto shadow-xl backdrop:bg-slate-950/50`}>
        <h2 id="registration-message-title" className="mb-3 flex items-center gap-2 text-lg font-bold">
          <Mail size={20} className="text-sky-700" aria-hidden />
          Wiadomość do uczestników
        </h2>
        <p className={light.info} id="registration-message-recipients">
          {retry ? 'Temat i treść pozostają takie same. Pominiemy osoby, które anulowały zgłoszenie.'
            : `Aktywne zapisy (${recipients ?? '—'}). Wyślemy do wszystkich aktywnych uczestników niezależnie od filtrów listy.`}
        </p>
        <div className={`${light.form} my-5`}>
          <div>
            <label htmlFor="registration-subject" className={light.label}>Temat wiadomości</label>
            <input id="registration-subject" value={subject} maxLength={200} readOnly={locked} onChange={(e) => setSubject(e.target.value)}
              placeholder="np. Ważna informacja dotycząca wydarzenia" aria-describedby={locked ? undefined : 'registration-subject-info'} className={light.input} />
            {!locked && <p id="registration-subject-info" className="mt-1 text-xs text-slate-600">Minimum 5 znaków</p>}
          </div>
          <div>
            <label htmlFor="registration-body" className={light.label}>Treść wiadomości</label>
            <textarea id="registration-body" value={message} readOnly={locked} onChange={(e) => setMessage(e.target.value)}
              placeholder="Napisz wiadomość do wszystkich uczestników..." aria-describedby={locked ? undefined : 'registration-body-info'} rows={locked ? 3 : 5} className={light.input} />
            {!locked && <p id="registration-body-info" className="mt-1 text-xs text-slate-600">Minimum 20 znaków</p>}
          </div>
        </div>
        {feedback && !pending && (
          <p role="alert" className={`mb-4 ${feedback.kind === 'partial' || feedback.kind === 'uncertain' ? light.info : light.error}`}>
            {feedback.text}
          </p>
        )}
        <div className={`${light.actions} justify-end`}>
          {retry && <button type="button" disabled={pending} onClick={createAnother} className={light.link}>Nowa wiadomość</button>}
          <button type="button" onClick={() => dialog.current?.close()} className={account.secondary}>Zamknij</button>
          {feedback?.kind !== 'rejected' && (
            <button type="button" disabled={recipients == null || (!recipients && !retry) || pending} onClick={send} className={account.primary}>
              {pending ? <><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Wysyłanie…</>
                : <><Send size={16} aria-hidden /> {label}</>}
            </button>
          )}
        </div>
      </dialog>
    </>
  );
}
