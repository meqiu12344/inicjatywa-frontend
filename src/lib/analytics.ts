import { readConsent, type Consent } from '@/lib/consent';

export const GA_MEASUREMENT_ID = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID || 'G-Y2T7MLDZX1';
const GOOGLE_ADS_ID = process.env.NEXT_PUBLIC_GOOGLE_ADS_ID || 'AW-17728216196';

const META_PIXEL_ID = process.env.NEXT_PUBLIC_META_PIXEL_ID || '918872627815205';

type Pixel = ((...args: unknown[]) => void) & {
  callMethod?: (...args: unknown[]) => void;
  push?: Pixel;
  loaded?: boolean;
  version?: string;
  queue: unknown[][];
};

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    fbq?: Pixel;
    _fbq?: Pixel;
  }
}

const off: Consent = { analytics: false, marketing: false };
let enabled = off;
let reloading = false;

function externalEnabled() {
  if (typeof window === 'undefined' || process.env.NEXT_PUBLIC_APP_ENV !== 'production') return false;
  const { hostname, pathname, search } = window.location;
  // No external libraries on previews, scanner invitations or pages carrying private links.
  return (hostname === 'inicjatywakatolicka.pl' || hostname === 'www.inicjatywakatolicka.pl')
    && !/^\/(?:bilety(?:\/|$)|platnosc\/|resetuj-haslo|newsletter\/(?:confirm|potwierdz|wypisz|zarzadzaj)\/)/.test(pathname)
    && !/[?&](?:token|code|session_id|order_number|key|access_token)=/i.test(search);
}

function script(id: string, url: string) {
  if (document.getElementById(id)) return;
  const element = document.createElement('script');
  element.id = id;
  element.async = true;
  element.src = url;
  document.head.appendChild(element);
}

function permissions(choice: Consent) {
  const ad = choice.marketing ? 'granted' : 'denied';
  return {
    analytics_storage: choice.analytics ? 'granted' : 'denied',
    ad_storage: ad, ad_user_data: ad, ad_personalization: ad,
  };
}

function configureGoogle(choice: Consent) {
  const first = !enabled.analytics && !enabled.marketing;
  window.dataLayer ??= [];
  window.gtag ??= function () { window.dataLayer!.push(arguments); };
  if (first) window.gtag('consent', 'default', permissions(off));
  window.gtag('consent', 'update', permissions(choice));
  if (first) window.gtag('js', new Date());
  // GA4 Enhanced Measurement owns page views, including Next.js history changes.
  if (choice.analytics && !enabled.analytics) window.gtag('config', GA_MEASUREMENT_ID);
  if (choice.marketing && !enabled.marketing) window.gtag('config', GOOGLE_ADS_ID);
  const id = choice.analytics ? GA_MEASUREMENT_ID : GOOGLE_ADS_ID;
  script('gtag-src', 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(id));
}

function startPixel() {
  const pixel: Pixel = Object.assign(function (...args: unknown[]) {
    if (pixel.callMethod) pixel.callMethod.apply(pixel, args);
    else pixel.queue.push(args);
  }, { loaded: true, version: '2.0', queue: [] as unknown[][] });
  pixel.push = pixel;
  window.fbq = window._fbq = pixel;
  pixel('init', META_PIXEL_ID);
  pixel('track', 'PageView');
  script('meta-pixel', 'https://connect.facebook.net/en_US/fbevents.js');
}

function clearDenied(choice: Consent) {
  if (!choice.analytics) {
    try { window.sessionStorage.removeItem('ik-event-session'); } catch { /* Optional storage. */ }
  }
  if (choice.analytics && choice.marketing) return;
  try {
    for (const pair of document.cookie.split(';')) {
      const name = pair.trim().split('=')[0];
      const remove = (!choice.analytics && /^(_ga($|_)|_gid$|_gat($|_))/.test(name))
        || (!choice.marketing && /^(_fb[cp]$|_gcl_|_gac_)/.test(name));
      if (!remove) continue;
      const expired = name + '=; Max-Age=0; Path=/; SameSite=Lax';
      document.cookie = expired;
      if (process.env.NEXT_PUBLIC_APP_ENV === 'production') {
        document.cookie = expired + '; Domain=inicjatywakatolicka.pl';
      }
    }
  } catch { /* Browser settings may block cookies. */ }
}

/** Run after hydration and whenever the stored choice changes, including in another tab. */
export function syncMarketingTags() {
  if (typeof window === 'undefined' || reloading) return;
  const choice = readConsent() ?? off;
  const next = externalEnabled() ? choice : off;
  if ((enabled.analytics && !next.analytics) || (enabled.marketing && !next.marketing)) {
    // Removing a script element does not stop timers and listeners already installed by the vendor.
    reloading = true;
    if (enabled.analytics) Reflect.set(window, 'ga-disable-' + GA_MEASUREMENT_ID, true);
    if (enabled.marketing) {
      Reflect.set(window, 'ga-disable-' + GOOGLE_ADS_ID, true);
      try { window.fbq?.('consent', 'revoke'); } catch { /* Continue revocation. */ }
    }
    enabled = off;
    clearDenied(choice);
    window.location.reload();
    return;
  }
  clearDenied(choice);
  if ((!next.analytics && !next.marketing)
      || (enabled.analytics === next.analytics && enabled.marketing === next.marketing)) return;
  configureGoogle(next);
  if (next.marketing && !enabled.marketing) startPixel();
  enabled = next;
}

export interface AdvertisementAnalytics {
  id: string;
  slotId: string;
  campaignId?: string;
  advertiserId?: string;
}

export function trackAdvertisement(
  event: 'advertisement_impression' | 'advertisement_click',
  ad: AdvertisementAnalytics,
): void {
  if (!externalEnabled() || !readConsent()?.analytics || !enabled.analytics) return;
  window.gtag?.('event', event, {
    send_to: GA_MEASUREMENT_ID,
    transport_type: 'beacon',
    ad_id: ad.id,
    ad_slot: ad.slotId,
    ...(ad.campaignId ? { ad_campaign_id: ad.campaignId } : {}),
    ...(ad.advertiserId ? { ad_advertiser_id: ad.advertiserId } : {}),
  });
}
