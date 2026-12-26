/**
 * Event Status Utilities
 * 
 * Centralizuje logikę statusów wydarzeń przeniesioną z backendu Django.
 * Odzwierciedla logikę z EventService/models.py
 */

import type { Event, EventOccurrence, EventStatus, EventType, LocationType, RecurrenceRule } from '@/types';

// PATCH pomija nieznaną cenę (np. import w obcej walucie), ale puste pole linku usuwa stary adres.
export function externalTicketPatch(
  previous: EventType | undefined,
  data: { event_type: EventType; ticket_price: number | null; ticket_url: string },
) {
  return {
    ticket_price: data.event_type === 'paid' ? data.ticket_price || undefined : null,
    ticket_url: data.event_type === 'paid' ? data.ticket_url.trim() || null
      : previous === 'paid' ? null : undefined,
  };
}

// ========================
// Status Choices & Labels
// ========================

export const STATUS_CHOICES: { value: EventStatus; label: string }[] = [
  { value: 'pending', label: 'Do zatwierdzenia' },
  { value: 'public', label: 'Wydarzenie publiczne' },
  { value: 'draft', label: 'Wersja robocza' },
  { value: 'hidden', label: 'Wydarzenie ukryte' },
  { value: 'closed', label: 'Wydarzenie zamknięte' },
];

// Szkic AI nie jest do wyboru w formularzach — wchodzi wyłącznie przez API i wychodzi przez panel akceptacji.
export const AI_DRAFT_STATUS: { value: EventStatus; label: string } = { value: 'ai_draft', label: 'Szkic AI' };

export const EVENT_TYPE_CHOICES: { value: EventType; label: string }[] = [
  { value: 'free', label: 'Wydarzenie darmowe' },
  { value: 'voluntary', label: 'Dobrowolna opłata' },
  { value: 'platform', label: 'Bilety przez platformę' },
  { value: 'paid', label: 'Bilety zewnętrzne' },
  { value: 'ask_organizer', label: 'Cena: zapytaj Organizatora' },
  { value: 'unknown', label: 'Brak informacji o cenie' },
];

// Forma uczestnictwa — osobno od kategorii, która opisuje charakter wydarzenia.
export const LOCATION_TYPE_CHOICES: { value: LocationType; label: string; description: string }[] = [
  { value: 'onsite', label: 'Stacjonarne', description: 'W jednym, konkretnym miejscu' },
  { value: 'online', label: 'Online', description: 'Uczestnicy dołączają przez link' },
  { value: 'hybrid', label: 'Hybrydowe', description: 'Na miejscu i online jednocześnie' },
  { value: 'broadcast', label: 'Transmisja', description: 'Oglądanie na żywo, np. Msza online' },
  {
    value: 'nationwide',
    label: 'Ogólnopolskie / wiele lokalizacji',
    description: 'Bez jednego adresu, np. zbiórka we wszystkich parafiach',
  },
];

export function getLocationTypeLabel(type: LocationType): string {
  return LOCATION_TYPE_CHOICES.find(choice => choice.value === type)?.label ?? type;
}

/** Uczestnik przychodzi na miejsce — wymagany adres. */
export function needsVenue(type: LocationType): boolean {
  return type === 'onsite' || type === 'hybrid';
}

/** Można uczestniczyć zdalnie — wymagany link. */
export function needsOnlineLink(type: LocationType): boolean {
  return type === 'online' || type === 'hybrid' || type === 'broadcast';
}

/** Znacznik na kartach: Online / Hybrydowe / Transmisja; null, gdy udział jest tylko na miejscu. */
export function getRemoteLabel(event: { location_type?: LocationType; online_event?: boolean }): string | null {
  const type = getLocationType(event);
  return needsOnlineLink(type) ? getLocationTypeLabel(type) : null;
}

/**
 * Typ lokalizacji wydarzenia. Starsze odpowiedzi API (i dane w cache) mają tylko online_event.
 */
