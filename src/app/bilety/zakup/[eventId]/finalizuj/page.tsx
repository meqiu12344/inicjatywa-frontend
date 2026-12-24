'use client';

import { TicketDocumentNotice } from '@/app/bilety/TicketDocument';

import { useEffect, useState, use } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTicketCatalog } from '../../../useTicketCatalog';
import { isAxiosError } from 'axios';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { CreditCard } from 'lucide-react';
import { apiClient, getErrorMessage } from '@/lib/api/client';
import { useAuthStore, useHydration } from '@/stores/authStore';
import { formatPln } from '@/lib/utils/polish';
import {
  basketKey, basketProblem, basketTotal, checkoutBlock, checkoutDestination, checkoutQuote, paymentNotice, validBasket,
  currentTicketTerms, requiresTicketTerms, recoverCheckout, TICKET_SALES_ENABLED, type TicketBasket,
} from '@/lib/ticketSales';
import { SalesPaused } from '../../SalesPaused';
import { ticketStartLabel } from '@/lib/ticketTime';
import { PurchaseTerms } from '../../../PurchaseTerms';
import { useTicketDeadlines } from '../../../useTicketDeadlines';
import { linkAttempt, readSelection } from '../../selection';

interface Props {
  params: Promise<{ eventId: string }>;
}

export default function CheckoutPage({ params }: Props) {
  if (!TICKET_SALES_ENABLED) return <SalesPaused />;
  return <CheckoutForm params={params} />;
}

