import { getPublicApiBaseUrl, getSiteUrl, IS_TEST_ENV } from '@/lib/env';

const site = getSiteUrl();
const api = getPublicApiBaseUrl();
const matchesBrowser = typeof window === 'undefined' || window.location.origin === site;
const local = /^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/;

// Flaga testowa nigdy nie odblokowuje produkcji. Backend osobno zatwierdza każde zamówienie.
export const TICKET_TEST_ENABLED = IS_TEST_ENV
  && process.env.NEXT_PUBLIC_TICKET_SALES_ENABLED === 'true'
  && matchesBrowser
  && ((site === 'https://test.inicjatywakatolicka.pl' && api === 'https://api-test.inicjatywakatolicka.pl')
    || (local.test(site) && local.test(api)));

const liveOrigin = process.env.NEXT_PUBLIC_APP_ENV === 'production'
  && matchesBrowser
  && !!process.env.NEXT_PUBLIC_SITE_URL
  && !!(process.env.NEXT_PUBLIC_API_BASE_URL || process.env.NEXT_PUBLIC_API_URL)
  && site === 'https://inicjatywakatolicka.pl'
  && api === 'https://api.inicjatywakatolicka.pl';

export const TICKET_LIVE_ENABLED = liveOrigin && process.env.NEXT_PUBLIC_TICKET_SALES_LIVE_ENABLED === 'true';
export const TICKET_SALES_ENABLED = TICKET_TEST_ENABLED || TICKET_LIVE_ENABLED;
// Uprawnienie do przygotowania oferty nadaje serwer, niezależnie od zgody na zakup.
export const TICKET_PILOT_ORIGIN = liveOrigin && process.env.NEXT_PUBLIC_TICKET_SALES_ENABLED !== 'true';

export type TicketEligibility = {
  can_configure_tickets?: boolean;
  stripe_required?: boolean;
  has_signups?: boolean;
  checkout_mode: TicketCatalog['checkout_mode'];
};

// Uprawnienie dotyczy konkretnego właściciela i wydarzenia. Nie otwiera zakupu.
export function canConfigureTickets(eligibility?: TicketEligibility) {
  if (!eligibility || eligibility.has_signups || eligibility.stripe_required || eligibility.can_configure_tickets !== true) return false;
  if (TICKET_TEST_ENABLED) return supportsTicketMode(eligibility.checkout_mode);
  return TICKET_PILOT_ORIGIN
    && (eligibility.checkout_mode === 'disabled' || eligibility.checkout_mode === 'stripe_live');
}
export const MIN_NEW_TICKET_PRICE = 2;
export const TICKET_SALES_DISABLED_MESSAGE = 'Zakup biletów jest tymczasowo wyłączony do czasu weryfikacji tej funkcji.';

export function supportsTicketMode(mode: TicketCatalog['checkout_mode']) {
  return mode === 'stripe_live' ? TICKET_LIVE_ENABLED
    : (mode === 'simulation' || mode === 'stripe_test') && TICKET_TEST_ENABLED;
}

export interface SaleTicket {
  id: number;
  name: string;
  description?: string;
  required_document?: string;
  price: string;
  quantity_available: number;
  max_per_order: number;
  sales_start?: string;
  sales_end?: string;
  is_on_sale: boolean;
  is_sold_out: boolean;
}

export interface TicketCatalog {
  purchase_terms?: TicketPurchaseTerms | null;
  event: {
    id: number;
    title: string;
    slug: string;
    start_date: string;
    start_time_unknown?: boolean;
    location: { name: string; city: string } | null;
  };
  ticket_types: SaleTicket[];
  remaining_capacity: number | null;
  checkout_enabled: boolean;
  checkout_message?: string;
  checkout_mode: 'simulation' | 'stripe_test' | 'stripe_live' | 'disabled';
}

export interface TicketPurchaseTerms {
  version: string;
  revision: string;
  title: string;
  starts_at: string;
  start_time_unknown?: boolean;
  ends_at?: string | null;
  end_time_unknown?: boolean;
  participation?: string;
  location?: {
    city: string; address: string; postal_code: string; region: string; country: string;
  } | null;
  items?: { id: number; name: string; description: string; required_document?: string; price: string; quantity: number }[];
  accepted_at?: string;
  refund_before: string | null;
  refund_open: boolean;
  support: string;
  sections: { heading: string; text: string }[];
  seller: {
    name: string;
    kind: 'private' | 'business';
    registration: string;
    phone: string;
    email: string;
    address: string;
    complaints_address: string;
    withdrawal: string;
  };
}