export function getLocationType(event: { location_type?: LocationType; online_event?: boolean }): LocationType {
  return event.location_type ?? (event.online_event ? 'online' : 'onsite');
}

/**
 * Początek z pól formularza (RRRR-MM-DD, GG:MM). Godzina jest opcjonalna — nie zgadujemy jej: sama data to
 * 00:00 tego dnia z flagą start_time_unknown, a portal pokaże samą datę.
 */
export function buildEventStart(
  startDate: string,
  startTime: string,
): { start_date: string; start_time_unknown: boolean } {
  return { start_date: `${startDate}T${startTime || '00:00'}`, start_time_unknown: !startTime };
}

/** Czy początek z pól formularza już minął; bez godziny liczy się cały dzień rozpoczęcia. */
export function isEventStartInPast(startDate: string, startTime: string, now = new Date()): boolean {
  return startTime ? new Date(`${startDate}T${startTime}`) < now : new Date(`${startDate}T23:59:59`) < now;
}

/**
 * Zakończenie z pól formularza (RRRR-MM-DD, GG:MM). Koniec jest opcjonalny: bez daty i godziny — brak końca;
 * sama godzina — dzień rozpoczęcia; sama data — znany dzień bez godziny (backend zapisze 23:59, a portal
 * pokaże samą datę).
 */
export function buildEventEnd(
  startDate: string,
  endDate: string,
  endTime: string,
): { end_date: string | null; end_time_unknown: boolean } {
  if (!endDate && !endTime) return { end_date: null, end_time_unknown: false };
  return { end_date: `${endDate || startDate}T${endTime || '23:59'}`, end_time_unknown: !endTime };
}

// ========================
// Wydarzenia cykliczne i długotrwałe
// ========================

export const RECURRENCE_CHOICES: { value: RecurrenceRule; label: string }[] = [
  { value: '', label: 'Jednorazowe' },
  { value: 'weekly', label: 'Co tydzień' },
  { value: 'biweekly', label: 'Co 2 tygodnie' },
  { value: 'monthly_day', label: 'Co miesiąc — ten sam dzień miesiąca' },
  { value: 'monthly_weekday', label: 'Co miesiąc — ten sam dzień tygodnia (np. pierwsza sobota)' },
];

// 0 = poniedziałek, jak w API.
export const WEEKDAY_SHORT = ['Pn', 'Wt', 'Śr', 'Cz', 'Pt', 'So', 'Nd'];
const WEEKDAY_NAMES = ['poniedziałek', 'wtorek', 'środa', 'czwartek', 'piątek', 'sobota', 'niedziela'];
const FEMININE_WEEKDAYS = new Set([2, 5, 6]);
const ORDINALS: Record<number, [string, string]> = {
  1: ['pierwszy', 'pierwsza'], 2: ['drugi', 'druga'], 3: ['trzeci', 'trzecia'],
  4: ['czwarty', 'czwarta'], 5: ['ostatni', 'ostatnia'],
};

/** Dzień tygodnia (0 = poniedziałek) daty RRRR-MM-DD. */
export function weekdayOf(isoDate: string): number {
  return (new Date(`${isoDate}T12:00:00`).getDay() + 6) % 7;
}

/** Podgląd reguły w formularzu — ten sam opis, który zwróci API (EventService/recurrence.py). */
export function describeRecurrence(rule: RecurrenceRule, startDate: string, weekdays: number[] = []): string {
  if (!rule || !startDate) return '';
  const first = new Date(`${startDate}T12:00:00`);
  if (rule === 'weekly' || rule === 'biweekly') {
    const days = weekdays.length ? [...weekdays].sort((a, b) => a - b) : [weekdayOf(startDate)];
    return `${rule === 'weekly' ? 'Co tydzień' : 'Co 2 tygodnie'}: ${days.map(day => WEEKDAY_NAMES[day]).join(', ')}`;
  }
  if (rule === 'monthly_day') return `Co miesiąc, ${first.getDate()}. dnia`;
  const weekday = weekdayOf(startDate);
  const daysInMonth = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const position = first.getDate() + 7 > daysInMonth ? 5 : Math.floor((first.getDate() - 1) / 7) + 1;
  return `Co miesiąc: ${ORDINALS[position][FEMININE_WEEKDAYS.has(weekday) ? 1 : 0]} ${WEEKDAY_NAMES[weekday]}`;
}

