import {
  canConfigureTickets, canSetUpLivePayout, organizerStripeReady, payoutHistoryOnly, payoutState, supportsTicketMode,
  TICKET_LIVE_ENABLED, TICKET_TEST_ENABLED, type OrganizerPayouts, type TicketCatalog,
} from '@/lib/ticketSales';

export interface GuideEvent {
  id: number;
  platform: boolean;
  published: boolean;
  single_date: boolean;
  in_time: boolean;
  has_signups: boolean;
  can_configure_tickets: boolean;
  stripe_required?: boolean;
  ticket_types: number;
  visible_types: number;
  available: number;
  seller_approved: boolean;
  checkout_enabled: boolean;
  checkout_mode: TicketCatalog['checkout_mode'];
  checkout_message: string;
}

export interface GuideData extends OrganizerPayouts {
  email_verified: boolean;
  organizer_approved: boolean;
  event: GuideEvent | null;
}

type State = 'done' | 'todo' | 'waiting' | 'locked';
export type Step = {
  title: string;
  state: State;
  detail: string;
  action?: { label: string; href: string };
};

export const centerPath = '/bilety/organizator/centrum';
export const support = 'media@inicjatywakatolicka.pl';
const profile = { href: '/profil', label: 'Otwórz profil' };
const add = { href: '/wydarzenia/dodaj', label: 'Dodaj wydarzenie' };
function contact(event: GuideEvent, approval: boolean) {
  const subject = (approval ? 'Weryfikacja sprzedawcy' : 'Sprzedaż biletów') + ' • wydarzenie nr ' + event.id;
  return { label: 'Napisz do IK', href: 'mailto:' + support + '?subject=' + encodeURIComponent(subject) };
}

function accountStep(data: GuideData): Step {
  const title = 'Konto organizatora';
  if (!data.email_verified) return { title, state: 'todo', detail: 'Potwierdź swój adres e-mail za pomocą linku z wiadomości IK. Następnie odśwież postęp.', action: profile };
  if (!data.organizer_approved) return { title, state: 'todo', detail: 'Złóż wniosek o konto organizatora. Jeśli już go wysłano, sprawdź status w profilu.', action: { label: 'Konto organizatora', href: '/zostan-organizatorem' } };
  return { title, state: 'done', detail: 'IK zatwierdziła konto organizatora. Adres e-mail jest potwierdzony.', action: profile };
}

function stripeStep(data: GuideData, account: Step): Step {
  const title = 'Płatności i wypłaty Stripe';
  const state = payoutState(data);
  const href = '/bilety/organizator/wyplaty' + (data.event ? '?event=' + data.event.id : '');
  if (account.state !== 'done') return { title, state: 'locked', detail: 'Najpierw potwierdź konto organizatora i adres e-mail.' };
  if (state === 'simulation') return { title, state: 'done', detail: 'W symulacji konto Stripe nie jest wymagane.' };
  if (state === 'disabled') {
    const action = payoutHistoryOnly(data) ? { label: 'Historia rozliczeń', href } : undefined;
    if (organizerStripeReady(data)) {
      return { title, state: 'done', detail: 'Płatności i wypłaty są aktywne na koncie Stripe.', action };
    }
    if (action) return { title, state: 'locked', detail: 'Konfiguracja Stripe jest zamknięta. Nadal możesz sprawdzić stan konta i rozliczenia.', action };
    return { title, state: 'locked', detail: TICKET_TEST_ENABLED || TICKET_LIVE_ENABLED
      ? 'Połączenie ze Stripe jest chwilowo niedostępne. Odśwież postęp lub skontaktuj się z IK.'
      : 'Sprzedaż przez IK wymaga konta Stripe z aktywnymi płatnościami i wypłatami. Konfiguracja jest dostępna na zaproszenie IK.' };
  }
  if (state === 'ready') return { title, state: 'done', detail: 'Płatności i wypłaty są aktywne na koncie Stripe.', action: { label: 'Panel wypłat', href } };
  if (state === 'pending') return { title, state: 'waiting', detail: 'Stripe sprawdza dane. Otwórz panel wypłat i kliknij „Odśwież status”.', action: { label: 'Sprawdź status', href } };
  return { title, state: 'todo', detail: state === 'new'
    ? 'Do sprzedaży przez IK potrzebujesz konta Stripe. W panelu wypłat wybierz „Połącz konto Stripe” i załóż konto organizatora.'
    : 'W panelu wypłat wybierz „Kontynuuj w Stripe” i uzupełnij brakujące informacje.',
    action: { label: 'Otwórz panel wypłat', href } };
}

