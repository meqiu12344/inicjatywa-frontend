'use client';

import { ticketStartLabel, type TicketStart } from '@/lib/ticketTime';
import { useState, useEffect, use } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { RotateCcw } from 'lucide-react';
import { apiClient, getErrorMessage } from '@/lib/api/client';
import { useAuthStore, useHydration } from '@/stores/authStore';
import toast from 'react-hot-toast';
import { canRefundOrder, DISPUTE_HOLD_MESSAGE, hasDisputeHold, isRefundPending, latePaymentState, refundState, warsawTime, type LatePayment, type RefundEligibility } from '@/lib/ticketSales';
import { LatePaymentNotice } from '../../LatePaymentNotice';
import { RefundNotice } from '../../RefundNotice';
import { useTicketDeadlines } from '../../useTicketDeadlines';
import { formatPln, pluralPl, TICKET_FORMS } from '@/lib/utils/polish';

interface Props {
  params: Promise<{ orderNumber: string }>;
}

interface OrderDetail extends RefundEligibility, LatePayment {
  order_number: string;
  status: string;
  total: string;
  tickets: { ticket_code: string; status: string; ticket_type: { name: string } }[];
  event: TicketStart & { title: string; slug: string };
}

export default function RefundRequestPage({ params }: Props) {
  const resolvedParams = use(params);
  const router = useRouter();
  const [redirected, setRedirected] = useState(false);
  const { isAuthenticated, user } = useAuthStore();
  const hydrated = useHydration();
  const client = useQueryClient();
  const [reason, setReason] = useState('customer_request');
  const [confirmed, setConfirmed] = useState(false);
  const [notes, setNotes] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Redirect if not authenticated - but wait until hydration is done
  useEffect(() => {
    if (hydrated && !isAuthenticated && !redirected) {
      setRedirected(true);
      toast.error('Musisz być zalogowany aby zlecić zwrot');
      router.push(`/logowanie?redirect=/bilety/zwrot/${resolvedParams.orderNumber}`);
    }
  }, [hydrated, isAuthenticated, router, resolvedParams.orderNumber, redirected]);

  const { data: order, isLoading, isFetching, isError } = useQuery({
    queryKey: ['order-detail', resolvedParams.orderNumber, user?.id],
    queryFn: async () => {
      const response = await apiClient.get(`/tickets/order/${resolvedParams.orderNumber}/`);
      if (response.data?.order_number !== resolvedParams.orderNumber) throw new Error('Nieprawidłowy numer zamówienia.');
      return response.data as OrderDetail;
    },
    enabled: hydrated && isAuthenticated && !!user && /^[A-Za-z0-9_-]+$/.test(resolvedParams.orderNumber),
    staleTime: 0,
    gcTime: 0,
    refetchInterval: query => isRefundPending(query.state.data) ? 15000 : false,
  });

  useTicketDeadlines(order?.refund_deadline);
  const refund = refundState(order);

  // Show loading while auth is being checked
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!order || !canRefundOrder(order) || !confirmed || isSubmitting || isFetching || isError) return;
    setIsSubmitting(true);
    setMessage(null);
    try {
      await apiClient.post(`/tickets/refund/${resolvedParams.orderNumber}/`, {
        reason,
        notes,
        confirm_full_order: true,
      });
      for (const key of ['my-tickets', 'ticket-detail', 'ticket-catalog', 'payment-result']) {
        client.removeQueries({ queryKey: [key], type: 'inactive' });
        void client.invalidateQueries({ queryKey: [key] });
      }
    } catch (error: any) {
      setMessage(getErrorMessage(error, 'Nie udało się zlecić zwrotu.'));
    } finally {
      // Po 202 stan banku może się jeszcze zmienić. Nie utrwalamy komunikatu
      // o zleceniu i każda nowa próba wymaga ponownego potwierdzenia.
      setConfirmed(false);
      await client.invalidateQueries({ queryKey: ['order-detail', resolvedParams.orderNumber] });
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 py-12 px-4">
      <div className="max-w-3xl mx-auto">
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-8">
          <div className="flex items-center gap-3 mb-6">
            <RotateCcw className="w-8 h-8 text-indigo-600" />
            <h1 className="text-3xl font-bold text-gray-900">Zwrot biletów</h1>
          </div>

          {isLoading ? (
            <p>Ładowanie zamówienia…</p>
          ) : !order || isError ? (
            <p role="alert">Nie udało się pobrać danych zamówienia.</p>
          ) : latePaymentState(order) ? (
            <LatePaymentNotice order={order} />
          ) : hasDisputeHold(order) ? (
            <p role="status" className="rounded-lg bg-amber-50 p-4 text-amber-950">{DISPUTE_HOLD_MESSAGE}</p>
          ) : (
            <>
              <RefundNotice value={order} />
              <h2 className="text-xl">{order.event.title}</h2>
              <p className="text-sm text-gray-600">{ticketStartLabel(order.event)}</p>
              <p className="my-2">Zamówienie {order.order_number}</p>
              <p className="font-semibold">
                {order.tickets.length} {pluralPl(order.tickets.length, TICKET_FORMS)} · {formatPln(order.total)}
              </p>
              <ul className="text-sm space-y-1 my-4 text-slate-700">
                {order.tickets.map(ticket => (
                  <li key={ticket.ticket_code}>{ticket.ticket_type.name} · {ticket.ticket_code}</li>
                ))}
              </ul>
              {canRefundOrder(order) && warsawTime(order.refund_deadline) && (
                <p className="my-3">Termin zgłoszenia zwrotu upływa {warsawTime(order.refund_deadline)} (czas polski).</p>
              )}
              {!canRefundOrder(order) ? (
                !refund || refund === 'failed' ? (
                  <p>Zwrot online jest niedostępny. W razie wątpliwości skontaktuj się z obsługą IK i podaj numer zamówienia.</p>
                ) : null
              ) : (
                <form onSubmit={handleSubmit} className="space-y-5">
                  <label className="block">
                    Powód zwrotu
                    <select className="input" value={reason} onChange={e => setReason(e.target.value)}>
                      <option value="customer_request">Prośba klienta</option>
                      <option value="event_cancelled">Wydarzenie anulowane</option>
                      <option value="event_postponed">Wydarzenie przełożone</option>
                      <option value="duplicate">Duplikat zamówienia</option>
                      <option value="other">Inny powód</option>
                    </select>
                  </label>
                  <label className="block">
                    Dodatkowe informacje (opcjonalnie)
                    <textarea className="input" rows={3} value={notes} onChange={e => setNotes(e.target.value)} />
                  </label>
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-amber-950">
                    <p>Zwrot unieważni wszystkie bilety w tym zamówieniu. Nie można zwrócić pojedynczego biletu.</p>
                    <label className="flex items-center gap-3 mt-4 font-semibold">
                      <input type="checkbox" required checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />
                      Potwierdzam zwrot całego zamówienia
                    </label>
                  </div>
                  <button type="submit" className="btn-primary" disabled={isSubmitting || !confirmed || isFetching}>
                    {isSubmitting ? 'Przetwarzanie…' : 'Zwróć całe zamówienie'}
                  </button>
                </form>
              )}
            </>
          )}

          {message && !hasDisputeHold(order) && (!refund || refund === 'failed') && <p role="alert" className="my-4">{message}</p>}

          <div className="mt-6">
            <Link href="/moje-bilety" className="text-indigo-600 hover:underline">
              ← Wróć do moich biletów
            </Link>
            {order && (
              <span className="ml-4">
                <Link href={`/bilety/zamowienie/${order.order_number}`} className="text-indigo-600 hover:underline">
                  Zobacz zamówienie
                </Link>
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
