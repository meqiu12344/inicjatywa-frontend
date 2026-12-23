'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import { entryEnded, entryWindowLabel, type EntryWindow } from '@/lib/gate/entryWindow';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { parseISO, isFuture } from 'date-fns';
import { ticketStartLabel } from '@/lib/ticketTime';
import { drawTicketQr, ticketQrUrl } from '@/lib/ticketQr';
import toast from 'react-hot-toast';
import {
  Ticket,
  Calendar,
  MapPin,
  QrCode,
  Clock,
  Download,
  X,
  ChevronLeft,
  ChevronRight,
  Eye,
  CheckCircle,
  XCircle,
  AlertCircle,
  RotateCcw,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuthStore, useHydration } from '@/stores/authStore';
import { apiClient } from '@/lib/api/client';
import { canRefundOrder, DISPUTE_HOLD_MESSAGE, isAwaitingPayment, isRefundPending, latePaymentState, ticketQrPayload, warsawTime, type ExistingPayment, type RefundEligibility } from '@/lib/ticketSales';
import { formatPln } from '@/lib/utils/polish';
import { LatePaymentNotice } from '@/app/bilety/LatePaymentNotice';
import { PendingOrderActions } from '@/app/bilety/PendingOrderActions';
import { useTicketDeadlines } from '@/app/bilety/useTicketDeadlines';

import { RefundNotice } from '@/app/bilety/RefundNotice';
import { TicketSync, ticketSyncOptions, useTicketSync } from '@/app/bilety/TicketSync';
import { TicketDocumentNotice } from '@/app/bilety/TicketDocument';

interface UserTicket extends RefundEligibility {
  id: number;
  ticket_code: string;
  qr_code?: string | null;
  order_number: string;
  order_status?: 'pending' | 'processing' | 'paid' | 'cancelled' | 'refunded' | 'partially_refunded' | 'failed';
  status: 'valid' | 'used' | 'expired' | 'cancelled' | 'refund_pending' | 'refunded' | 'dispute_hold';
  purchase_date: string;
  used_at: string | null;
  quantity?: number;
  ticket_type: {
    id: number;
    name: string;
    price: number;
    required_document?: string;
  };
  event: EntryWindow & {
    id: number;
    title: string;
    slug: string;
    start_date: string;
    start_time_unknown?: boolean;
    location: {
      name: string;
      city: string;
    } | null;
    image_url: string | null;
  };
}

interface PendingOrderTicket {
  id: number;
  ticket_code: string;
  status: 'pending' | 'valid' | 'used' | 'cancelled' | 'refund_pending' | 'refunded' | 'dispute_hold';
  ticket_type: {
    id: number;
    name: string;
    price: number;
  };
}

interface PendingOrder extends ExistingPayment {
  status: 'pending' | 'processing' | 'paid' | 'cancelled' | 'expired' | 'refunded' | 'partially_refunded' | 'failed';
  total: string | number;
  created_at: string;
  event: {
    id: number;
    title: string;
    slug: string;
    start_date: string;
    start_time_unknown?: boolean;
    location: {
      name: string;
      city: string;
    } | null;
    image_url: string | null;
  };
  tickets: PendingOrderTicket[];
}

interface ClosedPayment {
  order_number: string;
  event: { title: string };
  total: string;
  late_payment_resolved: true;
  late_payment_reported_at: string;
}

type TabType = 'upcoming' | 'past' | 'all';
type PendingTabType = 'pending';
type FullTabType = TabType | PendingTabType;

const TICKETS_PER_PAGE = 6;

function belongsInUpcoming(ticket: UserTicket) {
  const active = ticket.event.entry_closes_at === undefined
    ? isFuture(parseISO(ticket.event.start_date)) : !entryEnded(ticket.event);
  return active && (ticket.status === 'valid' || ticket.status === 'dispute_hold' || isRefundPending(ticket));
}

