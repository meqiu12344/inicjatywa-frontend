import type { EventFilters, EventListItem, LocationType } from '@/types';
import { choiceToFilters, readChoiceFromParams, readLegacyCategories } from '@/lib/classification';

export type SearchParameters = Record<string, string | string[] | undefined>;
type ParamReader = { get(key: string): string | null | undefined };

export interface SearchLocation {
  city: string;
  region: string;
  useRadius: boolean;
  radiusKm: number;
  radiusCity: string;
  includeNationwide: boolean;
  nationwideOnly: boolean;
  onlineOnly: boolean;
}

// Filtr „Forma uczestnictwa”; ogólnopolskie ma osobny przełącznik, bo wyklucza filtr miejsca.
export const PARTICIPATION_FILTERS: LocationType[] = ['onsite', 'online', 'hybrid', 'broadcast'];

export function readParticipation(value: string | null | undefined): LocationType[] {
  return (value || '').split(',').filter((item): item is LocationType => PARTICIPATION_FILTERS.includes(item as LocationType));
}

/** Gdzie wstawić nagłówek sekcji zasobów bez terminu; -1 — brak (np. sortowanie po tytule miesza wyniki). */
export function resourceSectionIndex(events: Pick<EventListItem, 'is_resource'>[], ordering: string): number {
  return ordering.includes('start_date') ? events.findIndex(event => event.is_resource) : -1;
}

export function readSearchLocation(params: ParamReader): SearchLocation {
  const nationwideOnly = params.get('location_type') === 'nationwide';
  const city = nationwideOnly ? '' : params.get('city') || '';
  const onlineOnly = !nationwideOnly && params.get('online') === 'true';
  return {
    city, region: nationwideOnly ? '' : params.get('region') || '',
    useRadius: !nationwideOnly && Boolean(params.get('radius_km')),
    radiusKm: Number(params.get('radius_km')) || 25,
    radiusCity: nationwideOnly ? '' : params.get('radius_city') || city,
    includeNationwide: !nationwideOnly && !onlineOnly && params.get('nationwide') === 'true',
    nationwideOnly, onlineOnly,
  };
}

export function searchLocationFilters(location: SearchLocation): EventFilters {
  if (location.nationwideOnly) return { location_type: 'nationwide' };
  const hasPlace = Boolean(location.region || (location.useRadius ? location.radiusCity : location.city));
  return {
    city: location.useRadius ? undefined : location.city || undefined,
    region: location.region || undefined,
    radius_km: location.useRadius ? location.radiusKm : undefined,
    radius_city: location.useRadius ? location.radiusCity : undefined,
    include_nationwide: hasPlace && location.includeNationwide && !location.onlineOnly ? true : undefined,
    online: location.onlineOnly || undefined,
  };
}

export function writeSearchLocation(params: URLSearchParams, location: SearchLocation): void {
  Object.entries(searchLocationFilters(location)).forEach(([key, value]) => {
    if (value !== undefined) params.set(key === 'include_nationwide' ? 'nationwide' : key, String(value));
  });
}

// Ten sam klucz opisuje zapytanie SSR i dane startowe właściwego filtra w przeglądarce.
export function searchFiltersKey(filters: EventFilters): string {
  const params = new URLSearchParams();
  Object.entries(filters).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).forEach(([key, value]) => {
    if (value === undefined || value === '') return;
    if (Array.isArray(value)) value.forEach(item => params.append(key, String(item)));
    else params.set(key, String(value));
  });
  return params.toString();
}

export function searchPlaceKey(filters: EventFilters): string {
  const keys = ['city', 'region', 'radius_km', 'radius_city', 'location_type', 'include_nationwide', 'online'] as const;
  return JSON.stringify(keys.map(key => filters[key] ?? null));
}

// API przyjmuje dni kalendarzowe, bez godziny i przesunięcia strefy urządzenia.
function isCalendarDay(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function searchDateRange(dateFrom: string, dateTo: string) {
  if ((dateFrom && !isCalendarDay(dateFrom)) || (dateTo && !isCalendarDay(dateTo))) return null;
  if (dateFrom && dateTo && dateFrom > dateTo) return null;
  return { dateFrom, dateTo };
}

export function searchFiltersFromParams(parameters: SearchParameters): EventFilters {
  const get = (key: string) => {
    const value = parameters[key];
    return Array.isArray(value) ? value[0] : value;
  };
  const dates = searchDateRange(get('date_from') || '', get('date_to') || '');
  return {
    search: get('q') || undefined,
    promoted: get('promoted')?.toLowerCase() === 'true' || undefined,
    ...searchLocationFilters(readSearchLocation({ get })),
    ...choiceToFilters(readChoiceFromParams({ get })),
    categories: readLegacyCategories({ get }),
    participation: readParticipation(get('participation')),
    date_from: dates?.dateFrom || undefined, date_to: dates?.dateTo || undefined,
    event_type: (get('event_type') || undefined) as EventFilters['event_type'],
    ordering: get('ordering') || 'start_date', page: Number(get('page')) || 1, page_size: 12,
  };
}
