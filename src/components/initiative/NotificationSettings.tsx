'use client';

import { useEffect, useRef, useState } from 'react';
import { BellRing, Mail, MonitorSmartphone, Trash2 } from 'lucide-react';
import type { useNotificationSettings } from '@/lib/api/initiativeNotifications';
import s from './InitiativeDashboard.module.css';
import styles from './NotificationSettings.module.css';

const date = new Intl.DateTimeFormat('pl-PL', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Warsaw',
});

type Props = ReturnType<typeof useNotificationSettings>;

// Ten sam odczyt co w panelu. Zgoda przeglądarki sama w sobie nie oznacza,
// że ta subskrypcja jest przypisana do aktualnego konta.
export function reminderChannels({ settings, browser, current }: Pick<Props, 'settings' | 'browser' | 'current'>) {
  const prefs = settings.data;
  if (prefs === null) return { text: 'Tylko w portalu', link: false };
  if (settings.isPending) return { text: 'Sprawdzam ustawienia przypomnień…', link: false };
  if (!prefs || settings.isError) return { text: 'Nie udało się sprawdzić ustawień przypomnień.', link: true };

  const support = browser.data?.support;
  const channels = [];
  if (prefs.email_available && prefs.email_enabled) channels.push('E-mail');
  const pushReady = !!prefs.vapid_public_key && !browser.isError && !!support;
  if (pushReady && support === 'granted' && current) channels.push('Push na tym urządzeniu');
  if (pushReady && prefs.devices.some(item => item.id !== current?.id)) channels.push('Push na innych urządzeniach');

  let note = '';
  if (browser.isError) note = 'Nie udało się sprawdzić powiadomień push.';
  else if (!support) note = 'Sprawdzam powiadomienia push…';
  else if (support === 'denied') note = 'Push na tym urządzeniu jest zablokowany.';
  else if (!prefs.vapid_public_key || support === 'unavailable') note = 'Push jest niedostępny na tym urządzeniu.';
  else if (support === 'home-screen') note = 'Aby włączyć push, dodaj stronę do ekranu początkowego.';

  const active = channels.length ? ['W portalu', ...channels] :
    browser.isError || !support ? ['W portalu'] : ['Tylko w portalu'];
  return { text: [...active, note].filter(Boolean).join(' · '), link: true };
}