/** Początek do pokazania: najbliższy termin wydarzenia cyklicznego albo początek wydarzenia. */
export function getDisplayStart(event: { start_date: string; recurrence?: RecurrenceRule; next_occurrence?: EventOccurrence | null }): string {
  return event.recurrence && event.next_occurrence ? event.next_occurrence.start : event.start_date;
}

/**
 * Krótka etykieta miejsca na kartach i listach: miasto (opcjonalnie z regionem) albo „Ogólnopolskie”.
 * null — nie ma czego pokazać (np. wydarzenie online).
 */
export function getPlaceLabel(
  event: { location?: { city: string; region?: string } | null; location_type?: LocationType },
  withRegion = false,
): string | null {
  if (event.location_type === 'nationwide') return 'Ogólnopolskie';
  if (!event.location) return null;
  return withRegion && event.location.region ? `${event.location.city}, ${event.location.region}` : event.location.city;
}

// ========================
// Status Display Helpers
// ========================

export function getStatusLabel(status: EventStatus): string {
  return [...STATUS_CHOICES, AI_DRAFT_STATUS].find(s => s.value === status)?.label || status;
}

export function getEventTypeLabel(eventType: EventType): string {
  return EVENT_TYPE_CHOICES.find(t => t.value === eventType)?.label || eventType;
}

/**
 * Zwraca klasę CSS dla danego statusu (Tailwind)
 * Odzwierciedla Event.get_status_display_class() z backendu
 */
export function getStatusDisplayClass(status: EventStatus): string {
  const statusClasses: Record<EventStatus, string> = {
    public: 'bg-green-100 text-green-800 border-green-200',
    pending: 'bg-yellow-100 text-yellow-800 border-yellow-200',
    draft: 'bg-orange-100 text-orange-800 border-orange-200',
    hidden: 'bg-gray-100 text-gray-800 border-gray-200',
    closed: 'bg-red-100 text-red-800 border-red-200',
    ai_draft: 'bg-violet-100 text-violet-800 border-violet-200',
  };
  return statusClasses[status] || 'bg-blue-100 text-blue-800 border-blue-200';
}

/**
 * Zwraca nazwę ikony Lucide dla danego statusu
 * Odzwierciedla Event.get_status_icon() z backendu
 */
export function getStatusIcon(status: EventStatus): string {
  const statusIcons: Record<EventStatus, string> = {
    public: 'Globe',
    pending: 'Clock',
    draft: 'Pencil',
    hidden: 'EyeOff',
    closed: 'Lock',
    ai_draft: 'Bot',
  };
  return statusIcons[status] || 'HelpCircle';
}

// ========================
// Event State Checks
// ========================

type EventDateFields = {
  start_date: string;
  end_date?: string | null;
  end_time_unknown?: boolean;
  is_permanent?: boolean;
  recurrence?: RecurrenceRule;
  next_occurrence?: EventOccurrence | null;
};

const warsawDayFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Warsaw', year: 'numeric', month: '2-digit', day: '2-digit',
});

function warsawDay(value: Date): string {
  const parts = warsawDayFormatter.formatToParts(value);
  return ['year', 'month', 'day'].map((type) => parts.find((part) => part.type === type)?.value).join('-');
}

/** Explicit end times are exclusive; missing end times cover the whole Warsaw day. */
export function isEventExpired(event: EventDateFields): boolean {
  if (event.is_permanent) return false;
  const now = new Date();
  if (event.end_date && !event.end_time_unknown) {
    return new Date(event.end_date) <= now;
  }
  return warsawDay(new Date(event.end_date || event.start_date)) < warsawDay(now);
}

