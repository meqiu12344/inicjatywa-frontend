import { isEventExpired } from '@/lib/eventUtils';
import { getOrganizerStatus } from '@/lib/organizerStatus';
import type { Event, EventListItem } from '@/types';

export const noMeeting = 'Brak kolejnego terminu w tym cyklu.';

// A full event can still publish a notice about unavailable places.
export function materialAccess(event: EventListItem | Event, owner: number) {
  const author = 'user' in event ? event.user?.id : event.organizer_id;
  if (author !== owner || event.status !== 'public' || ('visible' in event && !event.visible)) return 'unavailable';
  if (event.recurrence && !event.next_occurrence) return 'noMeeting';
  return getOrganizerStatus(event).code === 'public' && !isEventExpired(event) ? 'available' : 'unavailable';
}