export default function MyTicketsPage() {
  const router = useRouter();
  const { isAuthenticated, user } = useAuthStore();
  const hydrated = useHydration();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<FullTabType>('upcoming');
  const [selectedCode, setSelectedCode] = useState<string | null>(null);
  const [qr, setQr] = useState<{ payload: string; url: string } | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  // Redirect if not authenticated
  useEffect(() => {
    if (hydrated && !isAuthenticated) {
      router.push('/logowanie?redirect=/moje-bilety');
    }
  }, [hydrated, isAuthenticated, router]);

  // Reset page when tab changes
  useEffect(() => {
    setCurrentPage(1);
  }, [activeTab]);

  // Fetch user tickets
  const enabled = hydrated && isAuthenticated && !!user;
  const wallet = useQuery<UserTicket[]>({
    ...ticketSyncOptions,
    queryKey: ['my-tickets', user?.id],
    refetchInterval: query => query.state.data?.some(isRefundPending) ? 15000 : false,
    queryFn: async ({ signal }) => {
      const { data } = await apiClient.get<UserTicket[]>('/tickets/my/?history=1', { signal, timeout: 15000 });
      return data;
    },
    enabled,
  });
  const { data: tickets, isLoading, isError, refetch } = wallet;
  const sync = useTicketSync(wallet, enabled);

  // Zamknięte sprawy mają tylko podsumowanie, bez biletów i przycisków płatności.
  const { data: pendingOrders, isLoading: isPendingLoading, isError: pendingError, refetch: refetchPending } = useQuery({
    queryKey: ['my-pending-orders', user?.id, 'history'],
    queryFn: async ({ signal }) => {
      const { data } = await apiClient.get<(PendingOrder | ClosedPayment)[]>('/tickets/my/pending-orders/', {
        signal, params: { history: 1 },
      });
      return {
        pending: data.filter((order): order is PendingOrder => 'status' in order && latePaymentState(order) !== 'resolved'),
        closed: data.filter((order): order is ClosedPayment => latePaymentState(order) === 'resolved'),
      };
    },
    enabled,
    ...ticketSyncOptions,
    refetchInterval: query => query.state.data?.pending.some(o => isAwaitingPayment(o.status)) ? 15000
      : query.state.data?.pending.some(o => latePaymentState(o) === 'open') ? 60000 : false,
  });

  // Weryfikacja płatności może usunąć zamówienie z oczekujących już podczas pierwszego pobrania.
  const previousOrders = useRef<string[] | null>(null);
  useEffect(() => {
    if (!pendingOrders) return;
    const numbers = pendingOrders.pending.map(order => order.order_number);
    if (!previousOrders.current || previousOrders.current.some(number => !numbers.includes(number))) {
      void queryClient.invalidateQueries({ queryKey: ['my-tickets'] });
    }
    previousOrders.current = numbers;
  }, [pendingOrders, queryClient]);

  const selectedTicket = isError ? undefined : tickets?.find(ticket => ticket.ticket_code === selectedCode);
  const qrPayload = sync.current && selectedTicket && !entryEnded(selectedTicket.event) && !isRefundPending(selectedTicket)
    ? ticketQrPayload(selectedTicket) : null;
  // Generate QR code when ticket is selected
  useEffect(() => {
    setQr(null);
    if (!qrPayload) return;
    let active = true;
    ticketQrUrl(qrPayload)
      .then(url => { if (active) setQr({ payload: qrPayload, url }); })
      .catch(() => { if (active) setQr(null); });
    return () => { active = false; };
  }, [qrPayload]);

  // Przed pokazaniem lub zapisaniem kodu sprawdź tylko wybrany bilet.
  const checkQr = useCallback(async (ticket: UserTicket) => {
    try {
      if (!navigator.onLine || !user?.id) return null;
      const { data } = await apiClient.get<UserTicket>(`/tickets/ticket/${encodeURIComponent(ticket.ticket_code)}/`, { timeout: 15000 });
      const payload = entryEnded(data.event) || isRefundPending(data) ? null : ticketQrPayload(data);
      if (!payload || data.ticket_code !== ticket.ticket_code || payload !== ticketQrPayload(ticket)) {
        toast.error('Status biletu się zmienił. Sprawdź aktualne dane.');
        void refetch();
        return null;
      }
      if (document.hidden || !navigator.onLine || !queryClient.getQueryData(['my-tickets', user.id])) return null;
      return payload;
    } catch {
      void refetch();
      toast.error('Nie udało się potwierdzić ważności biletu. Spróbuj ponownie.');
      return null;
    }
  }, [queryClient, user?.id, refetch]);

  // Download ticket as image
  const handleDownloadTicket = useCallback(async (ticket: UserTicket) => {
    try {
      const payload = await checkQr(ticket);
      if (!payload || !user?.id) return;
      // Create canvas for ticket
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const documentLines = ticket.ticket_type.required_document?.trim().match(/.{1,45}(?:\s+|$)|.{1,45}/gu) ?? [];
      canvas.width = 600;
      canvas.height = 800 + documentLines.length * 24;

      // Background gradient
      const gradient = ctx.createLinearGradient(0, 0, 0, canvas.height);
      gradient.addColorStop(0, '#1f2937');
      gradient.addColorStop(1, '#111827');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Amber accent line
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(0, 0, canvas.width, 6);

      // Title
      ctx.fillStyle = '#f59e0b';
      ctx.font = 'bold 28px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('BILET', canvas.width / 2, 60);

      // Event title
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 24px system-ui, sans-serif';
      const eventTitle = ticket.event.title.length > 35
        ? ticket.event.title.substring(0, 35) + '...'
        : ticket.event.title;
      ctx.fillText(eventTitle, canvas.width / 2, 110);

      // Date and time
      ctx.fillStyle = '#d1d5db';
      ctx.font = '18px system-ui, sans-serif';
      ctx.fillText(ticketStartLabel(ticket.event), canvas.width / 2, 150, canvas.width - 40);

      // Location
      if (ticket.event.location) {
        ctx.fillText(
          `${ticket.event.location.name}, ${ticket.event.location.city}`,
          canvas.width / 2,
          180
        );
      }

      // Ostatnia kontrola przed zapisaniem obrazu na urządzeniu.
      const state = queryClient.getQueryState<UserTicket[]>(['my-tickets', user.id]);
      if (!navigator.onLine || document.hidden || state?.fetchStatus !== 'idle' || state.status !== 'success') return;
      const current = state.data
        ?.find(item => item.ticket_code === ticket.ticket_code);
      if (!current || entryEnded(current.event) || isRefundPending(current) || ticketQrPayload(current) !== payload) return;
      drawTicketQr(ctx, payload, 150, 220, 300);

      // Ticket code
      ctx.fillStyle = '#9ca3af';
      ctx.font = '14px system-ui, sans-serif';
      ctx.fillText('Kod biletu:', canvas.width / 2, 560);
      ctx.fillStyle = '#f59e0b';
      ctx.font = 'bold 20px monospace';
      ctx.fillText(ticket.ticket_code, canvas.width / 2, 590);

      // Ticket type
      ctx.fillStyle = '#d1d5db';
      ctx.font = '16px system-ui, sans-serif';
      ctx.fillText(`Typ: ${ticket.ticket_type.name}`, canvas.width / 2, 640, canvas.width - 40);

      // Quantity if available
      if (ticket.quantity && ticket.quantity > 1) {
        ctx.fillText(`Ilość: ${ticket.quantity}`, canvas.width / 2, 670);
      }

      if (documentLines.length) {
        ctx.fillStyle = '#fbbf24';
        ctx.font = 'bold 17px system-ui, sans-serif';
        ctx.fillText('Wymagany dokument przy wejściu', canvas.width / 2, 700);
        documentLines.forEach((line, i) => ctx.fillText(line.trim(), canvas.width / 2, 724 + 24 * i, canvas.width - 40));
      }

      // Footer
      ctx.fillStyle = '#6b7280';
      ctx.font = '12px system-ui, sans-serif';
      ctx.fillText('Pokaż ten kod przy wejściu na wydarzenie', canvas.width / 2, canvas.height - 50);

      // Download
      const link = document.createElement('a');
      link.download = `bilet-${ticket.ticket_code}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
    } catch {
      toast.error('Nie udało się pobrać biletu. Spróbuj ponownie.');
    }
  }, [queryClient, user?.id, checkQr]);

  const allTickets = tickets || [];
  const allPendingOrders = pendingOrders?.pending || [];
  const closedPayments = pendingOrders?.closed || [];
  const showHistory = activeTab === 'past' || activeTab === 'all';
  const latePayments = allPendingOrders.filter(order => latePaymentState(order));

  const filteredTickets = allTickets.filter((ticket) => {
    switch (activeTab) {
      case 'pending':
        return false;
      case 'upcoming':
        return belongsInUpcoming(ticket);
      case 'past':
        return !belongsInUpcoming(ticket);
      default:
        return true;
    }
  });

  // Pagination
  const totalPages = Math.ceil(filteredTickets.length / TICKETS_PER_PAGE);
  const visiblePage = Math.min(currentPage, Math.max(1, totalPages));
  const paginatedTickets = filteredTickets.slice(
    (visiblePage - 1) * TICKETS_PER_PAGE,
    visiblePage * TICKETS_PER_PAGE
  );
  useTicketDeadlines(...allTickets.flatMap(ticket => [ticket.refund_deadline, ticket.event.entry_closes_at]));

  const upcoming = allTickets.filter(belongsInUpcoming).length;
  const counts = {
    upcoming, past: allTickets.length - upcoming + closedPayments.length,
    all: allTickets.length + closedPayments.length, pending: allPendingOrders.length,
  };

  const getOrderStatusConfig = (status: PendingOrder['status']) => {
    switch (status) {
      case 'pending':
        return { text: 'Oczekuje na płatność', className: 'bg-amber-500/20 text-amber-300 border border-amber-500/30' };
      case 'processing':
        return { text: 'Przetwarzanie', className: 'bg-blue-500/20 text-blue-300 border border-blue-500/30' };
      case 'failed':
        return { text: 'Nieudane', className: 'bg-red-500/20 text-red-300 border border-red-500/30' };
      case 'cancelled':
        return { text: 'Anulowane', className: 'bg-gray-500/20 text-gray-400 border border-gray-500/30' };
      default:
        return { text: status, className: 'bg-gray-500/20 text-gray-400 border border-gray-500/30' };
    }
  };

  const getStatusConfig = (status: UserTicket['status']) => {
    switch (status) {
      case 'expired':
        return { text: 'Wygasły', className: 'bg-gray-500/20 text-gray-400 border border-gray-500/30', icon: Clock };
      case 'valid':
        return {
          text: 'Aktywny',
          className: 'bg-green-500/20 text-green-400 border border-green-500/30',
          icon: CheckCircle,
        };
      case 'used':
        return {
          text: 'Wykorzystany',
          className: 'bg-gray-500/20 text-gray-400 border border-gray-500/30',
          icon: CheckCircle,
        };
      case 'cancelled':
        return {
          text: 'Anulowany',
          className: 'bg-red-500/20 text-red-400 border border-red-500/30',
          icon: XCircle,
        };
      case 'dispute_hold':
        return { text: 'Wejście wstrzymane', className: 'bg-amber-500/20 text-amber-300 border border-amber-500/30', icon: AlertCircle };
      case 'refund_pending':
        return {
          text: 'Bilet zablokowany',
          className: 'bg-amber-500/20 text-amber-300 border border-amber-500/30',
          icon: Clock,
        };
      case 'refunded':
        return {
          text: 'Unieważniony',
          className: 'bg-amber-500/20 text-amber-400 border border-amber-500/30',
          icon: AlertCircle,
        };
      default:
        return {
          text: 'Nieznany',
          className: 'bg-gray-500/20 text-gray-400 border border-gray-500/30',
          icon: AlertCircle,
        };
    }
  };

  if (!hydrated || !isAuthenticated) {
    return null;
  }

  const canRefund = (ticket: UserTicket) => sync.current && ticket.status === 'valid' && !!ticket.order_number
    && canRefundOrder({
      status: ticket.order_status || '', can_refund: ticket.can_refund, refund_deadline: ticket.refund_deadline,
      refund_summary: ticket.refund_summary,
    });

  return (
    <div className="min-h-screen bg-gradient-to-b from-gray-900 via-gray-900 to-gray-950 py-8 md:py-12">
      <div className="container mx-auto px-4 max-w-6xl">
        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <div className="p-2 bg-amber-500/20 rounded-lg">
              <Ticket className="w-6 h-6 text-amber-500" />
            </div>
            <h1 className="text-3xl md:text-4xl font-bold text-white">Moje bilety</h1>
          </div>
          <p className="text-gray-400 ml-14">
            Zarządzaj swoimi biletami na wydarzenia
          </p>
        </div>

        {activeTab !== 'pending' && <TicketSync sync={sync} dark />}
        {activeTab !== 'pending' && latePayments.length > 0 && (
          <div className="mb-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
            {latePayments.map(order => (
              <LatePaymentNotice key={order.order_number} order={order} variant="card" />
            ))}
          </div>
        )}

        {/* Tabs */}
        <div className="bg-gray-800/50 backdrop-blur-sm rounded-2xl border border-gray-700/50 mb-6 overflow-hidden">
          <nav aria-label="Widok biletów" className="grid grid-cols-2 md:grid-cols-4">
            {[
              { id: 'upcoming', label: 'Nadchodzące i trwające', count: counts.upcoming },
              { id: 'pending', label: 'Oczekujące', count: counts.pending },
              { id: 'past', label: 'Historia', count: counts.past },
              { id: 'all', label: 'Wszystkie', count: counts.all },
            ].map((tab, index) => (
              <button
                key={tab.id}
                aria-pressed={activeTab === tab.id}
                onClick={() => setActiveTab(tab.id as FullTabType)}
                className={`
                  px-1 md:px-3 py-4 text-sm md:text-base font-medium transition-all duration-200
                  ${index !== 0 ? 'border-l border-gray-700/50' : ''}
                  ${
                    activeTab === tab.id
                      ? 'bg-amber-500/20 text-amber-400 border-b-2 border-amber-500'
                      : 'text-gray-400 hover:text-white hover:bg-gray-700/30'
                  }
                `}
              >
                <span>{tab.label}</span>{' '}
                <span
                  className={`ml-2 px-2 py-0.5 rounded-full text-xs font-semibold ${
                    activeTab === tab.id
                      ? 'bg-amber-500/30 text-amber-300'
                      : 'bg-gray-700 text-gray-400'
                  }`}
                >
                  {(tab.id === 'pending' ? pendingError : isError || (pendingError && tab.id !== 'upcoming')) ? '—' : tab.count}
                </span>
              </button>
            ))}
          </nav>
        </div>

        {showHistory && pendingError && (
          <div className="mb-6 rounded-2xl border border-red-400/40 p-5 text-red-100" role="alert">
            Nie udało się sprawdzić historii wpłat bez biletu.{' '}
            <button type="button" className="underline" onClick={() => refetchPending()}>Spróbuj ponownie</button>
          </div>
        )}
        {showHistory && closedPayments.length > 0 && (
          <section aria-label="Wpłaty bez biletu" className="mb-6 space-y-3">
            <h2 className="text-lg font-semibold text-slate-100">Wpłaty bez biletu</h2>
            <div className="grid gap-4 lg:grid-cols-2">
              {closedPayments.map(order => <LatePaymentNotice key={order.order_number} order={order} variant="card" />)}
            </div>
          </section>
        )}

        {/* Tickets List */}
        {sync.offline && (activeTab === 'pending' || !tickets) ? (
          <p role="status" className="text-slate-300">Połącz się z internetem, aby sprawdzić aktualną listę.</p>
        ) : (activeTab === 'pending' ? pendingError : isError) ? (
          <div role="alert" className="rounded-2xl border border-red-400/40 p-6 text-red-100">
            <p>{activeTab === 'pending' ? 'Nie udało się pobrać oczekujących zamówień.' : 'Nie udało się pobrać biletów.'}</p>
            <button type="button" className="mt-3 font-semibold underline"
              onClick={() => activeTab === 'pending' ? refetchPending() : refetch()}>Spróbuj ponownie</button>
          </div>
        ) : activeTab === 'pending' ? (
          isPendingLoading ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {[...Array(3)].map((_, i) => (
                <div
                  key={i}
                  className="bg-gray-800/50 rounded-2xl p-5 animate-pulse border border-gray-700/50"
                >
                  <div className="flex gap-4">
                    <div className="w-24 h-24 bg-gray-700 rounded-xl" />
                    <div className="flex-1">
                      <div className="h-5 bg-gray-700 rounded w-3/4 mb-3" />
                      <div className="h-4 bg-gray-700 rounded w-1/2 mb-2" />
                      <div className="h-4 bg-gray-700 rounded w-1/3" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : allPendingOrders.length > 0 ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {allPendingOrders.map((order) => {
                if (latePaymentState(order)) {
                  return <LatePaymentNotice key={order.order_number} order={order} variant="card" />;
                }
                const statusConfig = getOrderStatusConfig(order.status);
                const ticketCounts = order.tickets.reduce<Record<string, number>>((acc, t) => {
                  acc[t.ticket_type.name] = (acc[t.ticket_type.name] || 0) + 1;
                  return acc;
                }, {});

                return (
                  <div
                    key={order.order_number}
                    className="bg-gray-800/50 backdrop-blur-sm rounded-2xl border border-gray-700/50 overflow-hidden"
                  >
                    <div className="p-5">
                      <div className="flex gap-4">
                        <div className="w-24 h-24 rounded-xl overflow-hidden bg-gray-700 flex-shrink-0 relative">
                          {order.event.image_url ? (
                            <img
                              src={order.event.image_url}
                              alt={order.event.title}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-gray-700 to-gray-800">
                              <Ticket className="w-8 h-8 text-gray-500" />
                            </div>
                          )}
                        </div>

                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2 mb-2">
                            <h3 className="font-semibold text-white line-clamp-2 leading-tight">
                              {order.event.title}
                            </h3>
                          </div>

                          <div className="space-y-1.5">
                            <div className="flex items-center gap-2 text-sm text-gray-400">
                              <Calendar className="w-4 h-4 text-amber-500/70" />
                              <span>
                                {ticketStartLabel(order.event)}
                              </span>
                            </div>
                            {order.event.location && (
                              <div className="flex items-center gap-2 text-sm text-gray-400">
                                <MapPin className="w-4 h-4 text-amber-500/70" />
                                <span className="line-clamp-1">
                                  {order.event.location.name}, {order.event.location.city}
                                </span>
                              </div>
                            )}
                            <div className="flex items-center gap-2 text-sm text-gray-400">
                              <Ticket className="w-4 h-4 text-amber-500/70" />
                              <span>
                                {Object.entries(ticketCounts)
                                  .map(([name, count]) => `${name} × ${count}`)
                                  .join(', ')}
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>

                      <p className="mt-3 break-words text-sm text-gray-300">{order.order_number} · {formatPln(order.total)}</p>
                      <PendingOrderActions order={order} dark />
                      <div className="mt-4 pt-4 border-t border-gray-700/50 flex flex-wrap items-center justify-between gap-3">
                        <div className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium ${statusConfig.className}`}>
                          <Clock className="w-3.5 h-3.5" />
                          {statusConfig.text}
                        </div>
                        <div className="flex items-center gap-2">
                          <Link
                            href={`/bilety/zamowienie/${order.order_number}`}
                            className="flex items-center gap-1.5 px-3 py-1.5 bg-gray-700/50 hover:bg-gray-700 text-gray-300 rounded-lg text-sm font-medium transition-colors"
                          >
                            <Eye className="w-4 h-4" />
                            Szczegóły
                          </Link>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="bg-gray-800/50 backdrop-blur-sm rounded-2xl border border-gray-700/50 p-12 text-center">
              <div className="w-20 h-20 mx-auto mb-6 rounded-full bg-gray-700/50 flex items-center justify-center">
                <Clock className="w-10 h-10 text-gray-500" />
              </div>
              <h3 className="text-xl font-semibold text-white mb-2">Brak oczekujących zamówień</h3>
              <p className="text-gray-400 max-w-md mx-auto">
                Nie masz aktualnie zamówień oczekujących na płatność.
              </p>
            </div>
          )
        ) : isLoading ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {[...Array(4)].map((_, i) => (
              <div
                key={i}
                className="bg-gray-800/50 rounded-2xl p-5 animate-pulse border border-gray-700/50"
              >
                <div className="flex gap-4">
                  <div className="w-24 h-24 bg-gray-700 rounded-xl" />
                  <div className="flex-1">
                    <div className="h-5 bg-gray-700 rounded w-3/4 mb-3" />
                    <div className="h-4 bg-gray-700 rounded w-1/2 mb-2" />
                    <div className="h-4 bg-gray-700 rounded w-1/3" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : paginatedTickets.length > 0 ? (
          <>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {paginatedTickets.map((ticket) => {
                const isUpcoming = belongsInUpcoming(ticket);
                const statusConfig = getStatusConfig(ticket.status === 'valid' && entryEnded(ticket.event) ? 'expired' : ticket.status);
                const StatusIcon = statusConfig.icon;

                return (
                  <div
                    key={ticket.id}
                    className={`
                      bg-gray-800/50 backdrop-blur-sm rounded-2xl border border-gray-700/50 
                      overflow-hidden transition-all duration-300
                      ${isUpcoming ? 'hover:border-amber-500/50 hover:shadow-lg hover:shadow-amber-500/10' : 'opacity-70'}
                    `}
                  >
                    <div className="p-5">
                      <div className="flex gap-4">
                        {/* Event Image */}
                        <div className="w-24 h-24 rounded-xl overflow-hidden bg-gray-700 flex-shrink-0 relative">
                          {ticket.event.image_url ? (
                            <img
                              src={ticket.event.image_url}
                              alt={ticket.event.title}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-gray-700 to-gray-800">
                              <Ticket className="w-8 h-8 text-gray-500" />
                            </div>
                          )}
                          {isUpcoming && (
                            <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent" />
                          )}
                        </div>

                        {/* Ticket Info */}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2 mb-2">
                            <h3 className="font-semibold text-white line-clamp-2 leading-tight">
                              {ticket.event.title}
                            </h3>
                          </div>

                          <div className="space-y-1.5">
                            <div className="flex items-center gap-2 text-sm text-gray-400">
                              <Calendar className="w-4 h-4 text-amber-500/70" />
                              <span>
                                {ticketStartLabel(ticket.event)}
                              </span>
                            </div>
                            {ticket.event.location && (
                              <div className="flex items-center gap-2 text-sm text-gray-400">
                                <MapPin className="w-4 h-4 text-amber-500/70" />
                                <span className="line-clamp-1">
                                  {ticket.event.location.name}, {ticket.event.location.city}
                                </span>
                              </div>
                            )}
                            <div className="flex items-center gap-2 text-sm text-gray-400">
                              <Ticket className="w-4 h-4 text-amber-500/70" />
                              <span>
                                {ticket.ticket_type.name}
                                {ticket.quantity && ticket.quantity > 1 && (
                                  <span className="ml-1 text-amber-400">× {ticket.quantity}</span>
                                )}
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>

                      {ticket.status === 'dispute_hold' ? (
                        <p role="status" className="mt-3 text-sm text-amber-200">{DISPUTE_HOLD_MESSAGE}</p>
                      ) : (
                        <>
                          <TicketDocumentNotice name={ticket.ticket_type.required_document} dark />
                          <RefundNotice value={ticket} dark />
                        </>
                      )}
                      <div className="mt-3 flex flex-wrap gap-3 text-sm text-amber-300">
                        <Link className="hover:underline" href={`/bilety/${ticket.ticket_code}`}>Szczegóły biletu</Link>
                        <Link className="hover:underline" href={`/bilety/zamowienie/${ticket.order_number}`}>Szczegóły zamówienia</Link>
                      </div>
                      {isUpcoming && ticket.status !== 'dispute_hold' && <p className="text-sm text-slate-300">{entryWindowLabel(ticket.event)}</p>}
                      {ticket.status === 'used' && warsawTime(ticket.used_at) && (
                        <p className="mt-2 text-sm text-gray-300">Wejście {warsawTime(ticket.used_at)} (czas polski)</p>
                      )}
                      {/* Status and Actions */}
                      <div className="mt-4 pt-4 border-t border-gray-700/50 flex flex-wrap items-center justify-between gap-3">
                        <div className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium ${statusConfig.className}`}>
                          <StatusIcon className="w-3.5 h-3.5" />
                          {sync.offline && ticket.status === 'valid' ? 'Do sprawdzenia' : statusConfig.text}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {sync.current && !isRefundPending(ticket) && !entryEnded(ticket.event) && ticketQrPayload(ticket) && (
                            <>
                              <button
                                aria-label="Kod QR"
                                onClick={async (e) => {
                                  e.stopPropagation();
                                  if (await checkQr(ticket)) setSelectedCode(ticket.ticket_code);
                                }}
                                className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-500/20 hover:bg-amber-500/30 text-amber-400 rounded-lg text-sm font-medium transition-colors"
                              >
                                <QrCode className="w-4 h-4" />
                                <span className="hidden sm:inline">Kod QR</span>
                              </button>
                              <button
                                aria-label="Pobierz bilet"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleDownloadTicket(ticket);
                                }}
                                className="flex items-center gap-1.5 px-3 py-1.5 bg-gray-700/50 hover:bg-gray-700 text-gray-300 rounded-lg text-sm font-medium transition-colors"
                              >
                                <Download className="w-4 h-4" />
                                <span className="hidden sm:inline">Pobierz bilet</span>
                              </button>
                            </>
                          )}
                          {canRefund(ticket) && (
                            <Link
                              href={`/bilety/zwrot/${ticket.order_number}`}
                              onClick={e => e.stopPropagation()}
                              aria-label="Zwróć zamówienie"
                              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium bg-red-500/20 hover:bg-red-500/30 text-red-300"
                            >
                              <RotateCcw className="w-4 h-4" />
                              <span className="hidden sm:inline">Zwróć zamówienie</span>
                            </Link>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Ticket Perforation Effect */}
                    <div className="relative h-5 bg-gray-900/50">
                      <div className="absolute inset-x-0 top-0 h-px bg-gray-700/50 border-t border-dashed border-gray-600/50" />
                      <div className="absolute left-0 top-1/2 -translate-y-1/2 -translate-x-1/2 w-5 h-5 bg-gray-900 rounded-full" />
                      <div className="absolute right-0 top-1/2 -translate-y-1/2 translate-x-1/2 w-5 h-5 bg-gray-900 rounded-full" />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="mt-8 flex items-center justify-center gap-2">
                <button
                  onClick={() => setCurrentPage(visiblePage - 1)}
                  disabled={visiblePage === 1}
                  className="p-2 rounded-lg bg-gray-800/50 border border-gray-700/50 text-gray-400 hover:text-white hover:bg-gray-700/50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>

                <div className="flex flex-wrap items-center gap-1">
                  {Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => (
                    <button
                      key={page}
                      onClick={() => setCurrentPage(page)}
                      className={`
                        w-10 h-10 rounded-lg font-medium transition-colors
                        ${
                          visiblePage === page
                            ? 'bg-amber-500 text-gray-900'
                            : 'bg-gray-800/50 border border-gray-700/50 text-gray-400 hover:text-white hover:bg-gray-700/50'
                        }
                      `}
                    >
                      {page}
                    </button>
                  ))}
                </div>

                <button
                  onClick={() => setCurrentPage(visiblePage + 1)}
                  disabled={visiblePage === totalPages}
                  className="p-2 rounded-lg bg-gray-800/50 border border-gray-700/50 text-gray-400 hover:text-white hover:bg-gray-700/50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </div>
            )}
          </>
        ) : showHistory && isPendingLoading ? (
          <p role="status" className="text-slate-300">Sprawdzamy historię wpłat…</p>
        ) : (latePayments.length > 0 && activeTab !== 'past') || (showHistory && (closedPayments.length > 0 || pendingError)) ? null : (
          /* Empty State */
          <div className="bg-gray-800/50 backdrop-blur-sm rounded-2xl border border-gray-700/50 p-12 text-center">
            <div className="w-20 h-20 mx-auto mb-6 rounded-full bg-gray-700/50 flex items-center justify-center">
              <Ticket className="w-10 h-10 text-gray-500" />
            </div>
            <h3 className="text-xl font-semibold text-white mb-2">Brak biletów</h3>
            <p className="text-gray-400 mb-8 max-w-md mx-auto">
              {activeTab === 'upcoming'
                ? 'Nie masz biletów na nadchodzące wydarzenia. Wykorzystane i zwrócone bilety znajdziesz w historii.'
                : activeTab === 'past'
                ? 'Historia biletów jest pusta.'
                : 'Nie kupiłeś jeszcze żadnych biletów. Odkryj nadchodzące wydarzenia i dołącz do społeczności!'}
            </p>
            <Link
              href="/"
              className="inline-flex items-center gap-2 px-6 py-3 bg-amber-500 hover:bg-amber-600 text-gray-900 font-semibold rounded-xl transition-colors"
            >
              <Eye className="w-5 h-5" />
              Przeglądaj wydarzenia
            </Link>
          </div>
        )}

        {/* QR Code Modal */}
        {selectedTicket && (
          <div
            className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 z-50"
            onClick={() => setSelectedCode(null)}
          >
            <div
              className="bg-gray-800 rounded-2xl max-w-md w-full max-h-[90vh] overflow-y-auto border border-gray-700"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Modal Header */}
              <div className="sticky top-0 bg-gray-800 border-b border-gray-700 px-6 py-4 flex items-center justify-between">
                <h2 className="text-lg font-semibold text-white">Kod QR biletu</h2>
                <button
                  onClick={() => setSelectedCode(null)}
                  aria-label="Zamknij podgląd biletu"
                  className="p-2 hover:bg-gray-700 rounded-full text-gray-400 hover:text-white transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* QR Code Section */}
              <div className="px-3 py-6 sm:px-6 bg-gradient-to-b from-amber-500/10 to-transparent flex flex-col items-center">
                <TicketSync sync={sync} dark />
                {qrPayload ? (
                  <>
                    <div className="max-w-full bg-white p-1 rounded-xl shadow-xl">
                      {qr?.payload === qrPayload ? (
                        <img src={qr.url} alt="Kod QR biletu" width={276} height={276} className="h-auto max-w-full" />
                      ) : (
                        <div className="w-[276px] max-w-full aspect-square flex flex-col items-center justify-center bg-gray-100 rounded-xl text-center px-4">
                          <QrCode className="w-16 h-16 text-gray-400 mb-3" />
                          <div className="text-xs text-gray-500">Generowanie kodu...</div>
                        </div>
                      )}
                    </div>
                    <div className="mt-4 text-center">
                      <p className="text-gray-400 text-sm mb-1">Kod biletu</p>
                      <p className="text-amber-400 font-mono font-bold text-lg tracking-wider">
                        {selectedTicket.ticket_code}
                      </p>
                    </div>
                    <p className="text-slate-300 text-sm mt-4 text-center">Pokaż ten kod przy wejściu na wydarzenie</p>
                  </>
                ) : sync.current ? (
                  <div className="text-center text-slate-200" role="status">
                    {selectedTicket.status !== 'dispute_hold' && <RefundNotice value={selectedTicket} dark />}
                    {selectedTicket.status === 'dispute_hold' ? DISPUTE_HOLD_MESSAGE :
                      selectedTicket.status === 'used' ? 'Bilet wykorzystany' :
                      entryEnded(selectedTicket.event) ? 'Bilet wygasł' : 'Kod QR jest niedostępny.'}
                  </div>
                ) : null}
              </div>

              {/* Event Info */}
              <div className="p-6 space-y-4">
                <div>
                  <h3 className="font-semibold text-white text-lg leading-tight">
                    {selectedTicket.event.title}
                  </h3>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center gap-3 text-gray-300">
                    <div className="p-2 bg-amber-500/20 rounded-lg">
                      <Calendar className="w-4 h-4 text-amber-500" />
                    </div>
                    <span>{ticketStartLabel(selectedTicket.event)}</span>
                  </div>
                  {selectedTicket.status !== 'dispute_hold' && <p className="text-sm text-slate-300">{entryWindowLabel(selectedTicket.event)}</p>}
                  {selectedTicket.event.location && (
                    <div className="flex items-center gap-3 text-gray-300">
                      <div className="p-2 bg-amber-500/20 rounded-lg">
                        <MapPin className="w-4 h-4 text-amber-500" />
                      </div>
                      <span>
                        {selectedTicket.event.location.name}, {selectedTicket.event.location.city}
                      </span>
                    </div>
                  )}
                </div>

                <div className="border-t border-gray-700 pt-4 space-y-2">
                  <div className="flex justify-between text-sm">
                    <span className="text-gray-400">Typ biletu</span>
                    <span className="text-white font-medium">{selectedTicket.ticket_type.name}</span>
                  </div>
                  {selectedTicket.status !== 'dispute_hold' && <TicketDocumentNotice name={selectedTicket.ticket_type.required_document} dark />}
                  {selectedTicket.quantity && selectedTicket.quantity > 1 && (
                    <div className="flex justify-between text-sm">
                      <span className="text-gray-400">Ilość</span>
                      <span className="text-white font-medium">{selectedTicket.quantity}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-sm">
                    <span className="text-gray-400">Data zakupu</span>
                    <span className="text-right text-white font-medium">
                      {warsawTime(selectedTicket.purchase_date) && `${warsawTime(selectedTicket.purchase_date)} (czas polski)`}
                    </span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-gray-400">Status</span>
                    <span className={`font-medium ${getStatusConfig(selectedTicket.status).className} px-2 py-0.5 rounded-full text-xs`}>
                      {!sync.current ? 'Do sprawdzenia' : entryEnded(selectedTicket.event) && selectedTicket.status === 'valid'
                        ? 'Wygasły' : getStatusConfig(selectedTicket.status).text}
                    </span>
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="flex flex-col sm:flex-row gap-3 pt-4">
                  {qrPayload && <button
                    onClick={() => handleDownloadTicket(selectedTicket)}
                    className="flex-1 flex items-center justify-center gap-2 px-4 py-3 bg-amber-500 hover:bg-amber-600 text-gray-900 font-semibold rounded-xl transition-colors"
                  >
                    <Download className="w-5 h-5" />
                    Pobierz bilet
                  </button>}
                  {canRefund(selectedTicket) && (
                    <Link
                      href={`/bilety/zwrot/${selectedTicket.order_number}`}
                      className="flex-1 flex items-center justify-center gap-2 px-4 py-3 bg-red-500/20 hover:bg-red-500/30 text-red-200 font-semibold rounded-xl transition-colors"
                    >
                      <RotateCcw className="w-5 h-5" />
                      Zwróć zamówienie
                    </Link>
                  )}
                  <button
                    onClick={() => setSelectedCode(null)}
                    className="px-4 py-3 bg-gray-700 hover:bg-gray-600 text-white font-medium rounded-xl transition-colors"
                  >
                    Zamknij
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
