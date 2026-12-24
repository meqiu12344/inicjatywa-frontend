'use client';

import { useQuery } from '@tanstack/react-query';
import { useEffect, useState, use } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { FileText } from 'lucide-react';
import { apiClient } from '@/lib/api/client';
import { useAuthStore, useHydration } from '@/stores/authStore';
import toast from 'react-hot-toast';
import { canRefundOrder, DISPUTE_HOLD_MESSAGE, hasDisputeHold, isAwaitingPayment, isRefundPending, latePaymentState, refundState, warsawTime, type ExistingPayment, type RefundEligibility } from '@/lib/ticketSales';
import { LatePaymentNotice } from '../../LatePaymentNotice';
import { RefundNotice, RefundUnavailable } from '../../RefundNotice';
import { PurchaseTerms } from '../../PurchaseTerms';
import { ticketStartLabel, type TicketStart } from '@/lib/ticketTime';
import { TicketDocumentNotice } from '@/app/bilety/TicketDocument';
import type { TicketPurchaseTerms } from '@/lib/ticketSales';
import { PendingOrderActions } from '../../PendingOrderActions';
import { useTicketDeadlines } from '../../useTicketDeadlines';
import { closeAttempt } from '../../zakup/selection';
import { formatPln } from '@/lib/utils/polish';

interface OrderDetail extends ExistingPayment, RefundEligibility {
  purchase_terms?: TicketPurchaseTerms | null;
  total: string;
  created_at: string;
  event: TicketStart & { id: number; title: string; slug: string };
  tickets: Array<{ status: string; ticket_code: string; ticket_type: { name: string; price: number; required_document?: string } }>;
}

interface Props {
  params: Promise<{ orderNumber: string }>;
}

