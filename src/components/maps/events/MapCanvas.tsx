'use client';

import { useEffect, useRef, useState } from 'react';
import { Maximize2 } from 'lucide-react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { MapEvent, Point } from '@/lib/api/eventMap';
import styles from './map.module.css';

type Props = {
  events: MapEvent[];
  center: Point | null;
  radius: number;
  selected: number;
  onPick: (ids: number[]) => void;
};
type Group = { point: L.Point; events: MapEvent[] };

// Group in projected (world) pixels so dragging the map never reshuffles markers.
function groupEvents(map: L.Map, events: MapEvent[]) {
  const size = 48;
  const cells = new Map<string, Group[]>();
  const groups: Group[] = [];
  for (const event of events) {
    const point = map.project(event);
    const x = Math.floor(point.x / size);
    const y = Math.floor(point.y / size);
    let match: Group | undefined;
    for (let dx = -1; dx <= 1 && !match; dx++) {
      for (let dy = -1; dy <= 1 && !match; dy++) {
        match = cells.get((x + dx) + ':' + (y + dy))?.find(g => point.distanceTo(g.point) < size);
      }
    }
    if (match) {
      match.events.push(event);
    } else {
      const group = { point, events: [event] };
      groups.push(group);
      const key = x + ':' + y;
      cells.set(key, [...(cells.get(key) ?? []), group]);
    }
  }
  return groups;
}

const symbols = {
  music: 'M9 18V5l12-3v13M9 18a3 3 0 1 1-3-3h3M21 15a3 3 0 1 1-3-3h3',
  prayer: 'M12 2v20M5 9h14',
  book: 'M12 6q-4-3-10-2v15q6-1 10 2 4-3 10-2V4q-6-1-10 2v15',
  meeting: 'M14 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0M3 21v-2q0-4 4-4h6q4 0 4 4v2M17 5a4 4 0 0 1 0 7M20 16q2 1 2 5',
};
function symbol(category: string) {
  if (/koncert|muzyk|festiwal|śpiew/i.test(category)) return 'music';
  if (/rekolekc|msza|modlit|uwielbien|skupienia|pielgrzym/i.test(category)) return 'prayer';
  if (/szkoleni|warsztat|kurs|konferenc/i.test(category)) return 'book';
  return 'meeting';
}

// Only fixed paths and numeric group sizes enter the icon. Titles stay plain text.
function icon(events: MapEvent[], selected: boolean) {
  const group = events.length > 1;
  const kind = symbol(events[0].category);
  const promoted = events.some(e => e.promoted);
  const recommended = events.some(e => e.recommended);
  return L.divIcon({
    className: [styles.pin, group ? styles.group : styles[kind], selected && styles.selected,
      promoted && styles.promo, recommended && styles.match].filter(Boolean).join(' '),
    iconSize: [38, 38], iconAnchor: [19, 19],
    html: group ? String(events.length) :
      '<svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round"><path d="' + symbols[kind] + '"/></svg>',
  });
}

function fit(map: L.Map, events: MapEvent[], center: Point | null) {
  const bounds = L.latLngBounds(events.map(e => L.latLng(e.lat, e.lng)));
  if (center) bounds.extend(center);
  map.fitBounds(bounds, { padding: [34, 38], maxZoom: 14, animate: false });
}

export default function MapCanvas({ events, center, radius, selected, onPick }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const current = useRef<L.Map | null>(null);
  const handler = useRef(onPick);
  const [unavailable, setUnavailable] = useState(false);
  useEffect(() => { handler.current = onPick; }, [onPick]);

  useEffect(() => {
    if (!host.current) return;
    const map = L.map(host.current, {
      minZoom: 2, maxZoom: 18, zoomSnap: 0.25, scrollWheelZoom: false,
      zoomControl: false, attributionControl: true, zoomAnimation: false,
    });
    current.current = map;
    map.attributionControl.setPrefix(false);
    L.control.zoom({ zoomInTitle: 'Przybliż', zoomOutTitle: 'Oddal' }).addTo(map);
    fit(map, events, center);
    const layer = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>',
    });
    let loaded = false;
    const start = () => { loaded = false; };
    const success = () => { loaded = true; setUnavailable(false); };
    const finish = () => setUnavailable(!loaded);
    layer.on('loading', start).on('tileload', success).on('load', finish);
    layer.addTo(map);
    if (center) {
      L.circle(center, { radius: radius * 1000, interactive: false, color: '#006ca6', weight: 1.5, dashArray: '5 6', fillOpacity: 0.045 }).addTo(map);
      L.circleMarker(center, { radius: 6, color: '#fff', weight: 2, fillColor: '#006ca6', fillOpacity: 1, interactive: false }).addTo(map);
    }
    const observer = new ResizeObserver(() => map.invalidateSize({ pan: true, animate: false }));
    observer.observe(host.current);
    return () => {
      observer.disconnect();
      layer.off('loading', start).off('tileload', success).off('load', finish);
      map.remove();
      current.current = null;
    };
  }, [events, center, radius]);

  useEffect(() => {
    const map = current.current;
    if (!map) return;
    const markers = L.layerGroup().addTo(map);
    function draw() {
      if (!map) return;
      markers.clearLayers();
      for (const group of groupEvents(map, events)) {
        const points = group.events;
        const active = points.some(e => e.id === selected);
        const title = points.length > 1 ? 'Liczba wydarzeń: ' + points.length : points[0].title;
        const marker = L.marker(points[0], {
          title, icon: icon(points, active), keyboard: true, riseOnHover: true, zIndexOffset: active ? 500 : 0,
        }).addTo(markers);
        marker.getElement()?.setAttribute('aria-label', title);
        marker.getElement()?.setAttribute('aria-pressed', String(active));
        marker.on('click', () => {
          if (points.length > 1 && map.getZoom() < 18) {
            const bounds = L.latLngBounds(points.map(e => L.latLng(e.lat, e.lng)));
            if (!bounds.getNorthEast().equals(bounds.getSouthWest())) {
              const zoom = Math.max(map.getZoom() + 1, map.getBoundsZoom(bounds, false, L.point(90, 90)));
              map.setView(bounds.getCenter(), Math.min(18, zoom), { animate: false });
              return;
            }
          }
          // Co-located events remain reachable via the card arrows, even at max zoom.
          handler.current(points.map(e => e.id));
        });
      }
    }
    draw();
    map.on('zoomend', draw);
    const event = events.find(e => e.id === selected);
    if (event && !map.getBounds().pad(-0.06).contains(event)) map.panTo(event, { animate: false });
    return () => {
      map.off('zoomend', draw);
      markers.remove();
    };
  }, [events, center, radius, selected]);

  return (
    <div className="relative isolate z-0 min-w-0 overflow-hidden bg-sky-50">
      <div ref={host} role="region" aria-label="Interaktywna mapa wydarzeń"
        className="h-[clamp(290px,44svh,460px)] w-full lg:h-full lg:min-h-[520px]" />
      <button type="button" onClick={() => current.current && fit(current.current, events, center)}
        className="absolute top-3 right-3 z-[1000] inline-flex size-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-800 shadow-md hover:text-primary-700"
        title="Pokaż wszystkie wyniki na mapie" aria-label="Pokaż wszystkie wyniki na mapie"><Maximize2 size={18} aria-hidden /></button>
      {unavailable && <p role="status" className="pointer-events-none absolute inset-x-2 bottom-6 z-[1000] rounded-xl bg-white/95 p-2 text-sm text-slate-800 shadow">
        Nie udało się wczytać podkładu mapy. Wybierz widok „Lista”.
      </p>}
    </div>
  );
}
