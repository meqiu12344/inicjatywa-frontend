'use client';

import { TicketDocumentNotice } from '@/app/bilety/TicketDocument';

import { useMemo, useState, useEffect, use } from 'react';
import { catalogTime, useTicketCatalog } from '../../useTicketCatalog';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Ticket, Calendar, MapPin } from 'lucide-react';
import { useAuthStore, useHydration } from '@/stores/authStore';
import toast from 'react-hot-toast';
import { formatPln, pluralPl } from '@/lib/utils/polish';
import {
  basketKey, basketTotal, checkoutBlock, minimumOrderMessage, paymentNotice, selectionLimit, ticketLimit,
  currentTicketTerms, requiresTicketTerms, warsawTime, TICKET_SALES_ENABLED, type SaleTicket,
} from '@/lib/ticketSales';
import { SalesPaused } from '../SalesPaused';
import { ticketStartLabel } from '@/lib/ticketTime';
import { PurchaseTerms } from '../../PurchaseTerms';

interface Props {
  params: Promise<{ eventId: string }>;
}

export default function EventTicketsPage({ params }: Props) {
  const resolvedParams = use(params);
  const validEvent = /^[1-9][0-9]*$/.test(resolvedParams.eventId);
  const router = useRouter();
  const [quantities, setQuantities] = useState<Record<number, number>>({});
  const [redirected, setRedirected] = useState(false);
  const { user, isAuthenticated, profile } = useAuthStore();
  const hydrated = useHydration();

  // Redirect if not authenticated - but wait until user state is loaded
  useEffect(() => {
    // If user is defined (either logged in or not), we know auth is ready
    if (TICKET_SALES_ENABLED && validEvent && hydrated && !isAuthenticated && !redirected) {
      setRedirected(true);
      toast.error('Zaloguj się, aby kupić bilety.');
      router.push(`/logowanie?redirect=/bilety/zakup/${resolvedParams.eventId}`);
    }
  }, [validEvent, hydrated, isAuthenticated, redirected, router, resolvedParams.eventId]);

  const { data, dataUpdatedAt, isLoading, isFetching, isError } = useTicketCatalog(
    Number(resolvedParams.eventId), validEvent && hydrated && isAuthenticated,
  );

  const blocked = data && checkoutBlock(data, profile?.email_verified === true);
  const items = useMemo(() => (data?.ticket_types ?? []).map(tt => ({
    ticket_type_id: tt.id,
    quantity: quantities[tt.id] || 0,
    price: tt.price,
  })).filter(item => item.quantity > 0), [data, quantities]);
  const total = basketTotal(items);
  const minimumMessage = data && minimumOrderMessage(data.checkout_mode, total);
  const count = items.reduce((sum, item) => sum + item.quantity, 0);
  const exceedsCapacity = data?.remaining_capacity != null && count > data.remaining_capacity;
  // Nie zmniejszaj w tle zamówienia do dostępnej liczby biletów.
  const staleSelection = !!data && Object.entries(quantities).some(([id, quantity]) => {
    const ticket = data.ticket_types.find(tt => tt.id === Number(id));
    return quantity > 0 && (!ticket || quantity > ticketLimit(ticket));
  });

  const getSalesStatusLabel = (tt: SaleTicket) => {
    if (tt.is_sold_out) return 'Wyprzedane';
    if (tt.is_on_sale) return null;
    const now = catalogTime(data, dataUpdatedAt);
    if (tt.sales_start) {
      const start = Date.parse(tt.sales_start);
      if (!Number.isNaN(start) && now < start) {
        return `Początek sprzedaży · ${warsawTime(new Date(start).toISOString())} (czas polski)`;
      }
    }
    if (tt.sales_end) {
      const end = Date.parse(tt.sales_end);
      if (!Number.isNaN(end) && now >= end) {
        return `Koniec sprzedaży · ${warsawTime(new Date(end).toISOString())} (czas polski)`;
      }
    }
    return 'Sprzedaż niedostępna';
  };

  if (!validEvent) return <p role="alert" className="container-page">Nieprawidłowy numer wydarzenia.</p>;
  if (!TICKET_SALES_ENABLED && (!isAuthenticated || isError)) return <SalesPaused />;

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

  const handleQuantityChange = (ticket: SaleTicket, value: number) => {
    if (!data) return;
    const limit = selectionLimit(ticket, data.remaining_capacity, items);
    setQuantities((prev) => ({
      ...prev,
      [ticket.id]: Math.max(0, Math.min(limit, Math.trunc(value) || 0)),
    }));
  };

  const handleProceed = () => {
    if (!user || !data || blocked || minimumMessage || exceedsCapacity || staleSelection || !items.length || isFetching || isError) return;
    try {
      sessionStorage.setItem(basketKey(resolvedParams.eventId, user.id), JSON.stringify({
        items, checkout_key: crypto.randomUUID(),
      }));
      router.push(`/bilety/zakup/${resolvedParams.eventId}/finalizuj`);
    } catch {
      toast.error('Nie udało się zapisać wyboru biletów. Sprawdź ustawienia pamięci przeglądarki.');
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 py-12 px-4">
      <div className="max-w-4xl mx-auto">
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-8">
          <div className="flex items-center gap-3 mb-6">
            <Ticket className="w-8 h-8 text-indigo-600" />
            <h1 className="text-3xl font-bold text-gray-900">Bilety na wydarzenie</h1>
          </div>

          {isLoading ? (
            <div className="text-gray-600">Ładowanie biletów...</div>
          ) : data && !isError ? (
            <>
              <div className="mb-6 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
                {blocked || paymentNotice(data.checkout_mode)}
              </div>

              <div className="mb-6">
                <h2 className="text-xl font-semibold text-gray-900">{data.event.title}</h2>
                <div className="mt-2 space-y-2 text-gray-600">
                  <div className="flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-indigo-500" />
                    <span>
                      {ticketStartLabel(data.event)}
                    </span>
                  </div>
                  {data.event.location && (
                    <div className="flex items-center gap-2">
                      <MapPin className="w-4 h-4 text-indigo-500" />
                      <span>
                        {data.event.location.name}, {data.event.location.city}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-4">
                {requiresTicketTerms(data) && currentTicketTerms(data.purchase_terms) && (
                  <PurchaseTerms terms={data.purchase_terms} compact />
                )}
                {data.remaining_capacity != null && (
                  <p aria-live="polite" className="text-sm text-gray-700">
                    Wybrano {count} {pluralPl(count, ['bilet', 'bilety', 'biletów'])}. Wspólny limit dla wszystkich rodzajów biletów wynosi {data.remaining_capacity}.
                  </p>
                )}
                {data.ticket_types.map((tt) => (
                  <div key={tt.id} className="border rounded-lg p-4">
                    <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                      <div className="min-w-0">
                        <div className="text-lg font-semibold text-gray-900">{tt.name}</div>
                        {tt.description && (
                          <div className="text-sm text-gray-600 mt-1">{tt.description}</div>
                        )}
                        <TicketDocumentNotice name={tt.required_document} />
                        <div aria-live="polite" className="text-sm text-gray-500 mt-1">
                          Dostępne: {tt.quantity_available} · Limit na zamówienie: {tt.max_per_order}
                        </div>
                        {!tt.is_on_sale && (
                          <div className="text-xs text-amber-700 mt-2">
                            {getSalesStatusLabel(tt)}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-4">
                        <div className="text-lg font-bold text-gray-900">{formatPln(tt.price)}</div>
                        <input
                          type="number"
                          min={0}
                          aria-label={`Liczba biletów — ${tt.name}`}
                          max={selectionLimit(tt, data.remaining_capacity, items)}
                          value={quantities[tt.id] || 0}
                          onChange={(e) => handleQuantityChange(tt, Number(e.target.value))}
                          className="w-20 border rounded-md px-2 py-1"
                          disabled={!!blocked || (!quantities[tt.id] && selectionLimit(tt, data.remaining_capacity, items) <= 0)}
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-6 flex flex-wrap gap-4 items-center justify-between">
                <div aria-live="polite">
                  <p className="text-lg font-semibold">Suma: {formatPln(total)}</p>
                  {staleSelection ? (
                    <p role="alert" className="text-sm text-amber-800">
                      Dostępność wybranych biletów się zmieniła. Sprawdź liczbę biletów lub{' '}
                      <button type="button" className="underline" onClick={() => setQuantities({})}>wyczyść wybór</button>.
                    </p>
                  ) : !blocked && exceedsCapacity && (
                    <p role="alert" className="text-sm text-amber-800">Dostępność miejsc się zmieniła. Zmniejsz liczbę biletów.</p>
                  )}
                  {!blocked && minimumMessage && <p className="text-sm text-amber-800">{minimumMessage}</p>}
                </div>
                {!blocked && (
                  <button
                    onClick={handleProceed}
                    disabled={!items.length || !!minimumMessage || exceedsCapacity || staleSelection || isFetching}
                    className="btn-primary"
                  >
                    Przejdź do podsumowania
                  </button>
                )}
              </div>
            </>
          ) : (
            <div className="text-gray-600">Nie udało się pobrać biletów.</div>
          )}

          <div className="flex gap-4 mt-6">
            <Link href={`/wydarzenia/${data?.event.slug || ''}`} className="text-indigo-600 hover:underline">
              ← Wróć do wydarzenia
            </Link>
            <Link href="/moje-bilety" className="text-indigo-600 hover:underline">
              Moje bilety
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
