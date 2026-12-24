import type { ClassificationField, EventType, GraphicType, LocationType, RecurrenceRule, TicketType } from '@/types';
import { buildEventEnd, buildEventStart, isEventStartInPast, needsOnlineLink, needsVenue } from '@/lib/eventUtils';
import { documentError } from '@/app/bilety/TicketDocument';
import { MIN_NEW_TICKET_PRICE } from '@/lib/ticketSales';
import { registrationUrl } from '@/lib/eventRegistration';
import { acceptsRegistration, invalidRegistrationMessage } from '@/components/events/RegistrationLinkField';

export interface EventFormData {
  title: string;
  description: string;
  registration_url: string;
  event_type: EventType;
  is_permanent: boolean;
  recurrence: RecurrenceRule;
  recurrence_weekdays: number[];
  start_date: string;
  start_time: string;
  end_date: string;
  end_time: string;
  available_from_date: string;
  available_from_time: string;
  available_to_date: string;
  available_to_time: string;
  location_address: string;
  location_city: string;
  location_postal_code: string;
  location_region: string;
  location_lat: number | null;
  location_lng: number | null;
  participant_limit: number | null;
  is_limited: boolean;
  is_fully_booked: boolean;
  ticket_price: number | null;
  ticket_url: string;
  organizer: string;
  organizer_website: string;
  location_type: LocationType;
  online_link: string;
  needs_poster: boolean;
  graphic_type: GraphicType;
  ik_card_variant: string;
  tags: string[];
  ticket_types: Partial<TicketType>[];
  make_donation: boolean;
  donation_amount: number;
  ai_poster_amount: number;
}

// Wydarzenie stałe nie ma końca, nawet jeśli pola zakończenia zostały wcześniej wypełnione.
export function formEventEnd(data: Pick<EventFormData, 'is_permanent' | 'start_date' | 'end_date' | 'end_time'>) {
  return data.is_permanent
    ? { end_date: null, end_time_unknown: false }
    : buildEventEnd(data.start_date, data.end_date, data.end_time);
}

export function validatePolishPostalCode(code: string) {
  return !code || /^\d{2}-\d{3}$/.test(code);
}

export type EventIssue = { step: number; field: string; message: string };

type Context = {
  missingPoster: boolean;
  classification: Partial<Record<ClassificationField, string>>;
  polishAddress: boolean;
  ticketAccessError?: string;
  missingDonation: boolean;
};

