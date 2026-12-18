const DEFAULT_BACKEND_URL = 'https://api.inicjatywakatolicka.pl';

function stripWrappingQuotes(value: string): string {
  return value.replace(/^['"]|['"]$/g, '');
}

export function getBackendUrl(): string {
  const rawValue = process.env.BACKEND_URL || process.env.NEXT_PUBLIC_API_URL;
  if (!rawValue) {
    return DEFAULT_BACKEND_URL;
  }

  const normalized = stripWrappingQuotes(rawValue.trim()).replace(/\/+$/, '');
  return normalized || DEFAULT_BACKEND_URL;
}

export function getPublicApiBaseUrl(): string {
  const rawValue = process.env.NEXT_PUBLIC_API_BASE_URL || process.env.NEXT_PUBLIC_API_URL;
  if (!rawValue) {
    return DEFAULT_BACKEND_URL;
  }

  const normalized = stripWrappingQuotes(rawValue.trim()).replace(/\/+$/, '');
  return normalized || DEFAULT_BACKEND_URL;
}
const DEFAULT_SITE_URL = 'https://inicjatywakatolicka.pl';

/** Publiczny adres serwisu — podstawa bezwzględnych adresów w metadanych (og:url, canonical, og:image). */
export function getSiteUrl(): string {
  const rawValue = process.env.NEXT_PUBLIC_SITE_URL;
  const normalized = rawValue ? stripWrappingQuotes(rawValue.trim()).replace(/\/+$/, '') : '';
  return normalized || DEFAULT_SITE_URL;
}

/** Build środowiska testowego (test.inicjatywakatolicka.pl): bez analityki, noindex, pasek ostrzegawczy. */
export const IS_TEST_ENV = process.env.NEXT_PUBLIC_APP_ENV === 'test';