/** An ongoing event cannot simultaneously be expired. */
export function isEventOngoing(event: EventDateFields): boolean {
  // Seria cykliczna trwa tylko w czasie spotkania, a nie przez cały okres między terminami.
  if (event.recurrence) {
    const term = event.next_occurrence;
    return Boolean(term && new Date(term.start) <= new Date() && new Date(term.end) > new Date());
  }
  return new Date(event.start_date) <= new Date() && !isEventExpired(event);
}

/**
 * Sprawdza czy wydarzenie jest nadchodzące (jeszcze się nie zaczęło; cykliczne — najbliższy termin)
 */
export function isEventUpcoming(event: Event | EventDateFields): boolean {
  if (event.recurrence) return Boolean(event.next_occurrence && new Date(event.next_occurrence.start) > new Date());
  return new Date(event.start_date) > new Date();
}

/**
 * Sprawdza czy wydarzenie jest widoczne publicznie
 * Odzwierciedla Event.is_visible() z backendu
 */
export function isEventVisible(event: Event): boolean {
  return (event.status === 'public' || event.status === 'closed') && event.visible;
}

/**
 * Sprawdza czy wydarzenie może być edytowane
 * Odzwierciedla Event.is_editable() z backendu
 */
export function isEventEditable(event: Event | { status: EventStatus }): boolean {
  return ['draft', 'public', 'hidden'].includes(event.status);
}

// ========================
// Auto-Close Logic
// ========================

/** Keep manual draft/hidden/closed statuses while closing expired public events. */
export function shouldAutoClose(event: EventDateFields & { status: EventStatus }): boolean {
  return (event.status === 'public' || event.status === 'pending') && isEventExpired(event);
}

/** Reopening requires an actual date correction, never just viewing a closed event. */
export function shouldAutoReopen(
  event: { start_date: string; status: EventStatus },
  previousStartDate?: string,
): boolean {
  return !!previousStartDate && event.status === 'closed'
    && new Date(previousStartDate) <= new Date() && new Date(event.start_date) > new Date();
}

/**
 * Zwraca sugerowany status dla wydarzenia na podstawie logiki auto-close/auto-reopen
 */
export function getSuggestedStatus(event: Event): EventStatus {
  // Sprawdź auto-reopen (priorytet wyższy)
  if (shouldAutoReopen(event)) {
    return 'public';
  }
  
  // Sprawdź auto-close
  if (shouldAutoClose(event)) {
    return 'closed';
  }
  
  // Zwróć obecny status
  return event.status;
}

/**
 * Oblicza efektywny status wydarzenia (uwzględniając auto-close/auto-reopen)
 * Użyj tej funkcji do wyświetlania statusu użytkownikowi
 */
export function getEffectiveStatus(event: Event): EventStatus {
  return getSuggestedStatus(event);
}

// ========================
// Registration Logic
// ========================

/**
 * Sprawdza czy można się zarejestrować na wydarzenie
 * Odzwierciedla Event.can_register() z backendu
 */
export function canRegister(
  event: Event | {
    status: EventStatus;
    start_date: string;
    is_fully_booked?: boolean;
    participant_limit?: number | null;
    is_limited?: boolean;
    registrations_count?: number;
  },
  isAuthenticated: boolean = false
): { canRegister: boolean; reason?: string } {
  // Musi być zalogowany
  if (!isAuthenticated) {
    return { canRegister: false, reason: 'Musisz być zalogowany, aby się zarejestrować' };
  }
  
  // Status musi być public
  if (event.status !== 'public') {
    return { canRegister: false, reason: 'Rejestracja na to wydarzenie jest niedostępna' };
  }
  
  // Sprawdź czy wydarzenie się nie zaczęło
  const now = new Date();
  if (new Date(event.start_date) <= now) {
    return { canRegister: false, reason: 'Wydarzenie już się rozpoczęło' };
  }
  
  // Sprawdź is_fully_booked
  if (event.is_fully_booked) {
    return { canRegister: false, reason: 'Brak wolnych miejsc' };
  }
  
  // Sprawdź limit uczestników (is_limited = true oznacza BRAK limitu w backendzie)
  if (event.participant_limit && !event.is_limited) {
    const registeredCount = event.registrations_count || 0;
    if (registeredCount >= event.participant_limit) {
      return { canRegister: false, reason: 'Osiągnięto limit uczestników' };
    }
  }
  
  return { canRegister: true };
}

