'use client';

import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiClient } from '@/lib/api/client';
import { offsetTime, supportsTicketMode, TICKET_SALES_ENABLED, type TicketCatalog } from '@/lib/ticketSales';

type Catalog = TicketCatalog & {
  server_time?: string;
  event: TicketCatalog['event'] & { entry_closes_at?: string | null };
};

const POLL = 30_000;

export function catalogTime(data: Catalog | undefined, received: number, now = Date.now()) {
  const server = offsetTime(data?.server_time);
  return Number.isFinite(server) ? server + Math.max(0, now - received) : now;
}

// Zegar wyznacza tylko moment następnego odczytu. O sprzedaży i cenie decyduje serwer.
export function catalogRefreshAfter(data: Catalog, received: number, now = Date.now()) {
  if (!supportsTicketMode(data.checkout_mode)) return false;
  const snapshot = catalogTime(data, received, received);
  const eventEnd = offsetTime(data.event.entry_closes_at);
  if (eventEnd <= snapshot) return false;
  let next = Infinity;
  for (const ticket of data.ticket_types) {
    const start = offsetTime(ticket.sales_start);
    const end = offsetTime(ticket.sales_end);
    if (end <= snapshot || start >= eventEnd) continue;
    if (start > snapshot) {
      next = Math.min(next, start);
    } else {
      // Również przy zerowej dostępności. Inne zamówienie może zwolnić rezerwację.
      next = Math.min(next, snapshot + POLL);
      if (end > snapshot) next = Math.min(next, end);
    }
  }
  if (!Number.isFinite(next)) return false;
  if (eventEnd > snapshot) next = Math.min(next, eventEnd);
  // Nie przesuwaj terminu przy kolejnych renderach formularza.
  return Math.max(100, Math.min(86_400_000, next - catalogTime(data, received, now)));
}

export function useTicketCatalog(eventId: number | undefined, enabled: boolean) {
  const active = enabled && Number.isSafeInteger(eventId) && Number(eventId) > 0;
  const refresh = active && TICKET_SALES_ENABLED;
  const query = useQuery({
    queryKey: ['ticket-catalog', eventId],
    queryFn: async ({ signal }) => {
      const response = await apiClient.get<Catalog>(`/tickets/event/${eventId}/types/`, { signal });
      return response.data;
    },
    enabled: active,
    staleTime: 0,
    refetchOnWindowFocus: refresh,
    refetchOnReconnect: refresh,
    refetchIntervalInBackground: false,
    refetchInterval: ({ state }) => {
      if (!refresh || state.fetchStatus !== 'idle' || !state.data) return false;
      if (state.status === 'error') return POLL;
      return catalogRefreshAfter(state.data, state.dataUpdatedAt);
    },
  });
  const { refetch, dataUpdatedAt } = query;
  useEffect(() => {
    if (!refresh) return;
    // React Query obsługuje visibilitychange. Powrót z innego okna lub historii
    // przeglądarki nie zawsze wywołuje zmianę widoczności dokumentu.
    const resume = () => {
      if (!document.hidden && Date.now() - dataUpdatedAt >= 1000) void refetch({ cancelRefetch: false });
    };
    const restore = (event: PageTransitionEvent) => { if (event.persisted) resume(); };
    window.addEventListener('focus', resume);
    window.addEventListener('pageshow', restore);
    return () => {
      window.removeEventListener('focus', resume);
      window.removeEventListener('pageshow', restore);
    };
  }, [refresh, refetch, dataUpdatedAt]);
  return query;
}
