import { getBackendUrl, getSiteUrl, IS_TEST_ENV } from '@/lib/env';

export const dynamic = 'force-dynamic';

// Jedynym źródłem listy jest Django. Nie zapisuj odpowiedzi błędu jako pustej mapy.
export async function GET() {
  const unavailable = () => new Response('Mapa witryny jest chwilowo niedostępna.', {
    status: 503,
    headers: { 'Cache-Control': 'no-store', 'Retry-After': '60' },
  });
  try {
    const response = await fetch(getBackendUrl() + '/sitemap.xml', {
      // Workers obsługuje tryb manual. Odpowiedź 3xx odrzucamy poniżej bez przejścia pod nowy adres.
      cache: 'no-store', redirect: 'manual', signal: AbortSignal.timeout(12000),
      headers: { Accept: 'application/xml' },
    });
    if (!response.ok || !/^(application|text)\/xml\b/i.test(response.headers.get('content-type') || '')) {
      return unavailable();
    }
    const xml = await response.text();
    const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)];
    const origin = new URL(getSiteUrl()).origin;
    if (!/<urlset\s[^>]*xmlns="http:\/\/www.sitemaps.org\/schemas\/sitemap\/0.9"/.test(xml)
      || !xml.trimEnd().endsWith('</urlset>') || /<!DOCTYPE|<html\b/i.test(xml)
      || !urls.length || urls.some(([, url]) => !url.startsWith(origin + '/'))) return unavailable();
    return new Response(xml, {
      headers: {
        'Content-Type': 'application/xml; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        ...(IS_TEST_ENV ? { 'X-Robots-Tag': 'noindex, nofollow' } : {}),
      },
    });
  } catch {
    return unavailable();
  }
}
