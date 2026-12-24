'use client';

import { queryOptions } from '@tanstack/react-query';
import { readArea } from './eventMap';
import type { AreaFilters } from '../areaFilters';

export const radii = [10, 25, 50, 100] as const;
export type Radius = typeof radii[number];
export type DiscoveryEvent = {
  id: number; slug: string; title: string; start: string | null; end: string | null;
  start_time_unknown: boolean; place: string; image: string | null; past: boolean; recurring: boolean;
  organizer_id?: number; organizer?: string; distance_km?: number; ticket_price?: string | null; event_type?: string;
};

export function localEvents(owner: number | undefined, city: string, radius: Radius, filters: AreaFilters) {
  return queryOptions({
    queryKey: ['home-local', owner ?? 'guest', city, radius, filters],
    queryFn: async ({ signal }) => {
      const area = await readArea(city, radius, filters, signal);
      return { city: area.city, events: area.events.slice(0, 12) };
    },
    staleTime: 90_000, gcTime: 180_000, retry: false,
  });
}
