import { useQuery } from '@tanstack/react-query';
import { apiClient } from './client';
import type { DiscoveryEvent, Radius, Scope } from './homeDiscovery';

export type Point = { lat: number; lng: number };
export type MapEvent = DiscoveryEvent & Point & {
  city: string;
  category: string;
  promoted: boolean;
  recommended: boolean;
};

type MapPage = {
  owner_id: number | null;
  has_preferences: boolean;
  city: string;
  center: Point | null;
  events: MapEvent[];
  next: number | null;
};

export function useEventMap(owner: number | undefined, city: string, radius: Radius, scope: Scope) {
  const radius_km = city ? radius : undefined;
  return useQuery({
    queryKey: ['initiative', owner, 'map', city, radius_km, scope],
    queryFn: async ({ signal }) => {
      const events = new Map<number, MapEvent>();
      let page = 1;
      while (true) {
        const { data } = await apiClient.get<MapPage>('/auth/initiative/map/', {
          params: { scope, city: city || undefined, radius_km, page }, signal,
        });
        if (data.owner_id !== (owner ?? null)) throw new Error('Zmieniono aktywne konto.');
        for (const event of data.events) events.set(event.id, event);
        if (!data.next) return { ...data, events: Array.from(events.values()) };
        if (data.next !== page + 1) throw new Error('Błąd numeracji stron.');
        page = data.next;
      }
    },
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