export function currentTicketTerms(terms?: TicketPurchaseTerms | null): terms is TicketPurchaseTerms {
  const seller = terms?.seller;
  return !!terms && !!seller && !!terms.version && /^[a-f0-9]{64}$/.test(terms.revision)
    && (terms.version !== 'IK-B2' || (!!terms.participation &&
      (terms.ends_at === null || Number.isFinite(offsetTime(terms.ends_at)))))
    && !!terms.title && !!terms.support && Number.isFinite(offsetTime(terms.starts_at))
    && typeof terms.refund_open === 'boolean' && (!terms.refund_open || offsetTime(terms.refund_before) > Date.now())
    && !!seller.name && !!seller.email && !!seller.address && !!seller.phone && !!seller.withdrawal
    && (seller.kind === 'private' || (seller.kind === 'business' && !!seller.registration))
    && Array.isArray(terms.sections) && terms.sections.length > 0
    && terms.sections.every(section => !!section?.heading && !!section.text);
}

export interface OrganizerPayouts {
  checkout_mode: TicketCatalog['checkout_mode'];
  connect_mode?: TicketCatalog['checkout_mode'];
  stripe_available: boolean;
  payout_account: {
    connected: boolean;
    is_ready: boolean;
    charges_enabled: boolean;
    payouts_enabled: boolean;
    details_submitted: boolean;
  } | null;
}

// Connect może działać przed zatwierdzeniem pierwszej oferty przez IK.
export function canSetUpLivePayout(data: OrganizerPayouts) {
  return TICKET_PILOT_ORIGIN && data.checkout_mode === 'disabled'
    && data.connect_mode === 'stripe_live' && data.stripe_available === true;
}

export function isPayoutPilot(data: OrganizerPayouts) {
  return !TICKET_LIVE_ENABLED && canSetUpLivePayout(data);
}

// Widok istniejącego konta nie przyznaje uprawnień do konfiguracji Stripe ani do sprzedaży.
export function payoutHistoryOnly(data: OrganizerPayouts) {
  if (data.connect_mode !== 'disabled' || data.stripe_available !== false || data.payout_account?.connected !== true) return false;
  return (TICKET_PILOT_ORIGIN && (data.checkout_mode === 'disabled' || data.checkout_mode === 'stripe_live'))
    || (TICKET_TEST_ENABLED && (data.checkout_mode === 'disabled' || data.checkout_mode === 'stripe_test'));
}

function activePayout(account: OrganizerPayouts['payout_account']) {
  return account?.connected === true && account.is_ready === true && account.details_submitted === true
    && account.charges_enabled === true && account.payouts_enabled === true;
}

// Zamknięcie formularza Connect nie wyłącza już zatwierdzonego sprzedawcy.
export function organizerStripeReady(data?: OrganizerPayouts | null): boolean {
  if (!data) return false;
  if (TICKET_LIVE_ENABLED && data.checkout_mode === 'stripe_live' && data.connect_mode === 'disabled'
    && data.stripe_available === false) return activePayout(data.payout_account);
  const state = payoutState(data);
  return state === 'simulation' || state === 'ready';
}

export function payoutState(data: OrganizerPayouts) {
  if (data.checkout_mode === 'simulation') return TICKET_TEST_ENABLED ? 'simulation' : 'disabled';
  if (!canSetUpLivePayout(data) && (!supportsTicketMode(data.checkout_mode)
    || (data.connect_mode !== undefined && data.connect_mode !== data.checkout_mode))) return 'disabled';
  if (data.stripe_available !== true) return 'disabled';
  if (!data.payout_account?.connected) return 'new';
  if (activePayout(data.payout_account)) return 'ready';
  return data.payout_account.details_submitted ? 'pending' : 'incomplete';
}

