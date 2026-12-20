import { useQuery } from '@tanstack/react-query';
import { apiClient } from '@/lib/api/client';
import type { Report } from './report';

export function useOrganizerReport(owner: number, days: number) {
  return useQuery({
    queryKey: ['organizer-dashboard', owner, days],
    queryFn: async ({ signal }) => {
      const { data } = await apiClient.get<Report>('/statistics/organizer/dashboard/', { params: { timeframe: days }, signal });
      if (data.owner_id !== owner || data.timeframe_days !== days) throw new Error('Zmieniono konto lub okres raportu.');
      return data;
    },
    staleTime: 60_000,
    gcTime: 0,
    retry: false,
  });
}
