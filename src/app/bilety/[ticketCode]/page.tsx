'use client';

import { useEffect, useState, use } from 'react';
import { useQuery } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Calendar, MapPin, QrCode } from 'lucide-react';
import { ticketStartLabel } from '@/lib/ticketTime';
import { ticketQrUrl } from '@/lib/ticketQr';
import { DISPUTE_HOLD_MESSAGE, isRefundPending, ticketQrPayload, warsawTime, type RefundInfo } from '@/lib/ticketSales';
import { apiClient } from '@/lib/api/client';
import { entryEnded, entryWindowLabel, type EntryWindow } from '@/lib/gate/entryWindow';
import { useTicketDeadlines } from '@/app/bilety/useTicketDeadlines';
import { useAuthStore, useHydration } from '@/stores/authStore';
import toast from 'react-hot-toast';

import { RefundNotice } from '../RefundNotice';
import { TicketSync, ticketSyncOptions, useTicketSync } from '../TicketSync';
import { TicketDocumentNotice } from '@/app/bilety/TicketDocument';

interface TicketDetail extends RefundInfo {
  ticket_code: string;
  qr_code?: string | null;
  status: string;
  order_number: string;
  order_status: string;
  used_at: string | null;
  purchase_date: string;
  ticket_type: { name: string; price: number; required_document?: string };
  event: EntryWindow & {
    title: string;
    slug: string;
    start_date: string;
    start_time_unknown?: boolean;
    location: { name: string; city: string } | null;
  };
}

interface Props {
  params: Promise<{ ticketCode: string }>;
}