// Use the same checks for the step indicators, summary links and final submission.
export function eventIssues(data: EventFormData, context: Context, now = new Date()) {
  const issues: EventIssue[] = [];
  function add(step: number, field: string, message: string) {
    issues.push({ step, field, message });
  }

  if (!data.title?.trim()) add(1, 'title', 'Nazwa wydarzenia jest wymagana.');
  if (context.missingPoster) add(1, 'graphic', 'Prześlij plik plakatu albo wybierz gotową Kartę IK.');

  if (!data.start_date) add(2, 'start_date', 'Podaj datę rozpoczęcia.');
  else if (isEventStartInPast(data.start_date, data.start_time, now)) {
    add(2, 'start_date', 'Data i godzina rozpoczęcia nie mogą być w przeszłości.');
  }
  if (data.recurrence && !data.is_permanent && !data.end_date) {
    add(2, 'end_date', 'Podaj dzień ostatniego terminu wydarzenia cyklicznego.');
  } else if (data.start_date) {
    const end = formEventEnd(data).end_date;
    if (end && new Date(end) <= new Date(buildEventStart(data.start_date, data.start_time).start_date)) {
      add(2, data.end_date ? 'end_date' : 'end_time', 'Zakończenie musi być późniejsze niż początek.');
    }
  }

  for (const [field, message] of Object.entries(context.classification)) {
    if (message) add(3, 'classification-event-' + field, message);
  }

  if (needsOnlineLink(data.location_type) && !data.online_link?.trim()) {
    add(4, 'online_link', 'Podaj link do wydarzenia online.');
  }
  if (needsVenue(data.location_type)) {
    if (!data.location_city?.trim()) add(4, 'location_city', 'Podaj miasto.');
    if (context.polishAddress && !validatePolishPostalCode(data.location_postal_code)) {
      add(4, 'location_postal_code', 'Podaj kod pocztowy w formacie 00-001.');
    }
  }

  if (!data.is_limited && (!Number.isInteger(data.participant_limit) || Number(data.participant_limit) < 1)) {
    add(5, 'participant_limit', 'Podaj limit uczestników większy od zera lub wybierz brak limitu.');
  }

  if (data.event_type === 'platform') {
    if (context.ticketAccessError) add(5, 'ticket-access', context.ticketAccessError);
    else if (!data.ticket_types?.length) add(5, 'add-ticket', 'Dodaj co najmniej jeden typ biletu.');
    else data.ticket_types.forEach((ticket, i) => {
      const problem = (field: string, message: string) => add(5, `ticket_types.${i}.${field}`, `Bilet nr ${i + 1} · ${message}`);
      if (!ticket.name?.trim()) problem('name', 'Podaj nazwę biletu.');
      if (!ticket.price || !Number.isFinite(ticket.price) || ticket.price < MIN_NEW_TICKET_PRICE) {
        problem('price', `Podaj cenę co najmniej ${MIN_NEW_TICKET_PRICE} zł.`);
      } else if (ticket.price > 999999.99 || !/^\d+(?:\.\d{1,2})?$/.test(String(ticket.price))) {
        problem('price', 'Podaj cenę do 999 999,99 zł z dokładnością do grosza.');
      }
      if (!ticket.quantity || !Number.isInteger(ticket.quantity) || ticket.quantity < 1) {
        problem('quantity', 'Podaj liczbę biletów większą od zera.');
      }
      const limit = ticket.max_per_order;
      if (!limit || !Number.isInteger(limit) || limit < 1 || limit > 50) {
        problem('max_per_order', 'Podaj limit od 1 do 50 sztuk na zamówienie.');
      }
      const invalid = documentError(ticket.required_document);
      if (invalid) problem('required_document', invalid);
    });
  }

  if (data.event_type === 'paid') {
    if (data.ticket_price != null && (!Number.isFinite(data.ticket_price) || data.ticket_price <= 0)) {
      add(5, 'ticket_price', 'Podaj cenę większą od zera lub pozostaw puste pole.');
    }
    if (!registrationUrl(data.ticket_url)) add(5, 'ticket_url', 'Podaj link do zakupu biletów z https:// lub http://.');
    const { available_from_date: fromDay, available_from_time: fromTime, available_to_date: toDay, available_to_time: toTime } = data;
    const from = fromDay && fromTime ? new Date(`${fromDay}T${fromTime}`) : null;
    const to = toDay && toTime ? new Date(`${toDay}T${toTime}`) : null;
    if (!from) add(5, fromDay ? 'available_from_time' : 'available_from_date', 'Podaj datę i godzinę rozpoczęcia sprzedaży.');
    else if (from < now) add(5, 'available_from_date', 'Data rozpoczęcia sprzedaży nie może być w przeszłości.');
    if (!to) add(5, toDay ? 'available_to_time' : 'available_to_date', 'Podaj datę i godzinę zakończenia sprzedaży.');
    else if (to < now) add(5, 'available_to_date', 'Data zakończenia sprzedaży nie może być w przeszłości.');
    else if (from && to < from) add(5, 'available_to_date', 'Sprzedaż nie może kończyć się przed jej rozpoczęciem.');
  }

  if (!data.description?.replace(/<[^>]*>|&nbsp;/gi, '').trim()) add(6, 'description', 'Uzupełnij opis wydarzenia.');
  if (acceptsRegistration(data.event_type) && data.registration_url?.trim() && !registrationUrl(data.registration_url)) {
    add(6, 'registration-url', invalidRegistrationMessage);
  }
  if (context.missingDonation) add(7, 'donation', 'Wybierz kwotę darowizny lub odznacz wsparcie.');
  return issues;
}