function eventStep(e: GuideEvent | null, editable: boolean, pending: boolean, stripeReady: boolean): Step {
  const title = 'Wydarzenie i termin';
  if (!e) return {
    title, state: 'todo', action: add,
    detail: 'Dodaj wydarzenie z jednym przyszłym terminem.' + (stripeReady
      ? ' W kroku „Uczestnicy” wybierz „Bilety przez naszą platformę” i podaj ceny oraz liczbę biletów.'
      : TICKET_LIVE_ENABLED ? ' Aby od razu dodać bilety, najpierw połącz konto Stripe i aktywuj płatności oraz wypłaty.' : ''),
  };
  const action = { label: 'Edytuj wydarzenie', href: '/moje-wydarzenia/' + e.id + '/edytuj' };
  if (!e.single_date) return { title, state: 'todo', detail: 'Sprzedaż wymaga jednego terminu. Wybierz inne wydarzenie lub dodaj wydarzenie bez cyklu.', action: add };
  if (!e.in_time) return { title, state: 'todo', detail: 'Minął termin przyjmowania nowych zamówień. Wybierz inne wydarzenie lub dodaj nowy termin.', action: add };
  if (!e.platform && e.has_signups) return { title, state: 'waiting', detail: 'Wydarzenie ma już zapisy. Uzgodnij zmianę sposobu rejestracji z IK.', action: contact(e, false) };
  if (!e.platform && e.stripe_required) return { title, state: 'locked', detail: 'Gdy Stripe aktywuje płatności i wypłaty, możesz wybrać bilety przez IK w edycji wydarzenia.' };
  if (!e.platform && editable) return { title, state: 'todo', detail: 'W sekcji „Dane podstawowe” wybierz „Bilety przez platformę” i zapisz zmiany.', action };
  if (!e.published && pending) return { title, state: 'waiting', detail: 'Wydarzenie czeka na decyzję moderatora IK.' };
  if (!e.published) return { title, state: 'todo', detail: 'Sprawdź status w „Moich wydarzeniach”. Uzupełnij dane i przekaż wydarzenie do publikacji.', action: { label: 'Moje wydarzenia', href: '/moje-wydarzenia' } };
  if (!e.platform) return { title, state: 'locked', detail: TICKET_LIVE_ENABLED
    ? 'Nie możesz jeszcze zmienić sposobu sprzedaży dla tego wydarzenia. Sprawdź konto Stripe lub skontaktuj się z IK.'
    : 'Wydarzenie jest opublikowane. IK musi udostępnić dla niego sprzedaż przez portal, zanim zmienisz typ biletów.' };
  return { title, state: 'done', detail: 'Wydarzenie jest publiczne, ma jeden termin i bilety przez IK.', action };
}

function ticketStep(e: GuideEvent | null, editable: boolean): Step {
  const title = 'Rodzaje i ceny biletów';
  if (e?.stripe_required) return { title, state: 'locked', detail: 'Dodawanie biletów wymaga aktywnych płatności i wypłat w Stripe.' };
  if (!e?.platform || !e.single_date || !e.in_time) return { title, state: 'locked', detail: 'Wybierz wydarzenie z biletami przez IK i dostępnym terminem.' };
  const action = editable ? { href: '/bilety/organizator/zarzadzaj/' + e.id, label: 'Zarządzaj biletami' } : undefined;
  if (e.visible_types > 0) return { title, state: 'done', detail: 'Aktywne i widoczne rodzaje biletów: ' + e.visible_types + '. O dostępności decydują też daty sprzedaży i wolne miejsca.', action };
  if (!editable) return { title, state: 'locked', detail: 'Konfiguracja puli dla tego wydarzenia jest wyłączona.' };
  return { title, state: 'todo', detail: e.ticket_types
      ? 'Wszystkie rodzaje są ukryte lub nieaktywne. Udostępnij przynajmniej jeden i sprawdź okres sprzedaży.'
      : 'Wybierz „Dodaj typ biletu”. Podaj cenę, liczbę miejsc i limit na zamówienie. Przy uldze zaznacz „Wymaga okazania dokumentu” i podaj jego rodzaj.', action };
}

function sellerStep(e: GuideEvent | null, stripe: Step, simulation: boolean): Step {
  const title = 'Akceptacja sprzedawcy przez IK';
  if (simulation) return { title, state: 'done', detail: 'W symulacji akceptacja sprzedawcy nie jest wymagana.' };
  if (e?.platform && e.seller_approved) return { title, state: 'done', detail: 'IK zatwierdziła dane sprzedawcy dla tego wydarzenia i konta wypłat.' };
  if (!e?.platform || !e.single_date || !e.in_time || stripe.state !== 'done') return { title, state: 'locked', detail: 'Potrzebujesz wydarzenia z biletami przez IK i gotowego konta Stripe.' };
  return { title, state: 'waiting', detail: 'Poproś IK o zatwierdzenie sprzedawcy i warunków zakupu. Podaj numer wydarzenia ' + e.id + '. Przycisk otworzy wiadomość w Twojej poczcie. Wyślij ją i poczekaj na decyzję.', action: contact(e, true) };
}

export function buildGuide(data: GuideData, pending = false) {
  const e = data.event;
  const account = accountStep(data);
  const stripe = stripeStep(data, account);
  const simulation = payoutState(data) === 'simulation';
  const stripeReady = organizerStripeReady(data);
  const editable = account.state === 'done' && stripeReady && !!e && e.can_configure_tickets && canConfigureTickets(e)
    && (supportsTicketMode(data.checkout_mode) || canSetUpLivePayout(data));
  const steps: Step[] = [account, stripe, eventStep(e, editable, pending, stripeReady && supportsTicketMode(data.checkout_mode)), ticketStep(e, editable), sellerStep(e, stripe, simulation)];
  const count = steps.filter(s => s.state === 'done').length;
  const next = stripe.state === 'waiting' ? stripe : steps.find(s => s.state === 'todo') ?? steps.find(s => s.state === 'waiting')
    ?? steps.find(s => s.state === 'locked');
  const enabled = !!e && stripeReady && !e.stripe_required && count === steps.length && e.checkout_enabled === true && !e.checkout_message
    && e.available > 0 && e.checkout_mode === data.checkout_mode && supportsTicketMode(e.checkout_mode);
  return { steps, count, next, enabled, simulation };
}
