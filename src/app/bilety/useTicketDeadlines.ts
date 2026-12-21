import { useEffect, useReducer } from 'react';
import { offsetTime } from '@/lib/ticketSales';

// Odśwież aktywne przyciski również wtedy, gdy klient pozostawił stronę otwartą.
export function useTicketDeadlines(...dates: (string | null | undefined)[]) {
  const [tick, refresh] = useReducer(value => value + 1, 0);
  const now = Date.now();
  const next = dates.reduce<number>((first, value) => {
    const time = offsetTime(value);
    return time > now ? Math.min(first, time) : first;
  }, Infinity);
  useEffect(() => {
    if (!Number.isFinite(next)) return;
    const timeout = window.setTimeout(refresh, Math.min(Math.max(0, next - Date.now()), 86400000));
    return () => window.clearTimeout(timeout);
  }, [next, tick]);
}
