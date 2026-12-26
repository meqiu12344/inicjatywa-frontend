'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '@/stores/authStore';
import { apiClient } from './client';

export type CalendarItem = {
  id: number;
  slug: string;
  title: string;
  start: string;
  end: string | null;
  start_time_unknown: boolean;
  place: string;
};

export type PersonalEvent = Omit<CalendarItem, 'start'> & {
  start: string | null;
  image: string | null;
  past: boolean;
  recurring: boolean;
};

export type Watch = {
  event_id: number;
  title: string;
  event: PersonalEvent | null;
  reminder_hours: number;
  reminder_times: Record<string, string>;
  reminder_due: boolean;
  cancelled: boolean;
  changes: ('schedule' | 'place' | 'cancelled' | 'removed' | 'unavailable' | 'restored')[];
  version: string;
  previous: Pick<PersonalEvent, 'start' | 'place' | 'start_time_unknown'> | null;
};

export type Dashboard = {
  watches: Watch[];
  participation: { event: PersonalEvent; tickets: number; registration: 'pending' | 'confirmed' | null }[];
  organizers: { name: string; slug: string }[];
  recommendations: (PersonalEvent & { organizer: string })[];
  city: string;
  month: string;
  calendar: CalendarItem[];
};

type State = { event_ids: number[]; organizers: string[]; unread: number };
type Area = { city: string; events: (PersonalEvent & { distance_km: number })[] };
type Toggle = { kind: 'event' | 'organizer'; key: string | number; follow: boolean };
type Update = { id: number } & ({ reminder_hours: number } | { acknowledge: true; version: string });
const root = '/auth/initiative/';

function useOwner() {
  return useAuthStore(state => state.isAuthenticated ? state.user?.id : undefined);
}

export function useInitiativeState(poll = false) {
  const owner = useOwner();
  return useQuery({
    queryKey: ['initiative', owner, 'state'],
    enabled: !!owner,
    queryFn: async ({ signal }) => (await apiClient.get<State>(root + 'state/', { signal })).data,
    staleTime: 60_000, retry: false,
    refetchInterval: query => poll && query.state.data?.event_ids.length ? 120_000 : false,
  });
}

function useRefresh() {
  const client = useQueryClient();
  const owner = useOwner();
  return () => client.invalidateQueries({ queryKey: ['initiative', owner] });
}

export function useWatchToggle() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: async ({ kind, key, follow }: Toggle) => {
      const url = root + (kind === 'event' ? 'events/' : 'organizers/') + encodeURIComponent(key) + '/';
      if (follow) await apiClient.put(url, {});
      else await apiClient.delete(url);
    },
    onSuccess: refresh,
  });
}

export function useWatchUpdate() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: async ({ id, ...body }: Update) => {
      await apiClient.patch(root + 'events/' + id + '/', body);
    },
    onSettled: refresh,
  });
}

export function useDashboard(month: string) {
  const owner = useOwner();
  return useQuery({
    queryKey: ['initiative', owner, 'dashboard', month],
    enabled: !!owner,
    queryFn: async ({ signal }) => (await apiClient.get<Dashboard>(root, { params: { month }, signal })).data,
    // Preserve the month controls only across requests from the same signed-in account.
    placeholderData: (data, old) => owner && old?.queryKey[1] === owner ? data : undefined,
    gcTime: 0, retry: false, refetchInterval: 60_000,
  });
}

export function useNearby(city: string) {
  const owner = useOwner();
  const client = useQueryClient();
  const areaKey = ['initiative-area', owner];
  const query = useQuery({
    queryKey: [...areaKey, city],
    enabled: !!owner && !!city,
    queryFn: async ({ signal }) => (await apiClient.get<Area>(root + 'nearby/', { signal })).data,
    retry: false, staleTime: 300_000,
  });
  const save = useMutation({
    mutationFn: async (name: string) => {
      const url = root + 'nearby/';
      const config = { params: { owner_id: owner } };
      return (name ? await apiClient.put<Area>(url, { city: name }, config) : await apiClient.delete<Area>(url, config)).data;
    },
    onSuccess: async area => {
      await client.cancelQueries({ queryKey: areaKey });
      client.removeQueries({ queryKey: areaKey });
      client.setQueryData([...areaKey, area.city], area);
      client.setQueriesData<{ city: string }>({ queryKey: ['initiative', owner, 'home'] },
        old => old ? { ...old, city: area.city } : old);
      client.setQueriesData<Dashboard>({ queryKey: ['initiative', owner, 'dashboard'] },
        old => old ? { ...old, city: area.city } : old);
      await client.invalidateQueries({ queryKey: ['initiative', owner, 'dashboard'] });
    },
  });
  return { query, save };
}
