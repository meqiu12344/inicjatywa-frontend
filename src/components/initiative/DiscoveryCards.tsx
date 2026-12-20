'use client';

import { useState } from 'react';
import { CalendarDays, ChevronDown, MapPin } from 'lucide-react';
import { EventPoster } from '@/components/events/EventPoster';
import { TrackedEventLink } from '@/components/events/TrackedEventLink';
import { WatchButton } from './WatchButtons';
import type { DiscoveryEvent } from '@/lib/api/homeDiscovery';
import { getPublicApiBaseUrl } from '@/lib/env';
import { eventStamp } from '@/lib/eventCalendar';
import { formatPln } from '@/lib/utils/polish';

const date = new Intl.DateTimeFormat('pl-PL', {
  timeZone: 'Europe/Warsaw', day: 'numeric', month: 'short', year: 'numeric',
});
const distance = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 1 });

export function when(event: DiscoveryEvent) {
  if (!event.start) return 'Wydarzenie stałe';
  const start = eventStamp(event.start);
  const end = event.end ? eventStamp(event.end) : null;
  const day = date.format(new Date(event.start));
  if (end && event.end && end.day !== start.day) {
    return day + ' – ' + date.format(new Date(event.end));
  }
  return event.start_time_unknown ? day : day + ' · ' + start.time;
}

export function price(event: DiscoveryEvent) {
  switch (event.event_type) {
    case 'free': return 'Bezpłatne';
    case 'voluntary': return 'Dobrowolna opłata';
    case 'paid': return event.ticket_price && Number(event.ticket_price) > 0 ? formatPln(event.ticket_price) : 'Płatne';
    case 'platform': return 'Płatne';
    default: return '';
  }
}

export function eventPoster(event: DiscoveryEvent) {
  // Older uploads are relative to the API host. Cloudinary URLs are already absolute.
  return event.image?.startsWith('/media/')
    ? new URL(event.image, getPublicApiBaseUrl()).href
    : event.image;
}

export function DiscoveryCard({ event }: { event: DiscoveryEvent }) {
  const cost = price(event);
  const km = event.distance_km;
  const poster = eventPoster(event);
  return (
    <article className="relative min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white transition hover:border-primary-300 hover:shadow-md">
      <TrackedEventLink
        event={event}
        href={'/wydarzenia/' + (event.slug ? encodeURIComponent(event.slug) + '-' : '') + event.id}
        prefetch={false}
        className="flex h-full gap-3 p-3 group rounded-2xl focus-visible:outline-offset-[-3px]"
      >
        <div className="relative flex w-[26%] max-w-24 shrink-0 self-start aspect-[1/1.414] items-center justify-center overflow-hidden rounded-xl bg-primary-50 text-primary-500">
          {poster ? <EventPoster src={poster} alt="" sizes="96px" /> : <CalendarDays size={28} aria-hidden />}
        </div>
        <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
          <span className="text-xs font-semibold text-primary-700">{when(event)}</span>
          <h3 className="line-clamp-2 break-words font-semibold leading-snug text-slate-900 group-hover:text-primary-700">{event.title}</h3>
          {event.organizer && <span className="line-clamp-1 max-w-full text-xs text-slate-600">{event.organizer}</span>}
          <div className="mt-auto w-full min-h-10 pr-10 flex flex-col justify-center gap-1 text-xs text-slate-600">
            {event.place && (
              <span className="flex items-center gap-1">
                <MapPin size={13} className="shrink-0" aria-hidden />
                <span className="truncate" title={event.place}>{event.place}</span>
              </span>
            )}
            <span className="flex flex-wrap gap-x-2 gap-y-1">
              {km != null && <span>{distance.format(km)} km</span>}
              {cost && <span className={event.event_type === 'free' ? 'font-semibold text-emerald-700' : 'font-medium'}>{cost}</span>}
            </span>
          </div>
        </div>
      </TrackedEventLink>
      <WatchButton kind="event" id={event.id} slug={event.slug} compactTitle={event.title} />
    </article>
  );
}

export function DiscoveryCards({ events }: { events: DiscoveryEvent[] }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <div>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {events.slice(0, expanded ? events.length : 3).map(event => (
          <DiscoveryCard key={event.id} event={event} />
        ))}
      </div>
      {events.length > 3 && (
        <div className="mt-2 text-center">
          <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}
            className="inline-flex min-h-10 items-center gap-1.5 px-3 text-sm font-semibold text-primary-700 hover:underline">
            {expanded ? 'Pokaż mniej' : 'Pokaż więcej (' + (events.length - 3) + ')'}
            <ChevronDown size={16} aria-hidden className={expanded ? 'rotate-180' : ''} />
          </button>
        </div>
      )}
    </div>
  );
}
