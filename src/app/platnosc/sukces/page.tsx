'use client';

import { Suspense, useMemo } from 'react';
import { useSearchParams } from 'next/navigation';
import { AlertCircle, CheckCircle, Home, Calendar, Loader2, LogIn, RefreshCw } from 'lucide-react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { authHref, eventPaymentReceipt, rememberEventPayment } from '@/lib/auth/returnPath';
import { paymentsApi } from '@/lib/api/payments';
import { useAuthStore, useHydration } from '@/stores/authStore';
import PromotionConfirmation from './PromotionConfirmation';

function PaymentSuccessContent() {
  const searchParams = useSearchParams();
  if (searchParams.get('type') === 'promotion') {
    return <PromotionConfirmation
      key={`${searchParams.get('promotion_id')}:${searchParams.get('session_id')}`}
      promotionId={searchParams.get('promotion_id')}
      sessionId={searchParams.get('session_id')}
    />;
  }
  return <EventPaymentSuccessContent />;
}

function EventPaymentSuccessContent() {
  const searchParams = useSearchParams();
  const hydrated = useHydration();
  const userId = useAuthStore(state => state.isAuthenticated ? state.user?.id : null);
  const receipt = useMemo(() => hydrated ? eventPaymentReceipt(searchParams) : null, [hydrated, searchParams]);
  const { data, isFetching, isPending, error, refetch } = useQuery({
    queryKey: ['event-payment-confirmation', userId, receipt?.eventId, receipt?.sessionId],
    queryFn: () => paymentsApi.confirmPayment(receipt!.eventId, receipt!.sessionId),
    enabled: !!receipt && !!userId,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    networkMode: 'always',
    gcTime: 0,
  });

  // Only the server can confirm the payment and what the customer bought.
  const loading = !hydrated || (!!receipt && !!userId && (isPending || isFetching));
  const login = hydrated && !!receipt && !userId;
  const paid = !loading && !!userId && !!receipt && !error && data?.event_id === receipt.eventId
    && data.payment_status === 'paid' && (data.payment_type === 'ai_poster' || data.payment_type === 'donation');
  const Icon = loading ? Loader2 : login ? LogIn : paid ? CheckCircle : AlertCircle;
  const title = loading ? 'Potwierdzanie płatności…'
    : !receipt ? 'Brakuje danych do sprawdzenia płatności'
    : login ? 'Zaloguj się, aby sprawdzić płatność'
    : paid ? 'Płatność przyjęta!'
    : 'Nie udało się potwierdzić płatności';

  return (
    <div className="min-h-screen bg-gradient-to-b from-blue-50 to-white flex items-center justify-center px-4 py-12">
      <section aria-labelledby="payment-title" className="max-w-md w-full bg-white rounded-2xl shadow-xl p-6 sm:p-8 text-center">
        <div className={`w-20 h-20 rounded-full flex items-center justify-center mx-auto mb-6 ${paid ? 'bg-green-100 text-green-700' : 'bg-blue-50 text-blue-700'}`}>
          <Icon className={`w-12 h-12 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
        </div>
        <div role="status" aria-live="polite">
          <h1 id="payment-title" className="text-2xl font-bold text-gray-900 mb-3">{title}</h1>
          {!loading && (
            <p className="text-gray-600 mb-6">
              {!receipt ? 'Otwórz ponownie pełny link powrotu z płatności lub sprawdź status w panelu „Moje wydarzenia”. Nie płać ponownie.'
                : login ? 'Użyj konta, na którym dodano wydarzenie. Po zalogowaniu ponownie sprawdzimy płatność bez składania nowego zamówienia.'
                : !paid ? 'Nie płać ponownie. Sprawdź status za chwilę. Jeśli problem się powtórzy, skontaktuj się z obsługą portalu.'
                : <>
                  {data.payment_type === 'ai_poster' ? 'Dziękujemy za zamówienie plakatu! Przygotujemy go w ciągu jednego dnia roboczego.' : 'Dziękujemy za Twoje wsparcie!'}{' '}
                  {data.status === 'public' ? 'Twoje wydarzenie jest już opublikowane.'
                    : data.status === 'pending' ? 'Twoje wydarzenie czeka na zatwierdzenie.'
                    : 'Status wydarzenia sprawdzisz w panelu „Moje wydarzenia”.'}
                </>}
            </p>
          )}
        </div>
        {!loading && (
          <div className="space-y-3">
            {login && (
              <button type="button" onClick={() => window.location.assign(authHref('/logowanie', rememberEventPayment(receipt)))}
                className="flex items-center justify-center gap-2 w-full px-5 py-3 bg-blue-700 text-white rounded-lg hover:bg-blue-800 font-medium">
                <LogIn className="w-5 h-5" aria-hidden="true" /> Zaloguj się
              </button>
            )}
            {receipt && !login && !paid && (
              <button type="button" onClick={() => void refetch()}
                className="flex items-center justify-center gap-2 w-full px-5 py-3 bg-blue-700 text-white rounded-lg hover:bg-blue-800 font-medium">
                <RefreshCw className="w-5 h-5" aria-hidden="true" /> Sprawdź status ponownie
              </button>
            )}
            {!login && (
              <Link href="/moje-wydarzenia" className={`flex items-center justify-center gap-2 w-full px-5 py-3 rounded-lg font-medium ${paid ? 'bg-blue-700 text-white hover:bg-blue-800' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`}>
                <Calendar className="w-5 h-5" aria-hidden="true" /> Moje wydarzenia
              </Link>
            )}
            <Link href="/" className="flex items-center justify-center gap-2 w-full px-5 py-3 text-gray-700 rounded-lg hover:bg-gray-100 font-medium">
              <Home className="w-5 h-5" aria-hidden="true" /> Strona główna
            </Link>
          </div>
        )}
      </section>
    </div>
  );
}

export default function PaymentSuccessPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-gradient-to-b from-blue-50 to-white" />}>
      <PaymentSuccessContent />
    </Suspense>
  );
}
