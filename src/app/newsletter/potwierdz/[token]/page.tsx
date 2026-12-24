'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { BookOpen, Loader2, Mail } from 'lucide-react';
import { LightPage, light, account } from '@/components/account/LightPage';
import { newsletterApi, NewsletterApiError, NEWSLETTER_ARCHIVE_PATH } from '@/lib/api/newsletter';

export default function ConfirmNewsletterPage() {
  const params = useParams();
  const token = typeof params.token === 'string' ? params.token : '';
  
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [message, setMessage] = useState('');
  const [email, setEmail] = useState('');

  useEffect(() => {
    let cancelled = false;
    setStatus('loading');
    setEmail('');
    const confirmSubscription = async () => {
      try {
        const response = await newsletterApi.confirm(token);
        if (cancelled) return;
        setStatus('success');
        setMessage(response.message);
        if (response.email) {
          setEmail(response.email);
        }
      } catch (error: unknown) {
        if (cancelled) return;
        setStatus('error');
        setMessage(error instanceof NewsletterApiError ? error.message : 'Wystąpił błąd podczas potwierdzania subskrypcji. Spróbuj otworzyć link ponownie.');
      }
    };

    if (token) {
      confirmSubscription();
    } else {
      setStatus('error');
      setMessage('Brak linku potwierdzającego subskrypcję.');
    }
    return () => { cancelled = true; };
  }, [token]);

  if (status === 'loading') {
    return (
      <LightPage title="Potwierdzanie subskrypcji" art="waiting" width="compact">
        <p role="status" className={light.info}>
          <Loader2 aria-hidden="true" size={20} className="motion-safe:animate-spin" />
          Sprawdzamy link z wiadomości.
        </p>
      </LightPage>
    );
  }

  if (status === 'error') {
    return (
      <LightPage
        title="Potwierdzenie nie powiodło się"
        description={<span role="alert">{message}</span>}
        art="error"
        width="compact"
      >
        <div className={light.actions}>
          <Link href="/newsletter" className={account.primary}>Zapisz się ponownie</Link>
          <Link href={NEWSLETTER_ARCHIVE_PATH} className={account.secondary}>
            <BookOpen aria-hidden="true" size={18} />
            Czytaj publiczne archiwum newsletterów
          </Link>
        </div>
      </LightPage>
    );
  }

  return (
    <LightPage
      title="Subskrypcja potwierdzona!"
      description={<span role="status">{message}</span>}
      art="success"
      width="compact"
    >
      <div className={light.stack}>
        {email && (
          <p className={light.success}>
            <Mail aria-hidden="true" size={20} />
            <span className="min-w-0 font-medium">{email}</span>
          </p>
        )}
        <div className={light.actions}>
          <Link href={NEWSLETTER_ARCHIVE_PATH} className={account.primary}>
            <BookOpen aria-hidden="true" size={18} />
            Czytaj archiwum newsletterów
          </Link>
          <Link href="/" className={account.secondary}>Wróć do strony głównej</Link>
        </div>
      </div>
    </LightPage>
  );
}
