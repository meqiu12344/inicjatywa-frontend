'use client';

import Image from 'next/image';
import { useState } from 'react';
import { clsx } from 'clsx';
import { ArrowRight, CalendarDays, MapPin, Medal, Ticket, Wifi } from 'lucide-react';
import { EventPoster, posterLoader } from '@/components/events/EventPoster';
import { TrackedEventLink } from '@/components/events/TrackedEventLink';
import { getPlaceLabel, getRemoteLabel } from '@/lib/eventUtils';
import { formatEventWhen } from '@/lib/eventWhen';
import type { EventListItem } from '@/types';

const badges = {
  bronze: { label: 'Brązowy', style: 'bg-orange-50 text-orange-900' },
  silver: { label: 'Srebrny', style: 'bg-slate-100 text-slate-700' },
  gold: { label: 'Złoty', style: 'bg-amber-100 text-amber-900' },
};

interface PromotedEventCardProps {
  event: EventListItem;
  count: number;
  price?: string;
}

export function PromotedEventCard({ event, count, price }: PromotedEventCardProps) {
  const single = count === 1;
  const pair = count === 2;
  const expanded = single || pair;
  const badge = event.promotion_level && badges[event.promotion_level];
  const image = event.image || event.image_thumbnail;
  const [failed, setFailed] = useState<string>();
  const loader = image && failed !== image ? posterLoader(image) : undefined;
  const when = formatEventWhen(event);
  const remote = getRemoteLabel(event);
  const place = getPlaceLabel(event, single);
  const location = [place, remote].filter(Boolean).join(' · ');
  const LocationIcon = remote && !place ? Wifi : MapPin;

  return (
    <TrackedEventLink
      event={event}
      href={`/wydarzenia/${event.slug}`}
      className={clsx(
        'group min-w-0 shrink-0 snap-start rounded-2xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-700',
        single ? 'w-full' : 'w-[min(83%,19rem)] sm:w-72',
        pair && 'min-[564px]:flex-1',
        count === 3 && 'md:flex-1',
        count === 4 && 'lg:flex-1'
      )}
    >
      <article className={clsx(
        'flex h-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition-shadow group-hover:shadow-md',
        single && 'md:flex-row',
        pair && 'lg:flex-row',
        expanded && 'bg-gradient-to-tr from-primary-50 via-white to-white'
      )}>
        {expanded && image ? (
          // Let the actual artwork set the width. The height cap keeps tall posters
          // compact, while a landscape banner can occupy half of a wide card.
          <div className={clsx(
            'flex shrink-0 items-center justify-center px-3 pt-3',
            single
              ? 'sm:px-4 sm:pt-4 md:max-w-[52%] md:pb-4 md:pr-0'
              : 'lg:max-w-[46%] lg:pb-3 lg:pr-0'
          )}>
            <Image
              src={image}
              loader={loader}
              onError={loader ? () => setFailed(image) : undefined}
              loading="lazy"
              alt=""
              width={960}
              height={1200}
              sizes={single
                ? '(min-width: 1280px) 620px, (min-width: 768px) 52vw, 100vw'
                : '(min-width: 1280px) 264px, (min-width: 1024px) 23vw, (min-width: 564px) 50vw, 304px'}
              className={clsx(
                'h-auto w-auto max-w-full rounded-lg object-contain shadow-sm',
                single ? 'max-h-[28rem] md:max-h-[25rem] lg:max-h-[28rem]' : 'max-h-80'
              )}
            />
          </div>
        ) : (
          <div className={clsx(
            'relative shrink-0 overflow-hidden bg-slate-100',
            single && 'h-72 sm:h-80 md:h-auto md:min-h-[22rem] md:w-[35%] lg:min-h-[25rem]',
            pair && 'h-72 sm:h-80 lg:h-auto lg:min-h-80 lg:w-[38%]',
            !expanded && 'aspect-[1/1.414] max-h-[26rem]'
          )}>
            {image ? (
              <EventPoster src={image} alt="" sizes={count < 5 ? '(min-width: 768px) 33vw, 288px' : '288px'} />
            ) : (
              <div className="absolute inset-0 grid place-items-center bg-gradient-to-br from-primary-100 to-primary-200">
                <CalendarDays aria-hidden className="h-16 w-16 text-primary-700" strokeWidth={1.25} />
              </div>
            )}
          </div>
        )}

        <div className={clsx(
          'flex min-w-0 flex-1 flex-col items-start [overflow-wrap:anywhere]',
          single ? 'justify-center gap-4 p-5 sm:p-8 lg:px-12' : 'gap-3 p-4',
          pair && 'lg:p-5 xl:p-6'
        )}>
          {(badge || event.is_fully_booked) && (
            <div className="flex flex-wrap gap-2 text-xs font-semibold">
              {badge && (
                <span className={clsx('inline-flex items-center gap-1 rounded-full px-2.5 py-1', badge.style)}>
                  <Medal aria-hidden className="h-4 w-4" /> {badge.label}
                </span>
              )}
              {event.is_fully_booked && (
                <span className="rounded-full bg-rose-50 px-2.5 py-1 text-rose-800">Brak miejsc</span>
              )}
            </div>
          )}
          <h3 className={clsx(
            'line-clamp-2 font-bold leading-tight text-slate-900 transition-colors group-hover:text-primary-800',
            single ? 'text-2xl lg:text-3xl 2xl:text-4xl' : 'text-lg',
            pair && 'xl:text-xl'
          )}>
            {event.title}
          </h3>
          {expanded && event.short_description && (
            <p className={clsx(
              'max-w-prose text-sm leading-relaxed text-slate-600',
              single ? 'line-clamp-3 lg:text-base' : 'line-clamp-2'
            )}>{event.short_description}</p>
          )}
          <div className={clsx(
            'flex w-full flex-col gap-2 text-sm text-slate-700',
            single && 'lg:flex-row lg:flex-wrap lg:gap-x-6 lg:gap-y-3 lg:text-base',
            !expanded && 'mt-auto'
          )}>
            {when && (
              <p className="flex items-start gap-2">
                <CalendarDays aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-primary-700" />
                {when}
              </p>
            )}
            {location && (
              <p className="flex items-start gap-2">
                <LocationIcon aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-primary-700" />
                {location}
              </p>
            )}
            {price && (
              <p className="flex items-start gap-2 font-semibold">
                <Ticket aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-primary-700" />
                {price}
              </p>
            )}
          </div>
          {expanded && (
            <span className={clsx(
              'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-primary-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors group-hover:bg-primary-800',
              single ? 'mt-2 sm:px-6 sm:text-base' : 'mt-auto'
            )}>
              Zobacz wydarzenie <ArrowRight aria-hidden className="h-4 w-4 shrink-0" />
            </span>
          )}
        </div>
      </article>
    </TrackedEventLink>
  );
}
