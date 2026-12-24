'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { LightPage, account, light } from '@/components/account/LightPage';
import { ArrowLeft, Heart, Loader2, AlertCircle, Clock, RefreshCw } from 'lucide-react';
import { getErrorMessage } from '@/lib/api/client';
import { paymentsApi, type DonationConfirmation } from '@/lib/api/payments';

const formatAmount = (amount: string) =>
  new Intl.NumberFormat('pl-PL', { style: 'currency', currency: 'PLN' }).format(Number(amount));

type State =
  | { kind: 'loading' }
  | { kind: 'done'; donation: DonationConfirmation }
  | { kind: 'error'; message: string };

function DonationThanksContent() {
  const searchParams = useSearchParams();
  const donationId = searchParams.get('donation_id');
  const sessionId = searchParams.get('session_id');
  const [state, setState] = useState<State>({ kind: 'loading' });

  const confirm = useCallback(async () => {
    if (!donationId || !sessionId) {
      setState({ kind: 'error', message: 'Brakuje danych potwierdzenia. Otwórz pełny link, na który przekierował Cię Stripe.' });
      return;
    }
    setState({ kind: 'loading' });
    try {
      setState({ kind: 'done', donation: await paymentsApi.confirmDonation(donationId, sessionId) });
    } catch (error) {
      setState({ kind: 'error', message: getErrorMessage(error, 'Nie udało się potwierdzić darowizny.') });
    }
  }, [donationId, sessionId]);

  useEffect(() => {
    void confirm();
  }, [confirm]);

  const paid = state.kind === 'done' && state.donation.status === 'paid';
  const heading = state.kind === 'error'
    ? 'Nie udało się potwierdzić darowizny'
    : state.kind === 'loading'
      ? 'Potwierdzamy płatność…'
      : paid ? 'Dziękujemy za wsparcie!' : 'Płatność jeszcze się przetwarza';

  return (
    <LightPage title={heading} art={state.kind === 'error' ? 'error' : paid ? 'donation' : 'waiting'} width="compact">
      <div className={`${light.panel} ${light.stack}`}>
        {state.kind === 'loading' && (
          <p className={light.info} role="status">
            <Loader2 className="animate-spin" size={20} aria-hidden="true" />
            Sprawdzamy status wpłaty w Stripe.
          </p>
        )}
        {state.kind === 'done' && (paid ? (
          <div className={light.stack} role="status">
            <p className={light.success}>
              <Heart size={20} className="mt-0.5" aria-hidden="true" />
              <span>Otrzymaliśmy Twoją darowiznę w wysokości <strong>{formatAmount(state.donation.amount)}</strong>.</span>
            </p>
            <p className={light.muted}>Pomagasz utrzymać bezpłatny dostęp do portalu dla parafii i organizatorów.</p>
          </div>
        ) : (
          <p className={light.info} role="status">
            <Clock size={20} className="mt-0.5" aria-hidden="true" />
            Operator nie potwierdził jeszcze wpłaty {formatAmount(state.donation.amount)}. Zwykle trwa to chwilę.
          </p>
        ))}
        {state.kind === 'error' && (
          <div className={light.error} role="alert">
            <AlertCircle size={20} className="mt-0.5" aria-hidden="true" />
            <p>{state.message}</p>
          </div>
        )}
        <div className={light.actions}>
          {donationId && sessionId && state.kind !== 'loading' && !paid && (
            <button type="button" onClick={() => void confirm()} className={account.primary}>
              <RefreshCw size={17} aria-hidden="true" />
              {state.kind === 'error' ? 'Spróbuj ponownie' : 'Sprawdź ponownie'}
            </button>
          )}
          <Link href="/" className={paid ? account.primary : account.secondary}>
            <ArrowLeft size={17} aria-hidden="true" />Wróć na stronę główną
          </Link>
        </div>
      </div>
    </LightPage>
  );
}

export default function DonationThanksPage() {
  return (
    <Suspense fallback={<div className={light.loading} role="status"><Loader2 className="animate-spin" />Ładowanie…</div>}>
      <DonationThanksContent />
    </Suspense>
  );
}
