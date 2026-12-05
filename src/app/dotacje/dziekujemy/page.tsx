'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Heart, Loader2, AlertCircle, Clock } from 'lucide-react';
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
      setState({ kind: 'error', message: 'Brakuje danych potwierdzenia — otwórz link, na który przekierował Cię Stripe.' });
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

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-900 via-gray-800 to-gray-900 flex items-center justify-center px-4 py-16">
      <div className="max-w-lg w-full bg-gray-800/60 border border-gray-700/50 rounded-2xl p-8 text-center">
        {state.kind === 'loading' && (
          <>
            <Loader2 className="w-12 h-12 text-rose-400 mx-auto mb-4 animate-spin" />
            <h1 className="text-2xl font-bold text-white">Potwierdzamy płatność…</h1>
          </>
        )}

        {state.kind === 'done' && state.donation.status === 'paid' && (
          <>
            <div className="inline-flex items-center justify-center w-20 h-20 rounded-full bg-gradient-to-br from-rose-500 to-pink-600 mb-6">
              <Heart className="w-10 h-10 text-white" fill="currentColor" />
            </div>
            <h1 className="text-3xl font-bold text-white mb-3">Dziękujemy za wsparcie!</h1>
            <p className="text-gray-300 mb-2">
              Otrzymaliśmy Twoją darowiznę w wysokości{' '}
              <strong className="text-white">{formatAmount(state.donation.amount)}</strong>.
            </p>
            <p className="text-gray-400 text-sm">Pomagasz utrzymać portal bezpłatnym dla parafii i organizatorów.</p>
          </>
        )}

        {state.kind === 'done' && state.donation.status !== 'paid' && (
          <>
            <Clock className="w-12 h-12 text-amber-400 mx-auto mb-4" />
            <h1 className="text-2xl font-bold text-white mb-3">Płatność jeszcze się przetwarza</h1>
            <p className="text-gray-300 mb-6">
              Operator nie potwierdził jeszcze wpłaty {formatAmount(state.donation.amount)}. Zwykle trwa to chwilę.
            </p>
            <button type="button" onClick={() => void confirm()} className="text-rose-300 hover:underline">
              Sprawdź ponownie
            </button>
          </>
        )}

        {state.kind === 'error' && (
          <>
            <AlertCircle className="w-12 h-12 text-red-400 mx-auto mb-4" />
            <h1 className="text-2xl font-bold text-white mb-3">Nie udało się potwierdzić darowizny</h1>
            <p className="text-gray-300 mb-6">{state.message}</p>
            <button type="button" onClick={() => void confirm()} className="text-rose-300 hover:underline">
              Spróbuj ponownie
            </button>
          </>
        )}

        <div className="mt-8">
          <Link href="/" className="text-gray-400 hover:text-rose-400">← Wróć na stronę główną</Link>
        </div>
      </div>
    </div>
  );
}

export default function DonationThanksPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-gray-900" />}>
      <DonationThanksContent />
    </Suspense>
  );
}
