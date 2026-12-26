import type { Event } from '@/types';

export function eventPath(event: Event & { canonical_slug?: string }): string {
  const key = event.canonical_slug || event.slug || String(event.id);
  return '/wydarzenia/' + encodeURIComponent(key);
}

export function plainDescription(event: Event): string {
  const source = event.meta_description || event.description || event.title;
  const text = source.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ').trim() || event.title;
  return text.length > 160 ? text.slice(0, 157).trimEnd() + '…' : text;
}

function publicDate(value?: string, dateOnly = false) {
  if (!value || !/^\d{4}-\d\d-\d\d(?:T|$)/.test(value) || !Number.isFinite(Date.parse(value))) return;
  const date = value.slice(0, 10);
  if (new Date(date).toISOString().slice(0, 10) !== date) return;
  // API zwraca czas z przesunięciem Warszawy. Nie interpretuj lokalnej godziny w strefie serwera.
  if (dateOnly || value.length === 10) return date;
  return /(?:Z|[+-]\d\d:\d\d)$/.test(value) ? value : undefined;
}

export function eventStructuredData(event: Event, origin: string) {
  if (!event.visible || event.status !== 'public' || event.is_permanent) return null;
  const term = event.recurrence ? event.next_occurrence : undefined;
  const start = event.recurrence ? term?.start : event.start_date;
  const finish = event.recurrence ? term?.end : event.end_date;
  const startDate = publicDate(start, event.start_time_unknown);
  if (!startDate) return null;
  const endDate = publicDate(finish, event.end_time_unknown);
  const validEnd = endDate && (startDate.length === 10 || endDate.length === 10
    ? endDate.slice(0, 10) >= startDate.slice(0, 10)
    : Date.parse(endDate) >= Date.parse(startDate));
  const url = new URL(eventPath(event), origin).href;
  const place = event.location;
  const venue = place?.city && event.location_type !== 'online' && event.location_type !== 'nationwide' ? {
    '@type': 'Place',
    name: [place.address, place.city].filter(Boolean).join(', '),
    address: {
      '@type': 'PostalAddress',
      addressLocality: place.city,
      addressCountry: place.country || undefined,
      streetAddress: place.address || undefined,
      postalCode: place.postal_code || undefined,
    },
  } : undefined;
  const online = ['online', 'hybrid', 'broadcast'].includes(event.location_type || '') || event.online_event;
  // Link z danymi dostępu do transmisji nie powinien trafić do metadanych.
  const virtual = online ? { '@type': 'VirtualLocation', url } : undefined;
  const image = [event.image, event.image_thumbnail].find(src => /^https?:\/\//.test(src || ''));
  const mode = venue && online ? 'MixedEventAttendanceMode' : online ? 'OnlineEventAttendanceMode' : 'OfflineEventAttendanceMode';
  return {
    '@context': 'https://schema.org',
    '@type': 'Event',
    name: event.title,
    url,
    description: plainDescription(event),
    startDate,
    ...(validEnd ? { endDate } : {}),
    eventAttendanceMode: 'https://schema.org/' + mode,
    location: venue && virtual ? [venue, virtual] : venue || virtual,
    image,
    organizer: event.organizer ? { '@type': 'Organization', name: event.organizer } : undefined,
    isAccessibleForFree: event.event_type === 'free' ? true : undefined,
  };
}

export function eventJsonLd(event: Event, origin: string) {
  const data = eventStructuredData(event, origin);
  return data ? JSON.stringify(data).replace(/</g, '\\u003c') : null;
}