export function NotificationSettings({ settings, browser, current, requestVerification, setEmail, enablePush, removeDevice }: Props) {
  const panel = useRef<HTMLElement>(null);
  const [busy, setBusy] = useState(false);
  const [verificationSent, setVerificationSent] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState(false);
  const prefs = settings.data;
  const ready = !!prefs;

  useEffect(() => {
    if (ready && window.location.hash === '#przypomnienia') panel.current?.scrollIntoView();
  }, [ready]);

  if (prefs === null || settings.isPending) return null;
  if (!prefs || settings.isError) {
    return <section className={s.card} id="przypomnienia" tabIndex={-1} aria-labelledby="reminder-settings">
      <h2 id="reminder-settings"><BellRing /> Przypomnienia poza portalem</h2>
      <p role="alert">Nie udało się wczytać ustawień powiadomień.</p>
      <button className={styles.retry} type="button" disabled={settings.isFetching}
        onClick={() => void settings.refetch()}>Spróbuj ponownie</button>
    </section>;
  }

  const support = browser.data?.support;
  const active = support === 'granted' ? current : undefined;
  const devices = prefs.devices.filter(device => device.id !== active?.id);
  const blocked = support === 'denied';
  const unavailable = !prefs.vapid_public_key || !support || blocked
    || support === 'unavailable' || support === 'home-screen' || browser.isError;
  let pushText = 'Otrzymasz powiadomienie nawet po zamknięciu strony.';
  if (browser.isError) pushText = 'Nie udało się sprawdzić ustawień przeglądarki.';
  else if (!support) pushText = 'Sprawdzam ustawienia przeglądarki…';
  else if (support === 'home-screen') pushText = 'Otwórz tę stronę w Safari. Wybierz „Udostępnij”, a następnie „Do ekranu początkowego”. Otwórz aplikację z ekranu początkowego i włącz powiadomienia.';
  else if (support === 'unavailable') pushText = 'Ta przeglądarka nie obsługuje powiadomień push.';
  else if (blocked) pushText = 'Powiadomienia są zablokowane w ustawieniach przeglądarki.';
  else if (!prefs.vapid_public_key) pushText = 'Powiadomienia push są chwilowo niedostępne.';
  else if (active) pushText = 'Aktywne od ' + date.format(new Date(active.created_at)) + '. Wylogowanie odłączy to urządzenie.';
  else if (browser.data?.hash) pushText = 'Włączenie zastąpi poprzednią subskrypcję tej przeglądarki.';

  async function save(action: () => Promise<NotificationPermission | void>, message: string, refreshBrowser = false) {
    if (busy) return;
    setBusy(true);
    setFeedback('');
    setError(false);
    try {
      const result = await action();
      if (result === 'default') setFeedback('Aby włączyć powiadomienia push, zezwól na nie w przeglądarce.');
      else if (result !== 'denied') setFeedback(message);
    } catch {
      setError(true);
      setFeedback('Nie udało się zapisać ustawienia. Sprawdź połączenie i spróbuj ponownie.');
      void settings.refetch();
    } finally {
      if (refreshBrowser) await browser.refetch();
      setBusy(false);
    }
  }

  async function verifyEmail() {
    setBusy(true);
    setError(false);
    try {
      await requestVerification();
      setVerificationSent(true);
      setFeedback('Sprawdź pocztę. Po potwierdzeniu adresu wróć tutaj, odśwież stronę i włącz przypomnienia.');
    } catch {
      setError(true);
      setFeedback('Nie udało się wysłać linku. Sprawdź pocztę lub spróbuj ponownie później.');
      void settings.refetch();
    } finally {
      setBusy(false);
    }
  }

  return (
    <section ref={panel} id="przypomnienia" tabIndex={-1} aria-labelledby="reminder-settings" data-initiative-notifications="" className={s.card} aria-busy={busy}>
      <h2 id="reminder-settings"><BellRing /> Przypomnienia poza portalem</h2>
      <p>Wybierz, jak chcesz otrzymywać przypomnienia po zamknięciu strony. Wyślemy je tylko dla
        <a href="#obserwowane"> obserwowanych wydarzeń</a>, przy których ustawisz przypomnienie.
        Jeśli brakuje godziny rozpoczęcia, wysyłka zacznie się o 9.00 czasu polskiego.</p>
      <div className={styles.row}>
        <Mail aria-hidden size={19} />
        <div>
          <strong>Przypomnienia e-mail</strong>
          <p id="email-detail">{prefs.email_available ? 'Na adres e-mail przypisany do Twojego konta.'
            : prefs.email_verification_needed ? 'Najpierw potwierdź swój adres e-mail.'
            : 'Sprawdź adres e-mail w ustawieniach konta.'}</p>
          {prefs.email_verification_needed && !verificationSent && (
            <button type="button" className={styles.retry} disabled={busy} onClick={() => void verifyEmail()}>
              Wyślij link potwierdzający
            </button>
          )}
        </div>
        <button type="button" data-notify-email="" role="switch" aria-label="Przypomnienia e-mail"
          className={styles.toggle} aria-checked={prefs.email_enabled} aria-describedby="email-detail"
          disabled={busy || (!prefs.email_available && !prefs.email_enabled)}
          onClick={() => void save(() => setEmail(!prefs.email_enabled), prefs.email_enabled
            ? 'Wyłączono przypomnienia e-mail.' : 'Włączono przypomnienia e-mail.')} />
      </div>
      <div className={styles.row}>
        <MonitorSmartphone aria-hidden size={19} />
        <div>
          <strong>Powiadomienia push na tym urządzeniu</strong>
          <p id="push-detail">{pushText}</p>
          {browser.isError && <button className={styles.retry} type="button"
            onClick={() => void browser.refetch()}>Sprawdź ponownie</button>}
        </div>
        <button type="button" data-notify-push="" role="switch" aria-label="Powiadomienia push na tym urządzeniu"
          className={styles.toggle} aria-checked={!!active} aria-describedby="push-detail"
          disabled={busy || (!active && unavailable)}
          onClick={() => void (active
            ? save(() => removeDevice(active), 'Wyłączono powiadomienia na tym urządzeniu.', true)
            : save(enablePush, 'Włączono powiadomienia na tym urządzeniu.', true))} />
      </div>
      {devices.length > 0 && <>
        <h3>{active ? 'Inne urządzenia' : 'Urządzenia z powiadomieniami push'}</h3>
        <ul className={styles.devices}>
          {devices.map(device => <li key={device.id} data-notify-device={device.id}>
            <span>Dodano <time dateTime={device.created_at}>{date.format(new Date(device.created_at))}</time></span>
            <button type="button" disabled={busy} aria-label={'Usuń urządzenie dodane ' + date.format(new Date(device.created_at))}
              onClick={() => void save(() => removeDevice(device), 'Usunięto urządzenie z listy powiadomień.')}>
              <Trash2 size={15} aria-hidden /> Usuń urządzenie
            </button>
          </li>)}
        </ul>
      </>}
      <div aria-live="polite" className={error ? styles.error : styles.feedback}>
        {busy ? 'Zapisuję ustawienia…' : feedback}
      </div>
    </section>
  );
}
