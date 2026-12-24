'use client';

import { useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Loader2, MailX } from 'lucide-react';
import { LightPage, light, account } from '@/components/account/LightPage';
import { post, getErrorMessage } from '@/lib/api/client';

/**
 * Wypisanie wymaga kliknięcia. Wcześniej następowało już przy otwarciu linku — a skanery linków
 * w poczcie (np. Outlook Safe Links, filtry antyspamowe) otwierają je za użytkownika.
 */
export default function UnsubscribeNewsletterPage() {
  const params = useParams();
  const token = params.token as string;

  const [status, setStatus] = useState<'confirm' | 'loading' | 'success' | 'error'>('confirm');
  const [message, setMessage] = useState('');
  const [email, setEmail] = useState('');

  const unsubscribe = async () => {
    setStatus('loading');
    try {
      const response = await post<{ message: string; email?: string }>(`/newsletter/unsubscribe/${token}/`, {});
      setStatus('success');
      setMessage(response.message);
      if (response.email) {
        setEmail(response.email);
      }
    } catch (error) {
      setStatus('error');
      setMessage(getErrorMessage(error, 'Nie udało się wypisać z newslettera. Spróbuj otworzyć link ponownie.'));
    }
  };

  if (status === 'confirm' || status === 'loading') {
    return (
      <LightPage
        title="Wypisać Cię z newslettera?"
        description="Przestaniemy wysyłać Ci cotygodniowy przegląd wydarzeń. Możesz też wybrać, które wydarzenia Cię interesują."
        art={status === 'loading' ? 'waiting' : 'newsletter'}
        width="compact"
      >
        <div className={light.actions}>
          <button
            type="button"
            onClick={unsubscribe}
            disabled={status === 'loading'}
            aria-busy={status === 'loading'}
            className={account.danger}
          >
            {status === 'loading'
              ? <Loader2 aria-hidden="true" size={18} className="motion-safe:animate-spin" />
              : <MailX aria-hidden="true" size={18} />}
            Tak, wypisz mnie
          </button>
          <Link href={`/newsletter/zarzadzaj/${token}`} className={account.secondary}>
            Zmień preferencje zamiast wypisywać się
          </Link>
        </div>
      </LightPage>
    );
  }

  if (status === 'error') {
    return (
      <LightPage
        title="Wypisanie nie powiodło się"
        description={<span role="alert">{message}</span>}
        art="error"
        width="compact"
      >
        <div className={light.actions}>
          <Link href="/newsletter" className={account.primary}>
            <ArrowLeft aria-hidden="true" size={18} />
            Wróć do newslettera
          </Link>
        </div>
      </LightPage>
    );
  }

  return (
    <LightPage
      title="Wypisano Cię z newslettera"
      description={<span role="status">{message}</span>}
      art="success"
      width="compact"
    >
      <div className={light.stack}>
        {email && (
          <p className={light.success}>
            <MailX aria-hidden="true" size={20} />
            <span className="min-w-0 font-medium">{email}</span>
          </p>
        )}
        <div className={light.actions}>
          <Link href="/newsletter" className={account.primary}>Zapisz się ponownie</Link>
          <Link href="/" className={account.secondary}>Wróć do strony głównej</Link>
        </div>
      </div>
    </LightPage>
  );
}