function CheckoutForm({ params }: Props) {
  const resolvedParams = use(params);
  const validEvent = /^[1-9][0-9]*$/.test(resolvedParams.eventId);
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user, profile, isAuthenticated } = useAuthStore();
  const hydrated = useHydration();
  const [basket, setBasket] = useState<TicketBasket | null>(null);
  const [basketOwner, setBasketOwner] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    first_name: user?.first_name || '',
    last_name: user?.last_name || '',
    phone: '',
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [priceChanged, setPriceChanged] = useState(false);
  const [acceptedKey, setAcceptedKey] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [redirected, setRedirected] = useState(false);

  // Redirect if not authenticated - but wait until user state is loaded
  useEffect(() => {
    if (validEvent && hydrated && !isAuthenticated && !redirected) {
      setRedirected(true);
      router.push(`/logowanie?redirect=/bilety/zakup/${resolvedParams.eventId}/finalizuj`);
    }
  }, [validEvent, hydrated, isAuthenticated, redirected, router, resolvedParams.eventId]);

  useEffect(() => {
    if (user) {
      setFormData((prev) => ({
        ...prev,
        first_name: user.first_name || prev.first_name,
        last_name: user.last_name || prev.last_name,
      }));
    }
  }, [user]);

  const { data, isFetching, isError } = useTicketCatalog(
    Number(resolvedParams.eventId), validEvent && hydrated && isAuthenticated && !isSubmitting && !priceChanged,
  );

  const selectionUrl = `/bilety/zakup/${resolvedParams.eventId}`;
  const storageKey = validEvent && user && basketKey(resolvedParams.eventId, user.id);
  useEffect(() => {
    if (!hydrated || !isAuthenticated || !storageKey) return;
    try {
      const stored = readSelection(storageKey);
      if (stored) {
        setBasketOwner(storageKey);
        setBasket(stored);
        return;
      }
    } catch {
      // Użytkownik może mieć wyłączoną pamięć sesji lub nieaktualny koszyk.
    }
    router.replace(selectionUrl);
  }, [hydrated, isAuthenticated, storageKey, router, selectionUrl]);

  useEffect(() => {
    // Po powrocie przyciskiem „Wstecz” przeglądarka może przywrócić formularz
    // w stanie przekierowania. Odczytaj bieżące konto i zapisaną próbę od nowa.
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload();
    };
    window.addEventListener('pageshow', restore);
    return () => window.removeEventListener('pageshow', restore);
  }, []);

  const problem = data && basket && basketProblem(basket.items, data);
  const items = data && basket?.checkout_key && !problem ? basket.items : [];
  const stalePrice = !!data && Array.isArray(basket?.items) && basket.items.some(item => {
    const ticket = data.ticket_types.find(tt => tt.id === item?.ticket_type_id);
    return ticket && ticket.price !== item.price;
  });
  const termsRequired = requiresTicketTerms(data);
  const terms = termsRequired ? data?.purchase_terms : null;
  useTicketDeadlines(terms?.refund_before);
  const termsKey = currentTicketTerms(terms) && storageKey && basket && items.length
    ? JSON.stringify([storageKey, basket.checkout_key, terms.revision]) : null;
  const accepted = !!termsKey && acceptedKey === termsKey;
  useEffect(() => {
    setAcceptedKey(null);
  }, [termsKey]);
  const windowExpired = terms?.refund_open && !termsKey && items.length > 0 && !!storageKey;
  useEffect(() => {
    if (windowExpired) {
      void queryClient.invalidateQueries({ queryKey: ['ticket-catalog', Number(resolvedParams.eventId)] });
    }
  }, [windowExpired, queryClient, resolvedParams.eventId]);
  const total = basketTotal(items);
  const blocked = data && (checkoutBlock(data, profile?.email_verified === true) || problem);

  if (!validEvent) return <p role="alert" className="container-page">Nieprawidłowy numer wydarzenia.</p>;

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
  if (!isAuthenticated || !storageKey || basketOwner !== storageKey) {
    return null;
  }

  const checkAttempt = async () => {
    if (!basket?.attempted || isSubmitting) return;
    setIsSubmitting(true);
    setErrorMessage(null);
    try {
      const { data: reply } = await apiClient.post(`/tickets/event/${resolvedParams.eventId}/checkout/recover/`, {
        checkout_key: basket.checkout_key,
      });
      if (useAuthStore.getState().user?.id !== user?.id) return;
      const next = recoverCheckout(basket, reply);
      if (next.kind === 'resume' || next.kind === 'order') linkAttempt(storageKey, basket, reply.order_number);
      if (next.kind === 'resume') {
        window.location.assign(next.url);
        return;
      }
      if (next.kind === 'order') {
        router.replace(next.url);
        return;
      }
      if (next.kind === 'wait') {
        setErrorMessage('Nie znamy jeszcze wyniku płatności. Nie płać ponownie. Sprawdź stan za chwilę lub otwórz „Moje bilety”.');
        return;
      }
      if (readSelection(storageKey)?.checkout_key !== basket.checkout_key) {
        router.replace(selectionUrl);
        return;
      }
      sessionStorage.setItem(storageKey, JSON.stringify(next.basket));
      setAcceptedKey(null);
      setBasket(next.basket);
      setNotice('Możesz ponowić próbę. Sprawdź aktualne dane zamówienia przed płatnością.');
      await queryClient.invalidateQueries({ queryKey: ['ticket-catalog', Number(resolvedParams.eventId)] });
    } catch {
      setErrorMessage('Nie udało się potwierdzić stanu zamówienia. Sprawdź połączenie i spróbuj ponownie.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !data || blocked || priceChanged || !validBasket(basket, data) || isFetching || isError || isSubmitting) return;
    if (basket.attempted || (termsRequired && (!accepted || !currentTicketTerms(terms)))) return;
    // Znacznik zapisujemy przed wysłaniem. Odświeżenie karty po utracie
    // odpowiedzi musi prowadzić do sprawdzenia tej samej próby.
    const attempt = { ...basket, attempted: true };
    try {
      const saved = readSelection(storageKey);
      if (!saved || saved.attempted || saved.checkout_key !== basket.checkout_key
          || JSON.stringify(saved.items) !== JSON.stringify(basket.items)) {
        router.replace(selectionUrl);
        return;
      }
      sessionStorage.setItem(storageKey, JSON.stringify(attempt));
    } catch {
      setErrorMessage('Nie udało się zapisać próby zakupu. Sprawdź ustawienia pamięci przeglądarki.');
      return;
    }
    setNotice(null);
    setIsSubmitting(true);
    setErrorMessage(null);
    try {
      const response = await apiClient.post(`/tickets/event/${resolvedParams.eventId}/checkout/`, {
        ...formData,
        email: user.email,
        ...checkoutQuote(basket),
        ...(termsRequired && terms && accepted ? { accept_terms: true, terms_revision: terms.revision } : {}),
      });
      const { order_number, checkout_url } = response.data;
      if (useAuthStore.getState().user?.id !== user.id) {
        setIsSubmitting(false);
        return;
      }
      const destination = checkoutDestination(data.checkout_mode, order_number, checkout_url);
      if (!destination) {
        setBasket(attempt);
        setErrorMessage('Nie udało się potwierdzić adresu płatności. Sprawdź zamówienie w sekcji „Moje bilety”.');
        setIsSubmitting(false);
        return;
      }
      linkAttempt(storageKey, attempt, order_number);
      window.location.assign(destination);
    } catch (error) {
      setBasket(attempt);
      if (isAxiosError(error) && error.response?.status === 409 && error.response.data?.code === 'terms_changed') {
        setAcceptedKey(null);
        setErrorMessage(error.response.data.message || 'Sprawdź ponownie warunki zakupu.');
        setIsSubmitting(false);
        void queryClient.invalidateQueries({ queryKey: ['ticket-catalog', Number(resolvedParams.eventId)] });
        return;
      }
      if (isAxiosError(error) && error.response?.status === 409 && error.response.data?.code === 'price_changed') {
        setPriceChanged(true);
        setBasket(null);
        setIsSubmitting(false);
        try {
          if (storageKey) sessionStorage.removeItem(storageKey);
        } catch {
          // Ponowny wybór biletów zastąpi poprzedni koszyk i utworzy nowy klucz.
        }
        void queryClient.invalidateQueries({ queryKey: ['ticket-catalog', Number(resolvedParams.eventId)] });
        return;
      }
      setErrorMessage(getErrorMessage(error, 'Nie udało się rozpocząć płatności. Sprawdź dostępność biletów.'));
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 py-12 px-4">
      <div className="max-w-4xl mx-auto">
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4 sm:p-8">
          <div className="flex items-center gap-3 mb-6">
            <CreditCard className="w-8 h-8 text-indigo-600" />
            <h1 className="text-3xl font-bold text-gray-900">Finalizacja zakupu</h1>
          </div>

          {data && (
            <div className="mb-6">
              <div className="text-lg font-semibold text-gray-900">{data.event.title}</div>
              <p className="text-sm text-slate-600">{ticketStartLabel(data.event)}</p>
            </div>
          )}

          {notice && <p role="status" className="mb-4 rounded-lg bg-sky-50 p-4 text-sky-900">{notice}</p>}
          {basket?.attempted ? (
            <section className="space-y-4 rounded-xl border border-amber-200 bg-amber-50 p-5 text-amber-950">
              <h2 className="text-lg font-semibold">Sprawdź poprzednią próbę zakupu</h2>
              {errorMessage && <p role="alert">{errorMessage}</p>}
              <p>Jeśli płatność jest otwarta, wrócisz do niej. Sprawdzenie nie utworzy kolejnego zamówienia.</p>
              <button type="button" className="btn-primary whitespace-normal" disabled={isSubmitting} onClick={checkAttempt}>
                {isSubmitting ? 'Sprawdzanie…' : 'Sprawdź i wznów płatność'}
              </button>
            </section>
          ) : priceChanged || stalePrice ? (
            <div className="space-y-4">
              <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-amber-900">
                Cena biletu się zmieniła. Wybierz bilety ponownie i sprawdź nową kwotę przed płatnością.
              </p>
              <Link href={selectionUrl} replace className="btn-primary">Sprawdź aktualne ceny</Link>
            </div>
          ) : isError ? (
            <p role="alert">Nie udało się sprawdzić dostępności biletów.</p>
          ) : !data || !basket ? (
            <p role="status">Sprawdzamy wybór biletów…</p>
          ) : blocked || !items.length ? (
            <p role="alert">{blocked || 'Cena lub dostępność biletów zmieniła się. Wybierz bilety ponownie.'}</p>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-6">
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                {paymentNotice(data.checkout_mode)}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <label>
                  Adres e-mail do wysyłki potwierdzenia
                  <input type="email" autoComplete="email" value={user?.email || ''} readOnly className="input bg-slate-100" />
                </label>
                <label>
                  Telefon (opcjonalnie)
                  <input type="tel" maxLength={20} autoComplete="tel" value={formData.phone}
                    onChange={e => setFormData({ ...formData, phone: e.target.value })} className="input" />
                </label>
                <label>
                  Imię
                  <input maxLength={100} autoComplete="given-name" value={formData.first_name} required
                    onChange={e => setFormData({ ...formData, first_name: e.target.value })} className="input" />
                </label>
                <label>
                  Nazwisko
                  <input maxLength={100} autoComplete="family-name" value={formData.last_name} required
                    onChange={e => setFormData({ ...formData, last_name: e.target.value })} className="input" />
                </label>
              </div>

              {termsRequired && (terms && termsKey
                ? <PurchaseTerms terms={terms} />
                : <p role="alert" className="text-sm text-red-700">
                    {isFetching ? 'Sprawdzamy warunki zakupu…' : 'Nie udało się potwierdzić aktualnych warunków zakupu. Odśwież stronę.'}
                  </p>)}

              <div className="border rounded-lg p-4">
                <div className="font-semibold text-gray-900 mb-2">Podsumowanie</div>
                <ul className="space-y-2 text-sm text-gray-700">
                  {items.map((item) => {
                    const tt = data?.ticket_types.find((t) => t.id === item.ticket_type_id);
                    if (!tt) return null;
                    return (
                      <li key={tt.id} className="flex justify-between gap-3">
                        <div className="min-w-0 [overflow-wrap:anywhere]">
                          <span>{tt.name} × {item.quantity}</span>
                          {tt.description && <p className="whitespace-pre-line text-sm text-slate-600">{tt.description}</p>}
                          <TicketDocumentNotice name={tt.required_document} />
                        </div>
                        <span className="shrink-0">{formatPln(item.quantity * parseFloat(tt.price))}</span>
                      </li>
                    );
                  })}
                </ul>
                <div className="mt-4 font-semibold text-gray-900">Razem: {formatPln(total)}</div>
              </div>

              {termsRequired && termsKey && terms && (
                <label className="flex items-start gap-3 text-sm leading-6 text-slate-800">
                  <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-indigo-700" required checked={accepted}
                    onChange={event => {
                      setAcceptedKey(event.target.checked ? termsKey : null);
                      setErrorMessage(null);
                    }} />
                  <span>Akceptuję warunki zakupu biletów w wersji {terms.version} u sprzedawcy {terms.seller.name}, w tym podane zasady zwrotu.</span>
                </label>
              )}

              {errorMessage && (
                <div role="alert" className="text-red-600 text-sm">{errorMessage}</div>
              )}

              <button
                type="submit"
                disabled={isSubmitting || isFetching || !user?.email || (termsRequired && !accepted)}
                className="btn-primary w-full sm:w-auto whitespace-normal"
              >
                {isSubmitting ? 'Przekierowanie…' : data.checkout_mode === 'simulation'
                  ? 'Przejdź do symulacji płatności' : data.checkout_mode === 'stripe_test'
                    ? 'Przejdź do płatności testowej Stripe' : `Kupuję i płacę ${formatPln(total)}`}
              </button>
            </form>
          )}

          <div className="flex flex-wrap gap-4 mt-6">
            {!basket?.attempted && !priceChanged && !stalePrice && <Link href={selectionUrl} className="text-indigo-600 hover:underline">← Wróć do wyboru biletów</Link>}
            <Link href="/moje-bilety" className="text-indigo-600 hover:underline">
              Moje bilety
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
