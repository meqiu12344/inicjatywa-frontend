'use client';

import dynamic from 'next/dynamic';
import { useMemo, useRef, useState } from 'react';
import { ArrowRight, CalendarDays, ChevronLeft, ChevronRight, Heart, MapPin, Navigation, Sparkles, Star } from 'lucide-react';
import { TrackedEventLink } from '@/components/events/TrackedEventLink';
import { EventPoster } from '@/components/events/EventPoster';
import { WatchButton } from '@/components/initiative/WatchButtons';
import { DiscoveryCard, eventPoster, price, when } from '@/components/initiative/DiscoveryCards';
import { useInitiativeState } from '@/lib/api/initiative';
import { radii, type Radius } from '@/lib/api/homeDiscovery';
import { aroundDevice, useEventMap, type MapEvent, type Point } from '@/lib/api/eventMap';
import { getErrorMessage } from '@/lib/api/client';
import type { AreaFilters } from '@/lib/areaFilters';
import styles from './map.module.css';

const MapCanvas = dynamic(() => import('./MapCanvas'), {
  ssr: false, loading: () => <div role="status" className={styles.canvas + ' flex items-center justify-center bg-sky-50 text-primary-800'}>Wczytuję mapę…</div>,
});
const arrow = 'inline-flex size-10 items-center justify-center rounded-full border border-slate-200 bg-white text-primary-700 hover:bg-primary-50';
const muted = 'flex items-start gap-2 text-sm text-slate-600';
const link = 'inline-flex min-h-10 items-center gap-1 font-semibold text-primary-700 hover:underline';
const empty: MapEvent[] = [];
const toolbar = 'mb-2 flex min-h-10 flex-wrap items-center gap-2 sm:mb-3';
const frame = 'grid min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm lg:grid-cols-[minmax(0,1fr)_minmax(320px,32%)]';