export default function TicketViewPage({ params }: Props) {
  const resolvedParams = use(params);
  const router = useRouter();
  const [redirected, setRedirected] = useState(false);
  const { isAuthenticated, user } = useAuthStore();
  const hydrated = useHydration();
  const [qr, setQr] = useState<{ payload: string; url: string } | null>(null);

  // Redirect if not authenticated - but wait until user state is loaded
  useEffect(() => {
    if (hydrated && !isAuthenticated && !redirected) {
      setRedirected(true);
      const toastKey = `ticket-view-login-toast:${resolvedParams.ticketCode}`;
      if (typeof window !== 'undefined' && !sessionStorage.getItem(toastKey)) {
        toast.error('Musisz być zalogowany aby przeglądać bilety');
        sessionStorage.setItem(toastKey, '1');
      }
      router.push(`/logowanie?redirect=/bilety/${resolvedParams.ticketCode}`);
    }
  }, [hydrated, isAuthenticated, router, resolvedParams.ticketCode, redirected]);

  const enabled = hydrated && isAuthenticated && !!user;
  const ticket = useQuery<TicketDetail>({
    ...ticketSyncOptions,
    queryKey: ['ticket-detail', resolvedParams.ticketCode, user?.id],
    queryFn: async ({ signal }) => {
      const { data } = await apiClient.get<TicketDetail>(`/tickets/ticket/${encodeURIComponent(resolvedParams.ticketCode)}/`, { signal, timeout: 15000 });
      if (data.ticket_code !== resolvedParams.ticketCode) throw new Error('Nie można potwierdzić biletu.');
      return data;
    },
    enabled,
    refetchInterval: query => isRefundPending(query.state.data) ? 15000 : false,
  });
  const { data, isLoading, isError, error, refetch } = ticket;
  const sync = useTicketSync(ticket, enabled);
  useTicketDeadlines(data?.event.entry_closes_at);
  const expired = data && (data.status === 'expired' || entryEnded(data.event));
  const qrPayload = sync.current && !expired && !isRefundPending(data) ? ticketQrPayload(data) : null;

  useEffect(() => {
    setQr(null);
    if (!hydrated || !isAuthenticated || !qrPayload) return;
    let active = true;
    ticketQrUrl(qrPayload)
      .then(url => { if (active) setQr({ payload: qrPayload, url }); })
      .catch(() => { if (active) setQr(null); });
    return () => { active = false; };
  }, [qrPayload, hydrated, isAuthenticated]);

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

  return (
    <div className="min-h-screen bg-gray-50 py-12 px-4">
      <div className="max-w-3xl mx-auto">
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4 sm:p-8">
          <div className="flex items-center gap-3 mb-6">
            <QrCode className="w-8 h-8 text-indigo-600" />
            <h1 className="text-3xl font-bold text-gray-900">Podgląd biletu</h1>
          </div>

          <TicketSync sync={sync} />
          {sync.offline && !data ? null : isLoading ? (
            <div className="text-gray-600">Ładowanie biletu...</div>
          ) : isError && !(isAxiosError(error) && [403, 404].includes(error.response?.status ?? 0)) ? (
            <div role="alert">Nie udało się pobrać biletu. <button className="underline" onClick={() => refetch()}>Spróbuj ponownie</button></div>
          ) : data && !isError ? (
            <div className="space-y-4">
              {data.status !== 'dispute_hold' && <RefundNotice value={data} />}
              {data.status === 'dispute_hold' ? (
                <p role="status" className="rounded-lg bg-amber-50 p-4 text-amber-950">{DISPUTE_HOLD_MESSAGE}</p>
              ) : isRefundPending(data) ? null : data.status === 'used' || data.status === 'refunded' ? (
                <div role="status" className="rounded-lg bg-slate-100 p-4 text-slate-800">
                  <p className="font-semibold">{data.status === 'used' ? 'Bilet wykorzystany' : 'Bilet unieważniony'}</p>
                  {data.status === 'used' && warsawTime(data.used_at) && <p>Wejście {warsawTime(data.used_at)} (czas polski)</p>}
                  <p>Ten bilet nie uprawnia już do wejścia na wydarzenie.</p>
                </div>
              ) : expired ? (
                <p role="status">Wydarzenie się zakończyło. Bilet wygasł.</p>
              ) : qrPayload ? (
                <div className="flex items-center justify-center">
                  {qr?.payload === qrPayload ? (
                    <img src={qr.url} alt="Kod QR biletu" width={276} height={276} className="h-auto max-w-full" />
                  ) : (
                    <div className="w-[276px] max-w-full aspect-square flex items-center justify-center bg-gray-100 rounded">
                      <QrCode className="w-16 h-16 text-gray-400" />
                    </div>
                  )}
                </div>
              ) : !sync.current ? null : data.status === 'valid' ? (
                <p role="status">Kod QR jest chwilowo niedostępny.</p>
              ) : (
                <p role="status">Ten bilet nie uprawnia już do wejścia na wydarzenie.</p>
              )}
              {qrPayload && (
                <div className="text-sm text-gray-600">
                  Kod biletu: <span className="font-semibold">{data.ticket_code}</span>
                </div>
              )}
              <div className="text-lg font-semibold text-gray-900">{data.event.title}</div>
              <p>{data.ticket_type.name}{warsawTime(data.purchase_date) && ` · Zakup ${warsawTime(data.purchase_date)} (czas polski)`}</p>
              {data.status !== 'dispute_hold' && <TicketDocumentNotice name={data.ticket_type.required_document} />}
              <Link className="block text-indigo-600 underline" href={`/bilety/zamowienie/${data.order_number}`}>Szczegóły zamówienia</Link>
              <div className="text-gray-600 flex items-center gap-2">
                <Calendar className="w-4 h-4 text-indigo-500" />
                {ticketStartLabel(data.event)}
                {data.status !== 'dispute_hold' && <span className="block text-sm">{entryWindowLabel(data.event)}</span>}
              </div>
              {data.event.location && (
                <div className="text-gray-600 flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-indigo-500" />
                  {data.event.location.name}, {data.event.location.city}
                </div>
              )}
            </div>
          ) : (
            <div className="text-gray-600">Nie znaleziono biletu.</div>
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
