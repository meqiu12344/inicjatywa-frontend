'use client';

import Link from 'next/link';
import { ClipboardList, AlertTriangle, DoorOpen, Ticket } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import React, { useEffect, useRef, useState } from 'react';
import { OrderPages, type OrderPagination } from './OrderPages';
import { OrderSettlement, SettlementPanel, type SettlementRow, type SettlementSummary } from '../../../Settlement';
import { Attendance } from '../../../Attendance';
import type { TicketCounts } from '@/types';
import { useRouter } from 'next/navigation';
import { DISPUTE_HOLD_MESSAGE, isRefundPending, warsawTime } from '@/lib/ticketSales';
import { useAuthStore, useHydration } from '@/stores/authStore';
import { apiClient } from '@/lib/api/client';

interface Props {
  params: Promise<{ eventId: string }>;
}

interface TicketOrder {
  order_number: string;
  status: string;
  total: string | number;
  subtotal: string | number;
  service_fee: string | number;
  settlement?: SettlementRow | null;
  created_at: string;
  tickets: Array<{
    id: number;
    status: string;
    ticket_type: {
      name: string;
      price: string | number;
    };
  }>;
}

interface OrdersResponse extends OrderPagination {
  ticket_counts?: TicketCounts;
  event_title?: string;
  settlement?: SettlementSummary;
  orders: TicketOrder[];
}

const formatCurrency = (value: string | number) => {
  const numberValue = typeof value === 'string' ? Number(value) : value;
  if (Number.isNaN(numberValue)) return '-';
  return new Intl.NumberFormat('pl-PL', {
    style: 'currency',
    currency: 'PLN',
    minimumFractionDigits: 2,
  }).format(numberValue);
};

const formatDateTime = (value: string) => {
  const when = warsawTime(value);
  return when ? `${when} (czas polski)` : '—';
};

const ticketLabel: Record<string, string> = {
  dispute_hold: DISPUTE_HOLD_MESSAGE,
  pending: 'Zarezerwowany',
  valid: 'Ważny', used: 'Wykorzystany', cancelled: 'Anulowany',
  refunded: 'Unieważniony', refund_pending: 'Zwrot w toku', expired: 'Wygasły',
};

function paymentStatus(order: TicketOrder) {
  if ((order.settlement?.lost_dispute_cents ?? 0) > 0) return 'dispute_lost';
  if (order.settlement?.disputed) return 'dispute_open';
  if (order.status === 'refunded' && order.settlement && order.settlement.refunded_cents !== order.settlement.gross_cents) return 'refund_review';
  if (order.settlement?.in_progress || isRefundPending(order)) return 'refund_pending';
  const amounts = order.settlement;
  if (amounts && amounts.refunded_cents > 0 && amounts.refunded_cents < amounts.gross_cents) return 'partially_refunded';
  return order.status;
}

const statusLabel: Record<string, string> = {
  dispute_lost: 'Przegrany spór',
  dispute_open: 'Otwarty spór',
  refund_review: 'Zwrot do wyjaśnienia',
  refund_pending: 'Zwrot w toku',
  pending: 'Oczekujące',
  processing: 'Przetwarzane',
  expired: 'Wygasłe',
  cancelled: 'Anulowane',
  paid: 'Opłacone',
  failed: 'Nieudane',
  refunded: 'Zwrócone',
  partially_refunded: 'Częściowy zwrot',
};

const statusClass: Record<string, string> = {
  refund_pending: 'bg-amber-50 text-amber-900',
  dispute_lost: 'bg-red-50 text-red-900',
  dispute_open: 'bg-amber-50 text-amber-900',
  refund_review: 'bg-amber-50 text-amber-900',
  pending: 'bg-amber-100 text-amber-700',
  paid: 'bg-emerald-100 text-emerald-700',
  failed: 'bg-red-100 text-red-700',
  refunded: 'bg-slate-100 text-slate-700',
  partially_refunded: 'bg-blue-100 text-blue-700',
};

