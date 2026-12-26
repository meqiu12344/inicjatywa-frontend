import type { Location } from '@/types';

export interface VenueFields {
  location_country: string;
  location_address: string;
  location_city: string;
  location_postal_code: string;
  location_region: string;
  location_lat: number | null;
  location_lng: number | null;
}

export function venueFields(place?: Location | null): VenueFields {
  return {
    location_country: place?.country?.trim().toUpperCase() || 'PL',
    location_address: place?.address || '',
    location_city: place?.city || '',
    location_postal_code: place?.postal_code || '',
    location_region: place?.region || '',
    location_lat: place?.latitude ?? null,
    location_lng: place?.longitude ?? null,
  };
}

export function foreignCountry(place?: Location | null): string {
  const { location_country } = venueFields(place);
  return location_country === 'PL' ? '' : location_country;
}

function coordinate(value: unknown): number | null {
  if (typeof value === 'string' && value.trim()) value = Number(value);
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

// Wynik wyszukiwania zastępuje cały punkt. Nigdy nie łączymy osi dwóch miejsc.
export function selectedPoint(item: { lat?: unknown; lon?: unknown }) {
  const lat = coordinate(item.lat);
  const lng = coordinate(item.lon);
  return lat != null && lng != null && Math.abs(lat) <= 90 && Math.abs(lng) <= 180
    ? { lat, lng } : { lat: null, lng: null };
}

export function venuePatch(data: VenueFields) {
  const country = data.location_country.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(country)) {
    throw new Error('Wpisz dwuliterowy kod kraju, np. AT dla Austrii.');
  }
  const latitude = coordinate(data.location_lat);
  const longitude = coordinate(data.location_lng);
  if ((latitude == null) !== (longitude == null) ||
      (latitude != null && Math.abs(latitude) > 90) || (longitude != null && Math.abs(longitude) > 180)) {
    throw new Error('Podaj obie współrzędne. Szerokość musi mieścić się w zakresie od −90 do 90, a długość od −180 do 180.');
  }
  return {
    country,
    address: data.location_address,
    city: data.location_city,
    postal_code: data.location_postal_code,
    region: data.location_region,
    latitude: latitude ?? undefined,
    longitude: longitude ?? undefined,
  };
}
