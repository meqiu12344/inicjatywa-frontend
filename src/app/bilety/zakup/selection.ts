import { basketKey, latePaymentState, type ExistingPayment, type TicketBasket } from '@/lib/ticketSales';

type Selection = TicketBasket & { order_number?: string };

// W pamięci karty zostają tylko pozycje, identyfikator próby i numer zamówienia.
// Nie zapisujemy danych formularza, zgód, adresu płatności ani kodów biletów.
export function readSelection(key: string): Selection | null {
  const raw = sessionStorage.getItem(key);
  if (raw === null) return null;
  const basket: Selection = JSON.parse(raw);
  if (typeof basket?.checkout_key !== 'string' || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(basket.checkout_key)
      || (basket.attempted !== undefined && typeof basket.attempted !== 'boolean')
      || !Array.isArray(basket.items) || !basket.items.length) throw new Error('Niepoprawny zapis koszyka.');
  const ids = new Set<number>();
  for (const item of basket.items) {
    if (!Number.isSafeInteger(item?.ticket_type_id) || item.ticket_type_id < 1 || ids.has(item.ticket_type_id)
        || !Number.isFinite(item.quantity) || item.quantity <= 0 || typeof item.price !== 'string'
        || !/^\d{1,6}(?:\.\d{1,2})?$/.test(item.price)) throw new Error('Niepoprawny zapis wyboru biletów.');
    ids.add(item.ticket_type_id);
  }
  return basket;
}

export function linkAttempt(key: string, attempt: TicketBasket, number: string) {
  const current = readSelection(key);
  if (current?.attempted && current.checkout_key === attempt.checkout_key && /^TKT-[a-zA-Z0-9-]+$/.test(number)) {
    sessionStorage.setItem(key, JSON.stringify({ ...current, order_number: number }));
  }
}

// Tylko potwierdzony stan tego zamówienia kończy jego próbę. Otworzenie
// innego zamówienia, również na to samo wydarzenie, nie kasuje wyboru.
export function closeAttempt(userId: number, order: ExistingPayment & { event: { id: number } }) {
  if (latePaymentState(order) === 'open' || order.payment_pending || order.payment_review
    || !['paid', 'cancelled', 'expired', 'failed', 'refunded', 'partially_refunded'].includes(order.status)) return;
  const key = basketKey(String(order.event.id), userId);
  try {
    const current = readSelection(key);
    if (current?.attempted && current.order_number === order.order_number) sessionStorage.removeItem(key);
  } catch { /* Zablokowana pamięć nie może przesłonić wyniku płatności. */ }
}