export function MapPending({ map }: { map: boolean }) {
  return (
    <div className="min-w-0">
      <p role="status" className={toolbar + ' text-sm text-slate-700'}>Szukam wydarzeń na mapie…</p>
      {map && (
        <div className={styles.mapArea} aria-hidden="true">
          <div className={frame}>
            <div className={styles.canvas + ' bg-sky-50'} />
            <div className={styles.preview + ' space-y-4 p-5 motion-safe:animate-pulse'}>
              <div className="h-10 w-1/3 rounded-lg bg-slate-100" />
              <div className="h-32 rounded-xl bg-slate-100" />
              <div className="h-5 w-3/4 rounded bg-slate-100" />
              <div className="h-4 w-1/2 rounded bg-slate-100" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

type Props = {
  owner?: number;
  city: string;
  device?: Point | null;
  scope: AreaFilters;
  radius: Radius;
  map: boolean;
  changeRadius: (km: Radius) => void;
  resetScope: () => void;
};

function Details({ event }: { event: MapEvent }) {
  const poster = eventPoster(event);
  const cost = price(event);
  return (
    <div key={event.id} className={styles.detail}>
      <div className="flex min-w-0 items-start gap-3 lg:block">
        <div className="relative flex aspect-[1/1.414] w-[25%] max-w-24 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-primary-50 text-primary-500 lg:mb-3 lg:h-40 lg:w-full lg:max-w-none">
          {poster ? <EventPoster src={poster} sizes="(min-width:1024px) 360px, 96px" alt="" /> : <CalendarDays size={30} aria-hidden />}
        </div>
        <div className="min-w-0 flex-1 space-y-1.5 break-words">
          <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold">
            {event.promoted && <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-1 text-amber-900"><Star size={12} aria-hidden /> Promowane</span>}
            {event.recommended && <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 px-2 py-1 text-violet-800"><Sparkles size={12} aria-hidden /> Dla Ciebie</span>}
            {event.category && <span className="text-primary-700">{event.category}</span>}
          </div>
          <h3 className="text-base font-bold leading-snug text-slate-900 sm:text-lg">{event.title}</h3>
          {event.organizer && <p className="text-xs text-slate-500">{event.organizer}</p>}
          <p className={muted}><CalendarDays size={16} className="mt-0.5 shrink-0 text-primary-600" aria-hidden /> {when(event)}</p>
          <p className={muted}><MapPin size={16} className="mt-0.5 shrink-0 text-primary-600" aria-hidden /> {event.place || event.city}</p>
          <p className="flex flex-wrap gap-x-3 text-sm font-semibold text-slate-700">
            {cost && <span className={event.event_type === 'free' ? 'text-emerald-700' : ''}>{cost}</span>}
            {event.distance_km != null && <span>{event.distance_km.toLocaleString('pl-PL', { maximumFractionDigits: 1 })} km</span>}
          </p>
        </div>
      </div>
      <div className="mt-auto flex flex-wrap items-center justify-center gap-x-3 gap-y-1 pt-3">
        <TrackedEventLink event={event} prefetch={false}
          href={'/wydarzenia/' + (event.slug ? encodeURIComponent(event.slug) + '-' : '') + event.id}
          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary-700 px-3 text-sm font-semibold text-white hover:bg-primary-800">
          Zobacz wydarzenie <ArrowRight size={16} aria-hidden />
        </TrackedEventLink>
        <a href={'https://www.google.com/maps/dir/?api=1&destination=' + event.lat + '%2C' + event.lng}
          target="_blank" rel="noopener noreferrer" className={link + ' text-sm'}>
          <Navigation size={15} aria-hidden /> Wyznacz trasę
        </a>
      </div>
    </div>
  );
}

function MapResults({ events, center, radius }: { events: MapEvent[]; center: Point | null; radius: Radius }) {
  const card = useRef<HTMLElement>(null);
  const [picked, setPicked] = useState<number>();
  const [place, setPlace] = useState<number[] | null>(null);
  const matching = place ? events.filter(event => place.includes(event.id)) : events;
  const pool = matching.length ? matching : events;
  const index = Math.max(0, pool.findIndex(event => event.id === picked));
  const selected = pool[index];
  function step(delta: number) {
    setPicked(pool[(index + delta + pool.length) % pool.length].id);
  }
  return (
    <div className={frame}>
      <MapCanvas events={events} center={center} radius={radius} selected={selected.id}
        onPick={ids => {
          setPlace(ids.length > 1 ? ids : null);
          setPicked(ids[0]);
          if (window.matchMedia('(max-width: 1023px)').matches) {
            requestAnimationFrame(() => card.current?.scrollIntoView({ block: 'nearest' }));
          }
        }} />
      <article ref={card} className={styles.preview + ' flex min-w-0 flex-col px-3 pb-2 sm:px-4'}>
        <div className="flex min-h-14 items-center justify-between gap-1.5 text-sm text-slate-600">
          <div className="relative h-[60px] w-[52px] shrink-0">
            <WatchButton kind="event" id={selected.id} slug={selected.slug} compactTitle={selected.title} />
          </div>
          <span aria-live="polite" aria-atomic="true" className="mr-auto text-xs font-semibold">
            {place && matching.length ? 'W tym miejscu' : 'Wydarzenie'} {index + 1} z {pool.length}
          </span>
          {pool.length > 1 && <>
            <button type="button" className={arrow} aria-label="Poprzednie wydarzenie" onClick={() => step(-1)}><ChevronLeft size={17} aria-hidden /></button>
            <button type="button" className={arrow} aria-label="Następne wydarzenie" onClick={() => step(1)}><ChevronRight size={17} aria-hidden /></button>
          </>}
        </div>
        {place && <button type="button" onClick={() => setPlace(null)} className={link + ' self-start text-sm'}>Wszystkie miejsca</button>}
        <Details event={selected} />
      </article>
    </div>
  );
}

function EventList({ events }: { events: MapEvent[] }) {
  const [limit, setLimit] = useState(12);
  return (
    <>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {events.slice(0, limit).map(event => <DiscoveryCard key={event.id} event={event} />)}
      </div>
      {limit < events.length && <button type="button" className={link + ' mt-2'} onClick={() => setLimit(limit + 12)}>Pokaż więcej ({events.length - limit})</button>}
    </>
  );
}

export default function EventExplorer({ owner, city, device, map, radius, scope, changeRadius, resetScope }: Props) {
  const query = useEventMap(owner, city, radius, scope);
  const watched = useInitiativeState();
  const [favorites, setFavorites] = useState(false);
  const [recommended, setRecommended] = useState(false);
  const [category, setCategory] = useState('');
  const prefs = query.data?.has_preferences;
  const source = query.data?.events ?? empty;
  const area = useMemo(() => device ? aroundDevice(source, device, radius) : source, [device, radius, source]);
  const categories = useMemo(() => [...new Set(area.map(e => e.category).filter(Boolean))].sort((a,b) => a.localeCompare(b, 'pl')), [area]);
  const ids = watched.data?.event_ids;
  const events = useMemo(() => area.filter(e =>
    (!category || category === e.category) && (!favorites || ids?.includes(e.id)) && (!recommended || !prefs || e.recommended)
  ), [area, category, favorites, ids, recommended, prefs]);

  if (query.isPending) return <MapPending map={map} />;
  if (query.isError) return (
    <div className="min-w-0">
      <p className={toolbar + ' text-sm font-semibold text-slate-700'}>Wyniki niedostępne</p>
      <div className={map ? styles.mapArea : undefined}>
        <p role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
          {getErrorMessage(query.error, 'Nie udało się pobrać wydarzeń.')} <button type="button" className={link} onClick={() => void query.refetch()}>Spróbuj ponownie</button>
        </p>
      </div>
    </div>
  );
  const filter = 'inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 aria-pressed:border-primary-600 aria-pressed:bg-primary-50 aria-pressed:text-primary-800';
  const center = device ?? query.data.center;
  return (
    <div className="min-w-0">
      <div className={toolbar}>
        <p role="status" className="mr-auto text-xs font-semibold text-slate-700 sm:text-sm"><span className="hidden sm:inline">Liczba wydarzeń</span><span className="sm:hidden">Wydarzenia</span> <span className="ml-1 rounded-full bg-primary-100 px-2 py-1 text-primary-800">{events.length}</span></p>
        {(categories.length > 1 || category) && (
          <select aria-label="Kategoria" value={category} className={filter + ' min-w-0 max-w-[55%] truncate sm:max-w-xs'} onChange={e => setCategory(e.target.value)}>
            <option value="">Wszystkie kategorie</option>
            {category && !categories.includes(category) && <option value={category}>{category}</option>}
            {categories.map(name => <option key={name}>{name}</option>)}
          </select>
        )}
        {owner && <>
          {prefs && <button type="button" className={filter} aria-pressed={recommended} onClick={() => setRecommended(!recommended)}><Sparkles size={16} aria-hidden /> Dla Ciebie</button>}
          <button type="button" disabled={watched.isPending} className={filter} aria-pressed={favorites} onClick={() => setFavorites(!favorites)}>
            <Heart size={16} className="text-rose-600" aria-hidden /> Obserwowane
          </button>
        </>}
      </div>
      <div className={map ? styles.mapArea : undefined}>
        {favorites && watched.isError ? <p role="alert">Nie udało się wczytać obserwowanych. <button type="button" className={link} onClick={() => void watched.refetch()}>Ponów</button></p>
          : events.length ? (map
            ? <MapResults key={[city, device ? 'gps' : '', radius, scope.period, scope.free, scope.newest, category, favorites, recommended].join('/')} events={events} center={center} radius={radius} />
            : <EventList events={events} />)
            : <div role="status" className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-700">
              <p>Brak wydarzeń z lokalizacją dla wybranych kryteriów.</p>
              <div className="mt-2 flex flex-wrap gap-x-4">
                {center && radius < 100 && <button type="button" className={link} onClick={() => changeRadius(radii[radii.indexOf(radius) + 1])}>
                  Zwiększ promień do {radii[radii.indexOf(radius) + 1]} km
                </button>}
                {(favorites || recommended || category || scope.period !== 'all' || scope.free || scope.newest) &&
                  <button type="button" className={link} onClick={() => { setCategory(''); setFavorites(false); setRecommended(false); resetScope(); }}>Wyczyść filtry</button>}
              </div>
            </div>}
      </div>
    </div>
  );
}
