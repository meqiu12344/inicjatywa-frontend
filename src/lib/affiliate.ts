import { getPublicApiBaseUrl, getSiteUrl, IS_TEST_ENV } from '@/lib/env';

const site = getSiteUrl();
const api = getPublicApiBaseUrl();
const local = /^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/;

export const AFFILIATE_TEST_ENABLED = IS_TEST_ENV && (
  (site === 'https://test.inicjatywakatolicka.pl' && api === 'https://api-test.inicjatywakatolicka.pl')
  || (local.test(site) && local.test(api))
);

function clickPath(eventId: number, route: 'go' | 'network') {
  return `/api/statistics/affiliate/${route}/${eventId}/`;
}

export function affiliateHref(eventId: number, route: 'go' | 'network' = 'go') {
  if (!AFFILIATE_TEST_ENABLED || !Number.isSafeInteger(eventId) || eventId <= 0) return null;
  return api + clickPath(eventId, route);
}

// Rozpoznanie partnera należy do API. Nigdy nie używamy otrzymanej ścieżki jako dowolnego adresu.
export function affiliateTicketHref(eventId: number, path?: string | null) {
  if (path === clickPath(eventId, 'network')) return affiliateHref(eventId, 'network');
  return path === clickPath(eventId, 'go') ? affiliateHref(eventId) : null;
}

export function originalSellerUrl(url: string | null, host: string) {
  if (!url || /[\s\\]/.test(url)) return null;
  const authority = /^https:\/\/([^/?#]+)/i.exec(url)?.[1].toLowerCase();
  if (authority !== host || !/^(?:[a-z0-9-]+\.)*(?:adria-art|eventim|bilety24|ebilet)\.pl$/.test(host)) return null;
  try {
    return new URL(url).hostname === host ? url : null;
  } catch {
    return null;
  }
}

// Przecinek i kropka są dozwolone. Do API wysyłamy zapis dziesiętny bez zaokrąglania pola.
export function simulationAmount(input: string): string | null {
  const text = input.trim().replace(',', '.');
  if (!/^\d{1,5}(?:\.\d{1,2})?$/.test(text) || Number(text) <= 0) return null;
  return Number(text).toFixed(2);
}

// Liczymy w groszach i setnych częściach procenta. Rozliczenie po zakupie zwraca API.
export function estimatedCommission(amount: string, rate: number) {
  const cents = Math.round(Number(amount) * 100);
  const basisPoints = Math.round(rate * 100);
  return Math.round(cents * basisPoints / 10000) / 100;
}
