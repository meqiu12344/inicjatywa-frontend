export type Period = 'all' | 'today' | 'weekend';
export type Scope = Period | 'free' | 'new';
export type AreaFilters = { period: Period; free: boolean; newest: boolean };
export const defaultArea: AreaFilters = { period: 'all', free: false, newest: false };

export function scopeFor(area: AreaFilters): Scope {
  return area.period !== 'all' ? area.period : area.newest ? 'new' : area.free ? 'free' : 'all';
}

export function multipleFilters(area: AreaFilters) {
  return Number(area.period !== 'all') + Number(area.free) + Number(area.newest) > 1;
}

// Date queries select the correct occurrence of a recurring event. Only use
// the second list for the server's creation order, never for dates or IDs.
export function matchArea<T extends { id: number; event_type?: string }>(
  rows: T[], filters: AreaFilters, creationOrder?: { id: number }[],
): T[] {
  const events = filters.free ? rows.filter(event => event.event_type === 'free') : rows;
  if (!filters.newest || !creationOrder) return events;
  const ranks = new Map(creationOrder.map((event, index) => [event.id, index]));
  return [...events].sort((a, b) => (ranks.get(a.id) ?? ranks.size) - (ranks.get(b.id) ?? ranks.size));
}
