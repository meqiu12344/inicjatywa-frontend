/** IK stores event times in Europe/Warsaw. Never interpret ticket times in the browser's zone. */
const timeZone = 'Europe/Warsaw';
const date = new Intl.DateTimeFormat('pl-PL', { timeZone, dateStyle: 'long' });
const clock = new Intl.DateTimeFormat('pl-PL', { timeZone, timeStyle: 'short' });
const weekday = new Intl.DateTimeFormat('pl-PL', { timeZone, dateStyle: 'full' });
const dayMonth = new Intl.DateTimeFormat('pl-PL', { timeZone, weekday: 'long', month: 'long', day: 'numeric' });

export function warsawDate(instant: Date, style: 'date' | 'weekday' | 'dayMonth' = 'date') {
  return (style === 'weekday' ? weekday : style === 'dayMonth' ? dayMonth : date).format(instant);
}

export function warsawClock(instant: Date) {
  return clock.format(instant);
}

export interface TicketStart {
  start_date: string;
  start_time_unknown?: boolean;
}

export function ticketStartLabel({ start_date, start_time_unknown }: TicketStart) {
  // A legacy time with no offset cannot safely be parsed as the device's local time.
  const instant = new Date(start_date);
  if (!/(Z|[+-]\d\d:\d\d)$/.test(start_date) || !Number.isFinite(instant.getTime())) {
    return 'Sprawdź termin w szczegółach wydarzenia';
  }
  return start_time_unknown
    ? `${warsawDate(instant)} (godzina niepodana)`
    : `${warsawDate(instant)}, ${warsawClock(instant)} (czas polski)`;
}
