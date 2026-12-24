import L from 'leaflet';
import type { MapEvent } from '@/lib/api/eventMap';

type Group = { point: L.Point; events: MapEvent[] };

// Group in projected (world) pixels so dragging the map never reshuffles markers.
export function groupEvents(map: L.Map, events: MapEvent[]) {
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

// Keep the selected area in the usable part of the map, clear of the home page heading.
export function zoomGroup(map: L.Map, events: MapEvent[], padding = { topLeft: L.point(45, 45), bottomRight: L.point(45, 45) }) {
  if (events.length < 2 || map.getZoom() >= map.getMaxZoom()) return false;
  const bounds = L.latLngBounds(events.map(event => L.latLng(event.lat, event.lng)));
  if (bounds.getNorthEast().equals(bounds.getSouthWest())) return false;
  const { topLeft, bottomRight } = padding;
  const fit = map.getBoundsZoom(bounds, false, topLeft.add(bottomRight));
  const zoom = Math.min(map.getMaxZoom(), Math.max(map.getZoom() + 1, fit));
  const center = map.project(bounds.getCenter(), zoom).add(bottomRight.subtract(topLeft).divideBy(2));
  map.setView(map.unproject(center, zoom), zoom, { animate: false });
  return true;
}
