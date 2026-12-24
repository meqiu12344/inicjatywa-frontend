'use client';

import { TicketDocumentNotice } from '@/app/bilety/TicketDocument';

import { useState, useEffect, use } from 'react';
import { readSelection } from '../selection';
import { catalogTime, useTicketCatalog } from '../../useTicketCatalog';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Ticket, Calendar, MapPin } from 'lucide-react';
import { useAuthStore, useHydration } from '@/stores/authStore';
import toast from 'react-hot-toast';
import { formatPln, pluralPl } from '@/lib/utils/polish';
import {
  basketKey, basketProblem, basketTotal, checkoutBlock, MAX_PER_TICKET_TYPE, paymentNotice, selectionLimit, ticketLimit,
  currentTicketTerms, requiresTicketTerms, warsawTime, TICKET_SALES_ENABLED, type SaleTicket, type TicketBasket,
} from '@/lib/ticketSales';
import { SalesPaused } from '../SalesPaused';
import { ticketStartLabel } from '@/lib/ticketTime';
import { PurchaseTerms } from '../../PurchaseTerms';

interface Props {
  params: Promise<{ eventId: string }>;
}

export default function EventTicketsPage({ params }: Props) {
  const resolvedParams = use(params);
  const validEvent = /^[1-9][0-9]*$/.test(resolvedParams.eventId) && Number.isSafeInteger(Number(resolvedParams.eventId));
  const router = useRouter();
  const [selection, setSelection] = useState<{ key: string; basket: TicketBasket | null; error?: boolean } | null>(null);
  const [redirected, setRedirected] = useState(false);
  const { user, isAuthenticated, profile } = useAuthStore();
  const hydrated = useHydration();
  const storageKey = validEvent && hydrated && isAuthenticated && user ? basketKey(resolvedParams.eventId, user.id) : '';
  const current = storageKey && selection?.key === storageKey ? selection : null;
  const basket = current?.basket;
  useEffect(() => {
    if (!storageKey) return;
    const restore = () => {
      try {
        setSelection({ key: storageKey, basket: readSelection(storageKey) });
      } catch {
        setSelection({ key: storageKey, basket: null, error: true });
      }
    };
    restore();
    window.addEventListener('pageshow', restore);
    window.addEventListener('focus', restore);
    return () => {
      window.removeEventListener('pageshow', restore);
      window.removeEventListener('focus', restore);
    };
  }, [storageKey]);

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
  const items = basket?.items ?? [];
  const quantities = Object.fromEntries(items.map(item => [item.ticket_type_id, item.quantity]));
  const total = basketTotal(items);
  const problem = data && items.length ? basketProblem(items, data) : null;
  const count = items.reduce((sum, item) => sum + item.quantity, 0);
  // Również przy odświeżaniu katalogu nie zastępuj ceny wybranej przez kupującego.
  const staleSelection = !!data && items.some(item =>
    !data.ticket_types.some(ticket => ticket.id === item.ticket_type_id && ticket.price === item.price));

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

  const save = (next: TicketBasket['items']) => {
    if (!user || !current || current.error || basket?.attempted || !storageKey || !data || data.event.id !== Number(resolvedParams.eventId)) return false;
    try {
      // Stary widok z historii nie może nadpisać rozpoczętej płatności.
      const saved = readSelection(storageKey);
      if (saved?.attempted || saved?.checkout_key !== basket?.checkout_key) {
        setSelection({ key: storageKey, basket: saved });
        return false;
      }
      const updated = next.length ? { checkout_key: basket?.checkout_key ?? crypto.randomUUID(), items: next } : null;
      if (updated) sessionStorage.setItem(storageKey, JSON.stringify(updated));
      else sessionStorage.removeItem(storageKey);
      setSelection({ key: storageKey, basket: updated });
      return true;
    } catch {
      toast.error('Nie udało się zapisać wyboru biletów. Sprawdź ustawienia pamięci przeglądarki.');
      return false;
    }
  };

  const handleQuantityChange = (ticket: SaleTicket, value: number) => {
    // Limit sprawdzamy na całym wyborze. Nie zmniejszamy liczby biletów bez decyzji kupującego.
    const next = items.filter(item => item.ticket_type_id !== ticket.id);
    if (Number.isFinite(value) && value > 0) next.push({ ticket_type_id: ticket.id, quantity: value, price: ticket.price });
    save(next);
  };

  const handleProceed = () => {
    if (blocked || problem || staleSelection || !items.length || isFetching || isError) return;
    if (save(items)) router.push(`/bilety/zakup/${resolvedParams.eventId}/finalizuj`);
  };

  return (
    <div className="min-h-screen bg-gray-50 py-12 px-4">
      <div className="max-w-4xl mx-auto">
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-8">
          <div className="flex items-center gap-3 mb-6">
            <Ticket className="w-8 h-8 text-indigo-600" />
            <h1 className="text-3xl font-bold text-gray-900">Bilety na wydarzenie</h1>
          </div>

          {current?.error ? (
            <p role="alert">Nie udało się odczytać zapisanego wyboru. Sprawdź „Moje bilety” przed ponowieniem zakupu i ustawienia pamięci przeglądarki.</p>
          ) : basket?.attempted && TICKET_SALES_ENABLED ? (
            <section className="space-y-3 rounded-xl border border-sky-200 bg-sky-50 p-4 text-slate-800">
              <h2 className="font-semibold">Masz rozpoczętą płatność</h2>
              {data?.event.id === Number(resolvedParams.eventId) && <p>{data.event.title}</p>}
              <p>Wróć do podsumowania i wybierz „Sprawdź i wznów płatność”. Sprawdzimy tę samą próbę bez tworzenia nowego zamówienia.</p>
              <Link className="btn-primary" href={`/bilety/zakup/${resolvedParams.eventId}/finalizuj`}>Wróć do płatności</Link>
            </section>
          ) : isLoading || !current ? (
            <div className="text-gray-600">Ładowanie biletów...</div>
          ) : data && !isError && data.event.id === Number(resolvedParams.eventId) ? (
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
                          Dostępne: {tt.quantity_available} · Limit na zamówienie: {Math.min(tt.max_per_order, MAX_PER_TICKET_TYPE)}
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
                          disabled={!!blocked || (!quantities[tt.id] && ticketLimit(tt) <= 0)}
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-6 flex flex-wrap gap-4 items-center justify-between">
                <div aria-live="polite">
                  {!staleSelection && <p className="text-lg font-semibold">Suma: {formatPln(total)}</p>}
                  {staleSelection ? (
                    <p role="alert" className="text-sm text-amber-800">
                      {problem} Sprawdź aktualne ceny i dostępność lub{' '}
                      <button type="button" className="underline" onClick={() => save([])}>wyczyść wybór</button>.
                    </p>
                  ) : problem && (
                    <p role="alert" className="text-sm text-amber-800">{problem}</p>
                  )}
                </div>
                {!blocked && (
                  <button
                    onClick={handleProceed}
                    disabled={!items.length || !!problem || staleSelection || isFetching}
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
