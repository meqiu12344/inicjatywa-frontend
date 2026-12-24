'use client';

import { useEffect } from 'react';
import { Home, RefreshCw } from 'lucide-react';
import { LightPage, account, light } from '@/components/account/LightPage';

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('Application error:', error);
  }, [error]);

  return (
    <LightPage title="Coś poszło nie tak" art="error" width="compact">
      <div className={`${light.panel} ${light.stack}`}>
        <p role="alert">Nie udało się wyświetlić strony. Spróbuj ponownie lub wróć na stronę główną.</p>
        <div className={light.actions}>
          <button type="button" onClick={reset} className={account.primary}>
            <RefreshCw size={18} aria-hidden="true" />
            Spróbuj ponownie
          </button>
          <a href="/" className={account.secondary}>
            <Home size={18} aria-hidden="true" />
            Strona główna
          </a>
        </div>
      </div>
    </LightPage>
  );
}
