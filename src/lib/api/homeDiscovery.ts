'use client';

import { queryOptions, useQuery } from '@tanstack/react-query';
import { apiClient } from './client';
import { multipleFilters, scopeFor, type AreaFilters, type Scope } from '../areaFilters';
import { readArea } from './eventMap';
import type { PersonalEvent } from './initiative';

export const radii = [10, 25, 50, 100] as const;
export type Radius = typeof radii[number];

export type DiscoveryEvent = PersonalEvent & {
  organizer_id?: number;
  organizer?: string;
  distance_km?: number;
  ticket_price?: string | null;
  event_type?: string;
};
type HomeFeed = {
  owner_id: number;
  city: string;
  organizer_count: number;
  following: DiscoveryEvent[];
  has_preferences: boolean;
  recommended: DiscoveryEvent[];
};
type Area = { city: string; radius_km: Radius; scope: Scope; events: DiscoveryEvent[] };

const root = '/auth/initiative/';

export function useHomeFeed(owner?: number) {
  return useQuery({
    queryKey: ['initiative', owner, 'home'],
    enabled: !!owner,
    queryFn: async ({ signal }) => {
      const { data } = await apiClient.get<HomeFeed>(root + 'home/', { signal });
      if (data.owner_id !== owner) throw new Error('Zmieniono aktywne konto.');
      return data;
    },
    gcTime: 0,
    staleTime: 0,
    retry: false,
  });
}

export function localEvents(owner: number | undefined, city: string, radius: Radius, filters: AreaFilters) {
  const scope = scopeFor(filters);
  return queryOptions({
    queryKey: ['home-local', owner ?? 'guest', city, radius, filters],
    queryFn: async ({ signal }) => {
      // The short feed caps results at 12. Apply combinations to the complete set first.
      if (multipleFilters(filters)) {
        const area = await readArea(owner, city, radius, filters, signal);
        return { city: area.city, radius_km: radius, scope, events: area.events.slice(0, 12) };
      }
      const { data } = await apiClient.get<Area>(root + 'local-events/', {
        params: { city, radius_km: radius, scope }, signal,
      });
      return data;
    },
    staleTime: 90_000,
    gcTime: 180_000,
    retry: false,
  });
}
