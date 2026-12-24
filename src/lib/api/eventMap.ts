import { useQuery } from '@tanstack/react-query';
import { apiClient, type PaginatedResponse } from './client';
import { defaultArea, matchArea, type AreaFilters } from '../areaFilters';
import { warsawToday } from '../eventCalendar';
import type { DiscoveryEvent, Radius } from './homeDiscovery';
import type { EventListItem } from '@/types';

export type Point = { lat: number; lng: number };
export type MapEvent = DiscoveryEvent & Point & {
  city: string;
  category: string;
  promoted: boolean;
  recommended: boolean;
};

function dates(period: AreaFilters['period']) {
  if (period === 'all') return {};
  const today = warsawToday();
  if (period === 'today') return { date_from: today, date_to: today };
  const day = new Date(today + 'T00:00:00Z');
  const weekday = day.getUTCDay() || 7;
  const offset = (days: number) => new Date(day.getTime() + days * 86400000).toISOString().slice(0, 10);
  return { date_from: offset(Math.max(0, 6 - weekday)), date_to: offset(7 - weekday) };
}

// The test server exposes coordinates only for its public globe feed (up to 40 pins).
// Join these with the public test catalog to get prices, dates and the requested order.
async function testCatalog(filters: AreaFilters, signal: AbortSignal) {
  const { data: pins } = await apiClient.get<(Point & { id: number })[]>('/events/globe/', { signal });
  const coordinates = new Map(pins.map(pin => [pin.id, pin]));
  const rows: MapEvent[] = [];
  const dateRange = dates(filters.period);
  const now = Date.now();
  for (let page = 1; coordinates.size; page++) {
    const { data } = await apiClient.get<PaginatedResponse<EventListItem>>('/events/', {
      signal, params: { page, page_size: 100, ordering: filters.newest ? '-created_at' : 'start_date',
        ...dateRange },
    });
    for (const event of data.results) {
      const pin = coordinates.get(event.id);
      if (!pin) continue;
      coordinates.delete(event.id);
      if (event.is_permanent || event.is_resource || (event.location_type && !['onsite', 'hybrid'].includes(event.location_type))) continue;
      const lat = Number(pin.lat), lng = Number(pin.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      // Calendar results can include a morning occurrence that has already ended.
      // Do not replace it with a future term outside the requested date range.
      const occurrence = event.occurrences?.find(term => Date.parse(term.end) > now)
        ?? (filters.period === 'all' && event.next_occurrence && Date.parse(event.next_occurrence.end) > now
          ? event.next_occurrence : undefined);
      if (event.recurrence && !occurrence) continue;
      const city = event.location?.city || '';
      rows.push({ id: event.id, title: event.title, slug: event.slug, city, place: city, lat, lng,
        start: occurrence?.start ?? event.start_date, end: occurrence?.end ?? event.end_date ?? null,
        image: event.image_thumbnail || event.image || null, past: false, recurring: !!event.recurrence,
        start_time_unknown: !!event.start_time_unknown, event_type: event.event_type,
        ticket_price: event.ticket_price == null ? null : String(event.ticket_price), organizer_id: event.organizer_id,
        category: event.event_types?.[0]?.name || event.categories?.[0]?.name || '',
        promoted: event.is_promoted, recommended: false });
    }
    if (!data.next || !data.results.length || page * data.results.length >= data.count) break;
  }
  return matchArea(rows, filters);
}

export async function readArea(city: string, radius: Radius, filters: AreaFilters, signal: AbortSignal) {
  const [rows, center] = await Promise.all([
    testCatalog(filters, signal),
    city ? apiClient.get<Point>('/events/city-coords/', { signal, params: { city } }).then(r => r.data) : null,
  ]);
  return { city, center, events: center ? aroundDevice(rows, center, radius) : rows };
}

export function useEventMap(owner: number | undefined, city: string, radius: Radius, filters: AreaFilters = defaultArea) {
  return useQuery({
    queryKey: ['test-event-map', owner, city, city ? radius : undefined, filters],
    queryFn: ({ signal }) => readArea(city, radius, filters, signal),
    gcTime: 0,
    staleTime: 90_000,
    retry: false,
  });
}

// The exact device position stays in memory. All distance filtering for GPS is local.
function distance(a: Point, b: Point) {
  const rad = Math.PI / 180;
  const h = Math.sin((b.lat - a.lat) * rad / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin((b.lng - a.lng) * rad / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function aroundDevice(events: MapEvent[], device: Point, radius: Radius) {
  return events.map(event => ({ ...event, distance_km: distance(device, event) }))
    .filter(event => event.distance_km <= radius);
}