export function connectDestination(data: OrganizerPayouts, url: unknown) {
  const state = payoutState(data);
  if (state !== 'new' && state !== 'incomplete' && state !== 'pending') return null;
  if (typeof url !== 'string' || !/^https:\/\/(?:connect|accounts)\.stripe\.com\/(?!\/)/.test(url)
    || /[\\\s]/.test(url)) return null;
  if ((data.checkout_mode === 'stripe_live' || data.connect_mode === 'stripe_live')
    && /(?:^|\/)test(?:_|[/?#]|$)/i.test(url)) return null;
  return url;
}

export function connectErrorMessage(code: unknown) {
  switch (code) {
    case 'stripe_platform_setup_required':
      return 'Administrator platformy musi dokończyć konfigurację Stripe Connect. Skontaktuj się z nim przed kolejną próbą.';
    case 'stripe_access_denied':
      return 'Platforma nie ma wymaganych uprawnień w Stripe. Poproś administratora o sprawdzenie uprawnień Stripe Connect.';
    default:
      return 'Nie udało się otworzyć formularza Stripe. Spróbuj ponownie lub skontaktuj się z administratorem platformy.';
  }
}

// Te same ograniczenia co w TicketCheckoutSerializer i TicketSelectionItemSerializer.
const MAX_TICKET_TYPES = 50;
export const MAX_PER_TICKET_TYPE = 50;
const MAX_ORDER_CENTS = 99_999_999;

export function ticketLimit(ticket: SaleTicket) {
  const price = cents(ticket.price);
  return ticket.is_on_sale && !ticket.is_sold_out && price >= 50 && price <= MAX_ORDER_CENTS
    && Number.isSafeInteger(ticket.max_per_order) && Number.isSafeInteger(ticket.quantity_available)
    ? Math.max(0, Math.min(ticket.max_per_order, ticket.quantity_available, MAX_PER_TICKET_TYPE))
    : 0;
}

// Poszczególne typy mogą korzystać z tej samej puli miejsc.
export function selectionLimit(ticket: SaleTicket, capacity: TicketCatalog['remaining_capacity'], items: TicketBasket['items']) {
  const limit = ticketLimit(ticket);
  if (!limit) return 0;
  const others = items.filter(item => item.ticket_type_id !== ticket.id);
  if (others.length >= MAX_TICKET_TYPES) return 0;
  const seats = capacity == null ? limit : capacity - others.reduce((sum, item) => sum + item.quantity, 0);
  const budget = MAX_ORDER_CENTS - basketTotalCents(others);
  return Math.max(0, Math.min(limit, seats, Math.floor(budget / cents(ticket.price))));
}

export function checkoutBlock(catalog: TicketCatalog, verified: boolean) {
  if (!TICKET_SALES_ENABLED) return TICKET_SALES_DISABLED_MESSAGE;
  if (!verified) return 'Potwierdź adres e-mail na swoim koncie przed zakupem biletów.';
  if (catalog.checkout_enabled !== true || catalog.checkout_message || !supportsTicketMode(catalog.checkout_mode) || catalog.remaining_capacity === 0
    || !catalog.ticket_types.some(ticket => ticketLimit(ticket) > 0)) {
    return catalog.checkout_message || 'Sprzedaż biletów na to wydarzenie nie jest teraz dostępna.';
  }
  return null;
}

export function paymentNotice(mode: TicketCatalog['checkout_mode']) {
  if (mode === 'stripe_live') return 'Płatność obsługuje Stripe. Po jej potwierdzeniu bilet znajdziesz w sekcji „Moje bilety”.';
  return mode === 'simulation'
    ? 'Symulacja zakupu. Nie pobierzemy pieniędzy ani danych karty.'
    : 'Testowa płatność Stripe. Użyj wyłącznie testowych danych karty.';
}

export interface TicketBasket {
  checkout_key: string;
  attempted?: boolean;
  items: { ticket_type_id: number; quantity: number; price: string }[];
}

function cents(price: string) {
  return /^\d{1,6}(?:\.\d{1,2})?$/.test(price) ? Math.round(Number(price) * 100) : NaN;
}

function basketTotalCents(items: TicketBasket['items']) {
  return items.reduce((sum, item) => sum + item.quantity * cents(item.price), 0);
}

export function basketTotal(items: TicketBasket['items']) {
  return basketTotalCents(items) / 100;
}

export function checkoutQuote(basket: TicketBasket) {
  return {
    checkout_key: basket.checkout_key,
    expected_total_cents: basketTotalCents(basket.items),
    items: basket.items.map(({ ticket_type_id, quantity, price }) => ({
      ticket_type_id, quantity, expected_unit_price_cents: cents(price),
    })),
  };
}

export function minimumOrderMessage(mode: TicketCatalog['checkout_mode'], total: number) {
  return (mode === 'stripe_test' || mode === 'stripe_live') && total < 2
    ? 'Minimalna wartość zamówienia przy płatności Stripe wynosi 2 zł.'
    : null;
}

export function basketKey(eventId: string, userId: number) {
  return `ticketSelections:${userId}:${eventId}`;
}

export function basketProblem(items: TicketBasket['items'], catalog: TicketCatalog) {
  if (!Array.isArray(items) || !items.length) return 'Wybierz przynajmniej jeden bilet.';
  if (items.length > MAX_TICKET_TYPES) return 'Jedno zamówienie może obejmować maksymalnie 50 rodzajów biletów. Zmniejsz liczbę wybranych rodzajów.';
  const seen = new Set<number>();
  let count = 0;
  for (const item of items) {
    const ticket = catalog.ticket_types.find(type => type.id === item?.ticket_type_id);
    if (!ticket || !Number.isSafeInteger(ticket.id) || ticket.id < 1 || seen.has(ticket.id)) return 'Wybierz ponownie dostępne rodzaje biletów.';
    seen.add(ticket.id);
    if (ticket.price !== item.price) return 'Cena biletu się zmieniła. Wybierz bilety ponownie.';
    if (!Number.isSafeInteger(item.quantity) || item.quantity <= 0) return 'Podaj liczbę biletów w pełnych sztukach.';
    const limit = ticketLimit(ticket);
    if (limit === 0) return 'Wybrany bilet jest niedostępny. Zmień wybór biletów.';
    if (item.quantity > limit) return `Zmniejsz liczbę biletów „${ticket.name}”. Dostępny limit na zamówienie wynosi ${limit}.`;
    count += item.quantity;
  }
  if (catalog.remaining_capacity != null && count > catalog.remaining_capacity) {
    return 'Wybrano więcej biletów niż jest wolnych miejsc. Zmniejsz liczbę biletów.';
  }
  const total = basketTotalCents(items);
  if (total > MAX_ORDER_CENTS) return 'Wartość zamówienia nie może przekraczać 999 999,99 zł. Zmniejsz liczbę biletów.';
  return minimumOrderMessage(catalog.checkout_mode, total / 100);
}

export function validBasket(basket: TicketBasket | null, catalog: TicketCatalog): basket is TicketBasket {
  return !!basket?.checkout_key && !basketProblem(basket.items, catalog);
}

export function checkoutDestination(mode: TicketCatalog['checkout_mode'], order: string, url: string) {
  return supportsTicketMode(mode) ? checkedDestination(mode, order, url) : null;
}

export function recoverCheckout(basket: TicketBasket, reply: {
  action?: string; checkout_key?: string; order_number?: string;
  checkout_mode?: TicketCatalog['checkout_mode']; checkout_url?: string;
} | null) {
  if (reply?.action === 'same_key' && !reply.order_number) {
    return { kind: 'confirm', basket: { items: basket.items, checkout_key: basket.checkout_key } } as const;
  }
  if (reply?.action === 'retry' && !reply.order_number && reply.checkout_key &&
      /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(reply.checkout_key) &&
      reply.checkout_key !== basket.checkout_key) {
    return { kind: 'confirm', basket: { items: basket.items, checkout_key: reply.checkout_key } } as const;
  }
  const number = reply?.order_number;
  if (number && /^TKT-[a-zA-Z0-9-]+$/.test(number)) {
    if (reply?.action === 'order') return { kind: 'order', url: `/bilety/zamowienie/${number}` } as const;
    if (reply?.action === 'resume' && reply.checkout_mode && reply.checkout_url) {
      const url = checkoutDestination(reply.checkout_mode, number, reply.checkout_url);
      if (url) return { kind: 'resume', url } as const;
    }
  }
  return { kind: 'wait' } as const;
}

function checkedDestination(mode: TicketCatalog['checkout_mode'], order: string, url: string) {
  if (typeof order !== 'string' || !/^TKT-[a-zA-Z0-9-]+$/.test(order)) return null;
  if (mode === 'simulation') {
    return url === `/bilety/zakup/symulacja?order_number=${order}` ? url : null;
  }
  // Zachowaj pełny fragment sesji Stripe, ale wymagaj właściwego trybu płatności i hosta.
  if (typeof url !== 'string' || /[\\\s]/.test(url)) return null;
  const session = /^https:\/\/checkout\.stripe\.com\/[cg]\/pay\/cs_(test|live)_[a-zA-Z0-9]+(?:[?#].*)?$/.exec(url);
  return session?.[1] === (mode === 'stripe_live' ? 'live' : 'test') ? url : null;
}

export interface LatePayment {
  late_payment_review?: boolean;
  late_payment_resolved?: boolean;
  late_payment_reported_at?: string | null;
}

// Rezerwacja może wygasnąć przed potwierdzeniem wpłaty. Status rozliczenia ma wtedy pierwszeństwo.
export function latePaymentState(order?: LatePayment) {
  if (order?.late_payment_review) return 'open';
  return order?.late_payment_resolved ? 'resolved' : null;
}

export interface ExistingPayment extends LatePayment, RefundInfo {
  order_number: string;
  reservation_email?: string;
  delivery_email?: string;
  email_changed?: boolean;
  status: string;
  checkout_mode: TicketCatalog['checkout_mode'];
  expires_at: string | null;
  can_resume: boolean;
  can_cancel: boolean;
  payment_pending?: boolean;
  payment_review?: boolean;
}

export function offsetTime(value: string | null | undefined) {
  return value && /(?:Z|[+-]\d\d:\d\d)$/.test(value) ? Date.parse(value) : NaN;
}

export function warsawTime(value: string | null | undefined) {
  const timestamp = offsetTime(value);
  return Number.isFinite(timestamp)
    ? new Intl.DateTimeFormat('pl-PL', { timeZone: 'Europe/Warsaw', dateStyle: 'medium', timeStyle: 'short' }).format(timestamp)
    : null;
}

// Dotyczy wyłącznie powrotu do istniejącej sesji zatwierdzonej ponownie przez serwer.
export function canResumePayment(order: ExistingPayment) {
  return !latePaymentState(order) && !order.email_changed && order.status === 'pending' && order.can_resume === true
    && !order.payment_pending && !order.payment_review && offsetTime(order.expires_at) > Date.now()
    && (order.checkout_mode === 'stripe_live' ? liveOrigin : supportsTicketMode(order.checkout_mode));
}

export function resumeDestination(order: ExistingPayment, session: {
  order_number: string; checkout_mode: ExistingPayment['checkout_mode']; checkout_url: string;
}) {
  if (!canResumePayment(order) || session?.order_number !== order.order_number
    || session.checkout_mode !== order.checkout_mode) return null;
  return checkedDestination(session.checkout_mode, session.order_number, session.checkout_url);
}

export function isAwaitingPayment(status?: string) {
  return status === 'pending' || status === 'processing';
}

export interface RefundInfo {
  refund_summary?: {
    status: 'none' | 'processing' | 'partial' | 'completed' | 'failed' | 'review';
    amount_cents: number;
    pending_cents: number;
  } | null;
}

export function refundState(value?: RefundInfo & { status: string; tickets?: { status: string }[] }) {
  if (value?.refund_summary === null) return null;
  const state = value?.refund_summary?.status;
  if (state && state !== 'none') return state;
  if (isRefundPending(value)) return 'processing';
  if (value?.status === 'refunded') return 'completed';
  if (value?.status === 'partially_refunded') return 'partial';
  return null;
}

export function isRefundPending(value?: RefundInfo & { status: string; tickets?: { status: string }[] }) {
  // Zamówienie pozostaje opłacone do czasu potwierdzenia zwrotu przez Stripe.
  return value?.refund_summary?.status === 'processing' || value?.status === 'refund_pending'
    || value?.tickets?.some(ticket => ticket.status === 'refund_pending') === true;
}

export const DISPUTE_HOLD_MESSAGE = 'Wejście wstrzymane. Skontaktuj się z obsługą.';

export function hasDisputeHold(order?: { tickets?: { status: string }[] }) {
  return order?.tickets?.some(ticket => ticket.status === 'dispute_hold') === true;
}

export function ticketQrPayload(ticket?: { status: string; order_status?: string; qr_code?: string | null }) {
  if (ticket?.status !== 'valid' || (ticket.order_status && ticket.order_status !== 'paid')) return null;
  // Brak danych QR z API nie pozwala zastąpić ich numerem biletu.
  return typeof ticket.qr_code === 'string' && ticket.qr_code.trim() ? ticket.qr_code : null;
}

export interface RefundEligibility extends RefundInfo {
  can_refund: boolean;
  refund_deadline: string | null;
}

export function canRefundOrder(order: RefundEligibility & { status: string; tickets?: { status: string }[] }) {
  const refund = refundState(order);
  return (!refund || refund === 'failed') && order.status === 'paid' && order.can_refund === true && offsetTime(order.refund_deadline) > Date.now()
    && (!order.tickets || (order.tickets.length > 0 && order.tickets.every(ticket => ticket.status === 'valid')));
}