export default function OrderDetailsPage({ params }: Props) {
  const resolvedParams = use(params);
  const router = useRouter();
  const [redirected, setRedirected] = useState(false);
  const { isAuthenticated, user } = useAuthStore();
  const hydrated = useHydration();

  // Redirect if not authenticated - but wait until hydration is done
  useEffect(() => {
    if (hydrated && !isAuthenticated && !redirected) {
      setRedirected(true);
      toast.error('Musisz być zalogowany aby przeglądać zamówienia');
      router.push(`/logowanie?redirect=/bilety/zamowienie/${resolvedParams.orderNumber}`);
    }
  }, [hydrated, isAuthenticated, router, resolvedParams.orderNumber, redirected]);

  const { data, isLoading, isError, refetch, isFetchedAfterMount, isFetching } = useQuery({
    queryKey: ['order-detail', resolvedParams.orderNumber, user?.id],
    queryFn: async () => {
      const response = await apiClient.get(`/tickets/order/${resolvedParams.orderNumber}/`);
      if (response.data?.order_number !== resolvedParams.orderNumber) throw new Error('Nieprawidłowy numer zamówienia.');
      return response.data as OrderDetail;
    },
    enabled: hydrated && isAuthenticated && !!user && /^[A-Za-z0-9_-]+$/.test(resolvedParams.orderNumber),
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: true,
    refetchInterval: query => latePaymentState(query.state.data) === 'open' ? 60000
      : isRefundPending(query.state.data) ? 15000
      : isAwaitingPayment(query.state.data?.status) ? 15000 : false,
  });
  useTicketDeadlines(data?.refund_deadline);
  useEffect(() => {
    if (hydrated && isAuthenticated && user?.id && data && data.order_number === resolvedParams.orderNumber
        && isFetchedAfterMount && !isFetching && !isError) closeAttempt(user.id, data);
  }, [hydrated, isAuthenticated, user?.id, data, resolvedParams.orderNumber, isFetchedAfterMount, isFetching, isError]);

  // Show loading while auth store is hydrating
  if (!hydrated) {
    return (
      <div className="min-h-screen bg-gray-50 py-12 px-4 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-indigo-600 mx-auto mb-4"></div>
          <p className="text-gray-600">Ładowanie...</p>
        </div>
      </div>
    );
  }

  // If not authenticated, show nothing (redirect will happen)
  if (!isAuthenticated) {
    return null;
  }

  return (
    <div className="min-h-screen bg-gray-50 py-12 px-4">
      <div className="max-w-3xl mx-auto">
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-8">
          <div className="flex items-center gap-3 mb-6">
            <FileText className="w-8 h-8 text-indigo-600" />
            <h1 className="text-3xl font-bold text-gray-900">Szczegóły zamówienia</h1>
          </div>

          {isLoading ? (
            <div className="text-gray-600">Ładowanie zamówienia...</div>
          ) : data && latePaymentState(data) ? (
            <div className="space-y-3">
              <LatePaymentNotice order={data} />
              {isError && <p role="alert" className="text-sm text-red-800">Nie udało się odświeżyć statusu.</p>}
              <button type="button" className="text-sm underline" onClick={() => refetch()}>Odśwież status</button>
            </div>
          ) : isError ? (
            <div role="alert">Nie udało się pobrać zamówienia. <button className="underline" onClick={() => refetch()}>Spróbuj ponownie</button></div>
          ) : data ? (
            <div className="space-y-4">
              <div className="text-sm text-gray-600">
                Numer zamówienia: <span className="font-semibold">{data.order_number}</span>
              </div>
              
              {hasDisputeHold(data) ? (
                <p role="status" className="rounded-lg bg-amber-50 p-4 text-amber-950">{DISPUTE_HOLD_MESSAGE}</p>
              ) : refundState(data) ? (
                <RefundNotice value={data} />
              ) : isAwaitingPayment(data.status) ? (
                <div className="space-y-2">
                  <PendingOrderActions order={data} />
                  <button type="button" className="text-sm underline" onClick={() => refetch()}>Odśwież status</button>
                </div>
              ) : data.status === 'paid' ? (
                <div className="bg-green-50 border border-green-200 rounded-lg p-4">
                  <div className="flex items-center gap-2">
                    <svg className="w-5 h-5 text-green-600" fill="currentColor" viewBox="0 0 20 20">
                      <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                    </svg>
                    <span className="text-sm font-medium text-green-800">Płatność potwierdzona</span>
                  </div>
                </div>
              ) : (
                <div className="text-sm text-gray-600">
                  {data.status === 'cancelled' ? 'Zamówienie anulowane'
                    : data.status === 'expired' ? 'Rezerwacja wygasła'
                    : data.status === 'failed' ? 'Płatność odrzucona'
                    : data.status === 'partially_refunded' ? 'Zwrot częściowy' : 'Trwa ustalanie statusu zamówienia.'}
                </div>
              )}
              
              <div className="text-sm text-gray-600">Suma: {formatPln(data.total)}</div>
              {data.delivery_email && data.status === 'paid' && (
                <p className="break-all text-sm text-gray-600">Adres do wysyłki potwierdzenia <strong>{data.delivery_email}</strong></p>
              )}
              <div className="text-sm text-gray-600">Wydarzenie: {data.event.title}</div>
              <p className="text-sm text-gray-600">{ticketStartLabel(data.event)}</p>
              {data.purchase_terms?.accepted_at && (
                <details>
                  <summary className="cursor-pointer py-2 text-sm font-medium text-indigo-700 underline">
                    Sprzedawca i warunki z chwili zamówienia
                  </summary>
                  <PurchaseTerms terms={data.purchase_terms} />
                </details>
              )}
              {canRefundOrder(data) ? (
                <p className="text-sm">Zgłoś zwrot przed {warsawTime(data.refund_deadline)} (czas polski).</p>
              ) : (
                <RefundUnavailable order={data} />
              )}
              <div className="flex flex-wrap gap-3">
                <Link
                  href={`/wydarzenia/${data.event.slug}`}
                  className="text-indigo-600 hover:underline"
                >
                  Zobacz wydarzenie
                </Link>
                {canRefundOrder(data) && (
                  <Link href={`/bilety/zwrot/${data.order_number}`} className="text-indigo-600 hover:underline">
                    Zgłoś zwrot
                  </Link>
                )}
              </div>
              <div>
                <div className="font-semibold text-gray-900 mb-2">Bilety</div>
                <ul className="text-sm text-gray-700 space-y-1">
                  {data.tickets.map((t) => (
                    <li key={t.ticket_code}>
                      {t.ticket_type.name}
                      {['used', 'refunded', 'valid', 'refund_pending', 'dispute_hold'].includes(t.status) && (
                        <Link className="ml-2 inline-flex min-h-11 items-center break-all font-semibold text-sky-800 underline"
                          href={`/bilety/${encodeURIComponent(t.ticket_code)}`} prefetch={false}>
                          {t.status === 'valid' && data.status === 'paid' && !hasDisputeHold(data) && !isRefundPending(data)
                            ? 'Pokaż kod QR · ' : ''}{t.ticket_code}
                        </Link>
                      )}
                      {t.status === 'used' && ' · Wykorzystany'}
                      {t.status === 'refunded' && ' · Zwrócony'}
                      {t.status === 'dispute_hold' ? ' · Wejście wstrzymane' : <TicketDocumentNotice name={t.ticket_type.required_document} />}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ) : (
            <div className="text-gray-600">Nie znaleziono zamówienia.</div>
          )}

          <div className="mt-6">
            <Link href="/moje-bilety" className="text-indigo-600 hover:underline">
              ← Wróć do moich biletów
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
