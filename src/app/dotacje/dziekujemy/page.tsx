'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import { isAxiosError } from 'axios';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { LightPage, account, light } from '@/components/account/LightPage';
import { ArrowLeft, Heart, Loader2, AlertCircle, Clock, RefreshCw } from 'lucide-react';
import { getErrorMessage } from '@/lib/api/client';
import { paymentsApi, type DonationConfirmation } from '@/lib/api/payments';

const formatAmount = (amount: string) =>
  new Intl.NumberFormat('pl-PL', { style: 'currency', currency: 'PLN' }).format(Number(amount));

type State =
  | { kind: 'loading' | 'unavailable' }
  | { kind: 'invalid'; message: string }
  | { kind: DonationConfirmation['status']; amount: string };

const headings = {
  loading: 'Potwierdzamy płatność…',
  invalid: 'Nie udało się potwierdzić darowizny',
  unavailable: 'Nie udało się sprawdzić statusu wpłaty',
  pending: 'Płatność jeszcze się przetwarza',
  failed: 'Wpłata nie powiodła się',
  paid: 'Dziękujemy za wsparcie!',
};

function DonationThanksContent() {
  const params = useSearchParams();
  const ids = params.getAll('donation_id');
  const sessions = params.getAll('session_id');
  const donationId = ids.length === 1 ? ids[0] : '';
  const sessionId = sessions.length === 1 ? sessions[0] : '';
  // Zmiana linku wymaga świeżego stanu, nawet gdy wcześniejsze zapytanie jeszcze trwa.
  return <DonationResult key={JSON.stringify([donationId, sessionId])} donationId={donationId} sessionId={sessionId} />;
}

function DonationResult({ donationId, sessionId }: { donationId: string; sessionId: string }) {
  const [state, setState] = useState<State>({ kind: 'loading' });

  const confirm = useCallback(async () => {
    if (!/^[1-9]\d{0,17}$/.test(donationId) || !sessionId.startsWith('cs_') || sessionId.length > 255) {
      setState({ kind: 'invalid', message: 'Brakuje danych potwierdzenia. Otwórz pełny link, na który przekierował Cię Stripe.' });
      return;
    }
    setState({ kind: 'loading' });
    try {
      const donation = await paymentsApi.confirmDonation(donationId, sessionId);
      if (!Number.isSafeInteger(donation?.donation_id) || String(donation.donation_id) !== donationId ||
          !['paid', 'failed', 'pending'].includes(donation.status) ||
          typeof donation.amount !== 'string' || !/^\d+\.\d{2}$/.test(donation.amount) ||
          !Number.isFinite(Number(donation.amount)) || Number(donation.amount) <= 0) {
        setState({ kind: 'unavailable' });
        return;
      }
      setState({ kind: donation.status, amount: formatAmount(donation.amount) });
    } catch (error) {
      if (isAxiosError(error) && (error.response?.status === 400 || error.response?.status === 404)) {
        setState({ kind: 'invalid', message: getErrorMessage(error, 'Sprawdź, czy link do potwierdzenia jest poprawny.') });
      } else {
        setState({ kind: 'unavailable' });
      }
    }
  }, [donationId, sessionId]);

  useEffect(() => {
    void confirm();
  }, [confirm]);

  const waiting = state.kind === 'loading' || state.kind === 'pending';
  const retry = state.kind === 'pending' || state.kind === 'unavailable';

  return (
    <LightPage title={headings[state.kind]} art={waiting ? 'waiting' : state.kind === 'paid' ? 'donation' : 'error'} width="compact">
      <div className={`${light.panel} ${light.stack}`}>
        {state.kind === 'loading' && (
          <p className={light.info} role="status">
            <Loader2 className="animate-spin" size={20} aria-hidden="true" />
            Sprawdzamy status wpłaty w Stripe.
          </p>
        )}
        {state.kind === 'paid' && (
          <div className={light.stack} role="status">
            <p className={light.success}>
              <Heart size={20} className="mt-0.5" aria-hidden="true" />
              <span>Otrzymaliśmy Twoją darowiznę w wysokości <strong>{state.amount}</strong>.</span>
            </p>
            <p className={light.muted}>Pomagasz utrzymać bezpłatny dostęp do portalu dla parafii i organizatorów.</p>
          </div>
        )}
        {state.kind === 'pending' && (
          <p className={light.info} role="status">
            <Clock size={20} className="mt-0.5" aria-hidden="true" />
            Operator nie potwierdził jeszcze wpłaty {state.amount}. Poczekaj chwilę i sprawdź jej status. Nie ponawiaj płatności.
          </p>
        )}
        {state.kind === 'failed' && (
          <div className={light.error} role="alert">
            <AlertCircle size={20} className="mt-0.5" aria-hidden="true" />
            <p>Płatność w wysokości {state.amount} została odrzucona lub wygasła. Jeśli chcesz, możesz rozpocząć nową wpłatę.</p>
          </div>
        )}
        {(state.kind === 'invalid' || state.kind === 'unavailable') && (
          <div className={light.error} role="alert">
            <AlertCircle size={20} className="mt-0.5" aria-hidden="true" />
            <p>{state.kind === 'invalid' ? state.message : 'Nie wiemy jeszcze, czy wpłata dotarła. Nie ponawiaj płatności. Za chwilę sprawdź ponownie jej status.'}</p>
          </div>
        )}
        <div className={light.actions}>
          {state.kind === 'failed' && (
            <Link href="/dotacje" className={account.primary}>Wróć do formularza darowizny</Link>
          )}
          {retry && (
            <button type="button" onClick={() => void confirm()} className={account.primary}>
              <RefreshCw size={17} aria-hidden="true" />
              Sprawdź ponownie
            </button>
          )}
          <Link href="/" className={state.kind === 'paid' ? account.primary : account.secondary}>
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