/**
 * Sprawdza czy wydarzenie może zostać opublikowane
 * Odzwierciedla Event.can_be_published() z backendu
 */
export function canBePublished(event: Partial<Event>): { canPublish: boolean; missingFields: string[] } {
  const missingFields: string[] = [];
  
  if (!event.title) missingFields.push('Tytuł');
  if (!event.description) missingFields.push('Opis');
  if (!event.start_date) missingFields.push('Data rozpoczęcia');
  if (needsVenue(getLocationType(event)) && !event.location) missingFields.push('Lokalizacja lub wydarzenie online');
  
  return {
    canPublish: missingFields.length === 0,
    missingFields,
  };
}

// ========================
// Promotion Logic
// ========================

/**
 * Sprawdza czy wydarzenie można promować
 */
export function canPromote(event: Event): { canPromote: boolean; reason?: string } {
  // Musi być publiczne
  if (event.status !== 'public') {
    return { canPromote: false, reason: 'Tylko publiczne wydarzenia można promować' };
  }
  
  // Sprawdź czy wydarzenie się nie skończyło
  if (isEventExpired(event)) {
    return { canPromote: false, reason: 'Nie można promować zakończonych wydarzeń' };
  }
  
  // Sprawdź czy już nie jest promowane
  if (event.is_promoted) {
    return { canPromote: false, reason: 'Wydarzenie jest już promowane' };
  }
  
  return { canPromote: true };
}

// ========================
// Date Calculations
// ========================

/**
 * Oblicza ile dni pozostało do wydarzenia
 */
export function getDaysUntilEvent(event: Event | EventDateFields): number {
  const now = new Date();
  const startDate = new Date(getDisplayStart(event));
  const diffTime = startDate.getTime() - now.getTime();
  return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
}

/**
 * Oblicza ile dni temu wydarzenie się skończyło
 */
export function getDaysSinceEventEnded(event: Event | { end_date?: string; start_date: string }): number {
  const now = new Date();
  const endDate = event.end_date ? new Date(event.end_date) : new Date(event.start_date);
  const diffTime = now.getTime() - endDate.getTime();
  return Math.floor(diffTime / (1000 * 60 * 60 * 24));
}

/**
 * Zwraca czas trwania wydarzenia w godzinach
 */
export function getEventDurationHours(event: Event | { start_date: string; end_date?: string }): number | null {
  if (!event.end_date) return null;
  
  const startDate = new Date(event.start_date);
  const endDate = new Date(event.end_date);
  const diffMs = endDate.getTime() - startDate.getTime();
  return Math.round(diffMs / (1000 * 60 * 60) * 10) / 10; // Zaokrąglone do 1 miejsca po przecinku
}

// ========================
// Status Transition Helpers
// ========================

/**
 * Zwraca dozwolone przejścia statusów dla danego statusu
 */
export function getAllowedStatusTransitions(currentStatus: EventStatus): EventStatus[] {
  const transitions: Record<EventStatus, EventStatus[]> = {
    pending: ['draft'],
    public: ['draft', 'hidden', 'closed'],
    draft: ['pending'],
    hidden: ['public', 'pending', 'draft', 'closed'],
    closed: ['draft'],
    ai_draft: [], // tylko przez panel akceptacji szkiców AI
  };
  
  return transitions[currentStatus] || [];
}

