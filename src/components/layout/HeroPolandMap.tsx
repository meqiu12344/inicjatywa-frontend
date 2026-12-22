'use client';

import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { TrackedEventLink } from '@/components/events/TrackedEventLink';
import { when } from '@/components/initiative/DiscoveryCards';
import { groupEvents, zoomGroup } from '@/components/maps/events/groups';
import styles from '@/components/maps/events/map.module.css';
import { useEventMap, type MapEvent } from '@/lib/api/eventMap';
import { useAuthStore, useHydration } from '@/stores/authStore';

const colors: Record<string, string> = {
  'rekolekcje': '#10b981',
  'dzień skupienia': '#10b981',
  'pielgrzymka': '#eab308',
  'spotkanie modlitewne / uwielbienie': '#8b5cf6',
  'koncert': '#f59e0b',
  'warsztaty': '#3b82f6',
  'konferencja': '#ec4899',
  'wydarzenie charytatywne': '#14b8a6',
};

const poland: L.LatLngBoundsExpression = [[49.0, 14.1], [54.9, 24.2]];

function pinIcon(events: MapEvent[], promoted: boolean) {
  if (events.length > 1) {
    return L.divIcon({
      className: [styles.pin, styles.group, promoted && styles.promo].filter(Boolean).join(' '),
      iconSize: [38, 38], iconAnchor: [19, 19], html: String(events.length),
    });
  }
  const color = promoted ? '#ffcb55' : colors[events[0].category?.toLowerCase()] ?? '#60a5fa';
  return L.divIcon({
    className: 'hero-pin',
    html: `
      <svg viewBox="-4 0 36 36" fill="${color}" width="28" height="28" style="filter: drop-shadow(0 2px 6px rgba(0,0,0,0.6));">
        <path d="M14,0 C21.732,0 28,5.641 28,12.6 C28,23.963 14,36 14,36 C14,36 0,24.064 0,12.6 C0,5.641 6.268,0 14,0 Z"/>
        ${promoted ? '<path fill="#673100" d="M14 4l2.4 5 5.6.8-4 4 1 5.5-5-2.6-5 2.6 1-5.5-4-4 5.6-.8z"/>' : '<circle fill="white" cx="14" cy="12" r="5"/>'}
      </svg>`,
    iconSize: [28, 28],
    iconAnchor: [14, 28],
  });
}

// On narrow screens the map sits below the search form. On desktop keep Poland on the right.
function inset(map: L.Map) {
  const width = map.getSize().x;
  return L.point(width >= 1024 ? Math.round(width * 0.53) : 0, 0);
}

function padding(map: L.Map) {
  return { topLeft: inset(map).add([28, 60]), bottomRight: L.point(32, 96) };
}

function frame(map: L.Map) {
  const { topLeft, bottomRight } = padding(map);
  map.fitBounds(poland, { paddingTopLeft: topLeft, paddingBottomRight: bottomRight, animate: false });
}

type Selection = { node: HTMLDivElement; events: MapEvent[] };

function Place({ events }: { events: MapEvent[] }) {
  return (
    <div className="max-h-44 w-56 divide-y divide-slate-200 overflow-y-auto overscroll-contain text-sm">
      {[...events].sort((a, b) => Number(b.promoted) - Number(a.promoted)).map(event => (
        <TrackedEventLink key={event.id} event={event} prefetch={false}
          href={'/wydarzenia/' + (event.slug ? encodeURIComponent(event.slug) + '-' : '') + event.id}
          className="block break-words py-2 pr-2 hover:underline">
          {event.promoted && <span className="block text-xs font-semibold text-amber-800">★ Promowane</span>}
          <strong className="text-primary-800">{event.title}</strong>
          <span className="block text-xs text-slate-600">{event.city} · {when(event)}</span>
        </TrackedEventLink>
      ))}
    </div>
  );
}

function PolandMap({ owner }: { owner?: number }) {
  const host = useRef<HTMLDivElement>(null);
  const current = useRef<L.Map | null>(null);
  const [place, setPlace] = useState<Selection | null>(null);
  const { data, isError, refetch } = useEventMap(owner, '', 25, 'all');
  const events = data?.events;

  useEffect(() => {
    if (!host.current) return;
    const map = L.map(host.current, {
      minZoom: 2, maxZoom: 18, zoomSnap: 0.25, zoomAnimation: false,
      scrollWheelZoom: false, dragging: !L.Browser.mobile,
      zoomControl: false, attributionControl: false,
    });
    current.current = map;
    frame(map);
    L.control.zoom({ position: 'topright', zoomInTitle: 'Przybliż', zoomOutTitle: 'Oddal' }).addTo(map);
    L.control.attribution({ position: 'bottomright', prefix: false }).addTo(map);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19,
    }).addTo(map);

    const observer = new ResizeObserver(() => {
      map.invalidateSize({ animate: false });
      frame(map);
    });
    observer.observe(host.current);
    return () => {
      observer.disconnect();
      map.remove();
      current.current = null;
    };
  }, []);

  useEffect(() => {
    const map = current.current;
    if (!map || !events) return;
    const markers = L.layerGroup().addTo(map);
    const draw = () => {
      map.closePopup();
      markers.clearLayers();
      for (const { events: points } of groupEvents(map, events)) {
        const promoted = points.some(event => event.promoted);
        const title = points.length > 1 ? 'Liczba wydarzeń: ' + points.length : points[0].title;
        const marker = L.marker(points[0], {
          title, icon: pinIcon(points, promoted), keyboard: true, riseOnHover: true,
        }).addTo(markers);
        marker.getElement()?.setAttribute('aria-label', title + (promoted ? ' · promowane' : ''));
        marker.on('click', () => {
          if (zoomGroup(map, points, padding(map))) return;
          setPlace({ events: points, node: document.createElement('div') });
        });
      }
    };
    draw();
    map.on('zoomend', draw);
    return () => {
      map.off('zoomend', draw);
      markers.remove();
    };
  }, [events]);

  // Open after the portal renders so Leaflet measures the full list and pans it into view.
  useEffect(() => {
    const map = current.current;
    if (!place || !map) return;
    const popup = L.popup({
      offset: [0, -22], autoPanPaddingTopLeft: inset(map).add([12, 42]),
      autoPanPaddingBottomRight: [16, 76], autoPan: true,
    }).setLatLng(place.events[0]).setContent(place.node).openOn(map);
    const close = () => setPlace(null);
    popup.on('remove', close);
    return () => { popup.off('remove', close); popup.remove(); };
  }, [place]);

  return (
    <>
      <div ref={host} role="region" aria-label="Mapa wydarzeń w Polsce" className={styles.heroMap + ' absolute inset-0 z-0'} />
      {place && createPortal(<Place events={place.events} />, place.node)}
      {isError && (
        <button type="button" className="absolute bottom-24 right-4 z-10 rounded-xl bg-white px-3 py-2 text-sm text-slate-900 shadow"
          onClick={() => refetch()}>Nie udało się pobrać wydarzeń. Spróbuj ponownie</button>
      )}
    </>
  );
}

export default function HeroPolandMap() {
  const hydrated = useHydration();
  const owner = useAuthStore(state => state.isAuthenticated ? state.user?.id : undefined);
  return hydrated ? <PolandMap key={owner ?? 'guest'} owner={owner} /> : null;
}
