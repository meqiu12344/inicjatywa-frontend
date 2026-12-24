import type { EventListItem } from '@/types';
import { formatPln } from '@/lib/utils/polish';

export type SearchView = 'list' | 'grid';
export const viewKey = 'ik.search.view';

export function validView(value: string | null): SearchView | null {
  return value === 'grid' || value === 'list' ? value : null;
}

export function savedView(): SearchView | null {
  try {
    return validView(window.localStorage.getItem(viewKey));
  } catch {
    return null;
  }
}

export function rememberView(view: SearchView) {
  try {
    window.localStorage.setItem(viewKey, view);
  } catch {
    // When storage is unavailable, the current link still retains the view.
  }
}

export function searchPrice(event: Pick<EventListItem, 'event_type' | 'ticket_price'>) {
  switch (event.event_type) {
    case 'paid': {
      const amount = Number(event.ticket_price);
      return Number.isFinite(amount) && amount > 0 ? formatPln(amount) : 'Płatne';
    }
    case 'platform': return 'Ceny biletów w szczegółach';
    case 'free': return 'Bezpłatne';
    case 'voluntary': return 'Dobrowolna wpłata';
    case 'ask_organizer': return 'Zapytaj o cenę';
    default: return 'Brak informacji o cenie';
  }
}
