import { useQuery } from '@tanstack/react-query';
import { apiClient } from '@/lib/api/client';
import type { Report } from './report';

export class ReportIdentityError extends Error {}

export function useOrganizerReport(owner: number, days: number, consumer: 'dashboard' | 'academy' = 'dashboard') {
  // A slow personalization request must never time out the dashboard's own query.
  const optional = consumer === 'academy';
  return useQuery({
    queryKey: ['organizer-dashboard', owner, days, consumer],
    queryFn: async ({ signal }) => {
      const { data } = await apiClient.get<Report>('/statistics/organizer/dashboard/', {
        params: { timeframe: days }, signal, timeout: optional ? 12_000 : 0,
      });
      if (data.owner_id !== owner || data.timeframe_days !== days) throw new ReportIdentityError('Zmieniono konto lub okres raportu.');
      return data;
    },
    staleTime: 60_000,
    gcTime: 0,
    retry: false,
  });
}