/**
 * Sprawdza czy przejście między statusami jest dozwolone
 */
export function isStatusTransitionAllowed(from: EventStatus, to: EventStatus): boolean {
  return getAllowedStatusTransitions(from).includes(to);
}

// ========================
// Availability Window
// ========================

// Django returns Warsaw wall time without an offset on production. Compare those
// values in that same zone, while timestamps with offsets denote actual instants.
const warsawClock = new Intl.DateTimeFormat('pl-PL', {
  timeZone: 'Europe/Warsaw', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});

// Przy dodawaniu wydarzenia koniec sprzedaży przypada godzinę przed startem.
// Formaty bez strefy to czas lokalny IK, niezależnie od strefy urządzenia.
export function newTicketDateError(day: string, time: string, now = new Date()): string | undefined {
  const start = buildEventStart(day, time).start_date.slice(0, 16);
  const inOneHour = new Date(now.getTime() + 60 * 60 * 1000);
  if (!day || start <= warsawDay(inOneHour) + 'T' + warsawClock.format(inOneHour).slice(0, 5)) {
    return 'Sprzedaż kończy się godzinę przed wydarzeniem. Wybierz późniejszy termin lub uzupełnij godzinę rozpoczęcia.';
  }
}

export function areTicketsAvailable(event: Event, now = new Date()): { available: boolean; reason?: string } {
  if (event.is_fully_booked) return { available: false, reason: 'Brak dostępnych miejsc' };
  const zoned = (value: string) => /(Z|[+-]\d{2}:?\d{2})$/i.test(value);
  const localNow = warsawDay(now) + 'T' + warsawClock.format(now);
  const reached = (value: string) => zoned(value)
    ? new Date(value) <= now
    : value.replace(' ', 'T').slice(0, 19) <= localNow;

  const start = event.recurrence ? event.next_occurrence?.start : event.start_date;
  if (!event.is_permanent && (!start || reached(start))) {
    return { available: false, reason: 'Sprzedaż biletów została zakończona.' };
  }
  if (event.available_to && reached(event.available_to)) {
    return { available: false, reason: 'Sprzedaż biletów została zakończona.' };
  }
  const opens = event.available_from;
  if (opens && !reached(opens)) {
    const date = zoned(opens) ? new Date(opens) : null;
    const day = date ? warsawDay(date) : opens.slice(0, 10);
    const time = (date ? warsawClock.format(date) : opens.slice(11)).slice(0, 5);
    const label = day.split('-').reverse().join('.') + (time ? ' o ' + time : '');
    return { available: false, reason: 'Sprzedaż biletów rozpocznie się ' + label + ' czasu polskiego.' };
  }
  return { available: true };
}

// ========================
// Summary Helpers
// ========================

/**
 * Zwraca podsumowanie stanu wydarzenia dla UI
 */
export function getEventStateSummary(event: Event): {
  effectiveStatus: EventStatus;
  statusLabel: string;
  statusClass: string;
  isExpired: boolean;
  isOngoing: boolean;
  isUpcoming: boolean;
  canEdit: boolean;
  canRegisterResult: { canRegister: boolean; reason?: string };
  daysUntil: number | null;
  daysSince: number | null;
} {
  const effectiveStatus = getEffectiveStatus(event);
  const isExpired = isEventExpired(event);
  const isOngoing = isEventOngoing(event);
  const isUpcoming = isEventUpcoming(event);
  
  return {
    effectiveStatus,
    statusLabel: getStatusLabel(effectiveStatus),
    statusClass: getStatusDisplayClass(effectiveStatus),
    isExpired,
    isOngoing,
    isUpcoming,
    canEdit: isEventEditable(event),
    canRegisterResult: canRegister(event, false), // Bez sprawdzania auth
    daysUntil: isUpcoming ? getDaysUntilEvent(event) : null,
    daysSince: isExpired ? getDaysSinceEventEnded(event) : null,
  };
}