export default function OrganizerOrdersPage({ params }: Props) {
  const { eventId } = React.use(params);
  const router = useRouter();
  const { isAuthenticated, user } = useAuthStore();
  const hydrated = useHydration();
  const [page, setPage] = useState(1);
  const heading = useRef<HTMLHeadingElement>(null);
  const moveFocus = useRef(false);
  const goToPage = (next: number) => {
    moveFocus.current = true;
    setPage(next);
  };

  useEffect(() => {
    if (hydrated && !isAuthenticated) {
      router.push('/logowanie?redirect=/moje-wydarzenia');
    }
  }, [hydrated, isAuthenticated, router]);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['organizer-orders', eventId, user?.id, page],
    queryFn: async ({ signal }) => {
      const response = await apiClient.get(`/tickets/organizer/event/${eventId}/orders/`, { params: { page }, signal });
      return response.data as OrdersResponse;
    },
    enabled: hydrated && isAuthenticated && !!user && !!eventId,
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    refetchInterval: query => query.state.data?.orders.some(order => paymentStatus(order) === 'refund_pending') ? 15000 : 60000,
  });

  const orders = data?.orders || [];
  const totalOrders = data?.total || 0;
  useEffect(() => {
    if (moveFocus.current && data && heading.current) {
      heading.current.focus();
      moveFocus.current = false;
    }
  }, [data]);

  if (!hydrated || !isAuthenticated) return null;

  return (
    <div className="min-h-screen bg-gray-50 py-12 px-4">
      <div className="max-w-5xl mx-auto">
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4 sm:p-8 [overflow-wrap:anywhere]">
          <div className="flex items-center gap-3 mb-6">
            <ClipboardList className="w-8 h-8 text-indigo-600" />
            <h1 className="text-2xl sm:text-3xl font-bold text-gray-900">Zamówienia i bilety</h1>
          </div>

          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-6">
            <div className="text-sm text-gray-600">
              <strong>{data?.event_title || `Wydarzenie #${eventId}`}</strong>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <Link href={`/bilety/organizator/zarzadzaj/${eventId}`} className="text-indigo-600 hover:underline">
                Zarządzaj biletami
              </Link>
              {data && !isError && <Link href={`/bilety/organizator/zarzadzaj/${eventId}/bramki`} prefetch={false}
                className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-indigo-700">
                <DoorOpen className="h-4 w-4" aria-hidden />
                Obsługa wejść
              </Link>}
            </div>
          </div>

          {isLoading && (
            <div role="status" className="text-gray-600">Ładowanie zamówień…</div>
          )}

          {isError && (
            <div role="alert" className="flex flex-wrap items-start gap-2 text-red-600">
              <AlertTriangle className="w-5 h-5" />
              Nie udało się pobrać zamówień.
              <button type="button" className="underline" onClick={() => refetch()}>Spróbuj ponownie</button>
            </div>
          )}

          {!isLoading && !isError && (
            <>
              {data?.ticket_counts && <Attendance counts={data.ticket_counts} />}
              {data?.settlement && <SettlementPanel data={data.settlement} />}
              <h2 ref={heading} tabIndex={-1} className="mb-2 scroll-mt-24 text-lg font-semibold text-slate-950">Wszystkie zamówienia ({totalOrders})</h2>
              <p className="mb-4 text-sm text-slate-600">
                Podsumowanie obejmuje całe wydarzenie. Lista zawiera również zamówienia nieopłacone i zwrócone.
                Kupujący może zgłosić zwrot w szczegółach zamówienia w sekcji „Moje bilety”.
              </p>

              {data && <OrderPages data={data} onPage={goToPage} />}
              {orders.length === 0 ? (
                <div className="text-gray-600">Brak zamówień dla tego wydarzenia.</div>
              ) : (
                <div className="space-y-4">
                  {orders.map((order) => (
                    <div key={order.order_number} className="border border-gray-200 rounded-lg p-4">
                      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                        <div>
                          <div className="text-sm text-gray-500">Numer zamówienia</div>
                          <div className="font-semibold text-gray-900">{order.order_number}</div>
                        </div>
                        <div className="flex items-center gap-2">
                          <span
                            className={`px-2 py-1 rounded-full text-xs font-medium ${
                              statusClass[paymentStatus(order)] || 'bg-gray-100 text-gray-700'
                            }`}
                          >
                            {statusLabel[paymentStatus(order)] || order.status}
                          </span>
                          <span className="text-sm text-gray-500">{formatDateTime(order.created_at)}</span>
                        </div>
                      </div>

                      <div className="mt-3 text-sm text-gray-600">
                        Bilety {formatCurrency(order.subtotal)} · Opłata kupującego {formatCurrency(order.service_fee)}
                        {!order.settlement && <> · Razem {formatCurrency(order.total)}</>}
                      </div>
                      {order.settlement && <OrderSettlement data={order.settlement} />}

                      <div className="mt-4">
                        <div className="flex items-center gap-2 text-sm text-gray-600 mb-2">
                          <Ticket className="w-4 h-4" />
                          Bilety ({order.tickets.length})
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                          {order.tickets.map((ticket) => (
                            <div key={ticket.id} className="flex items-center justify-between rounded-md border border-gray-100 p-2">
                              <div>
                                <div className="text-sm font-medium text-gray-900">{ticket.ticket_type.name}</div>
                                <div className="text-xs text-gray-500">{ticketLabel[ticket.status] || 'Do sprawdzenia'}</div>
                              </div>
                              <div className="text-sm text-gray-700">{formatCurrency(ticket.ticket_type.price)}</div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {data && <OrderPages data={data} onPage={goToPage} />}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
