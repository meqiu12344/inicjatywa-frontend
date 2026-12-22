import { format, isValid, parseISO, startOfMonth, endOfMonth } from 'date-fns';
import type { EventListItem } from '@/types';
import type { PaginatedResponse } from '@/lib/api/client';

// Keep the initial page small even for a busy month. Tracking needs the owner and promotion.
type CalendarEvent = Pick<EventListItem,
  'id' | 'slug' | 'title' | 'start_date' | 'end_date' | 'start_time_unknown' | 'end_time_unknown' |
  'recurrence' | 'recurrence_label' | 'occurrences' | 'is_permanent' | 'event_types' |
  'location' | 'location_type' | 'organizer_id' | 'promotion_id' | 'status'
>;
export type { CalendarEvent };

function forCalendar(item: EventListItem): CalendarEvent {
  const { id, slug, title, start_date, end_date, start_time_unknown, end_time_unknown,
    recurrence, recurrence_label, occurrences, is_permanent, event_types,
    location, location_type, organizer_id, promotion_id, status } = item;
  return { id, slug, title, start_date, end_date, start_time_unknown, end_time_unknown,
    recurrence, recurrence_label, occurrences, is_permanent, event_types: event_types?.slice(0, 1),
    location: location && { city: location.city }, location_type, organizer_id, promotion_id, status };
}

type MonthFilters = { date_from: string; date_to: string; page: number; page_size: number };

export async function fetchCalendarMonth(
  month: Date,
  load: (params: MonthFilters) => Promise<PaginatedResponse<EventListItem>>,
): Promise<CalendarEvent[]> {
  const range = {
    date_from: format(startOfMonth(month), 'yyyy-MM-dd'),
    date_to: format(endOfMonth(month), 'yyyy-MM-dd'),
    page_size: 100,
  };
  const items = new Map<number, CalendarEvent>();
  let total: number | undefined;
  // Only follow the next page number, never a URL from a response. Do not cache a partial month.
  for (let page = 1; ; page++) {
    const data = await load({ ...range, page });
    total ??= data.count;
    const before = items.size;
    for (const item of data.results) items.set(item.id, forCalendar(item));
    if (items.size === total && total === data.count && !data.next) return Array.from(items.values());
    if (data.count !== total || !data.next || items.size <= before || items.size >= total) {
      throw new Error('Nie udało się pobrać pełnego miesiąca. Spróbuj ponownie.');
    }
  }
}

export function dayForMonth(month: Date, today: string, preferred?: string): Date {
  const prefix = format(month, 'yyyy-MM') + '-';
  for (const date of [preferred, today]) {
    if (date?.startsWith(prefix) && isValid(parseISO(date))) return parseISO(date);
  }
  return startOfMonth(month);
}
