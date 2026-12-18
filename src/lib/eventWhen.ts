import type { EventListItem } from '@/types';

type EventWhen = Pick<EventListItem, 'start_date' | 'end_date' | 'start_time_unknown' | 'is_permanent'
  | 'recurrence' | 'recurrence_label' | 'next_occurrence'>;

// Ta sama data i godzina na serwerze (UTC) i po otwarciu strony w przeglądarce.
const dayOptions = { timeZone: 'Europe/Warsaw', day: 'numeric', month: 'long' } as const;
const day = new Intl.DateTimeFormat('pl-PL', { ...dayOptions, year: 'numeric' });
const shortDay = new Intl.DateTimeFormat('pl-PL', dayOptions);
const time = new Intl.DateTimeFormat('pl-PL', { timeZone: dayOptions.timeZone, hour: '2-digit', minute: '2-digit' });

/**
 * Kiedy — na kartach i listach. Cykliczne pokazuje regułę i najbliższy termin, wielodniowe zakres dat
 * (albo „Trwa do…”, gdy już trwa), stałe bez daty — zamiast samej daty pierwszego dnia.
 */
export function formatEventWhen(event: EventWhen, now: Date = new Date()): string {
  if (event.is_permanent) return 'Wydarzenie trwa cały czas';
  if (event.recurrence) {
    const next = event.next_occurrence ? new Date(event.next_occurrence.start) : null;
    if (!next) return event.recurrence_label || '';
    const when = event.start_time_unknown ? shortDay.format(next) : `${shortDay.format(next)}, ${time.format(next)}`;
    return `${event.recurrence_label} • najbliżej ${when}`;
  }
  const start = new Date(event.start_date);
  const startDay = day.format(start);
  const endDay = event.end_date && day.format(new Date(event.end_date));
  if (endDay && endDay !== startDay) {
    return start <= now ? `Trwa do ${endDay}` : `${shortDay.format(start)} – ${endDay}`;
  }
  return event.start_time_unknown ? startDay : `${startDay} • ${time.format(start)}`;
}
