'use client';

import { useEffect, useRef } from 'react';
import { useAnalyticsConsent } from '@/hooks/useAnalyticsConsent';
import { readConsent } from '@/lib/consent';
import type { Ad } from '@/lib/api/ads';
import { apiClient } from '@/lib/api/client';
import { trackAdvertisement } from '@/lib/analytics';
import { observeAdImpression } from '@/lib/ad-visibility';

export function useAdTracking(ad: Ad | null | undefined, slotId: string, enabled = true) {
  const analytics = useAnalyticsConsent();
  const imageRef = useRef<HTMLImageElement>(null);
  const recordedImpression = useRef<string | null>(null);

  useEffect(() => {
    if (!analytics) {
      recordedImpression.current = null;
      return;
    }
    const image = imageRef.current;
    const impressionKey = `${slotId}:${ad?.id}`;
    if (!ad || !image || !enabled || recordedImpression.current === impressionKey) return;

    return observeAdImpression(image, () => {
      if (!readConsent()?.analytics) return;
      recordedImpression.current = impressionKey;
      trackAdvertisement('advertisement_impression', { ...ad, slotId });
      void apiClient.post(`/advertisements/public/${ad.id}/record_impression/`, undefined, {
        headers: { 'X-IK-Analytics': '1' },
      }).catch(() => {});
    });
  }, [analytics, ad, slotId, enabled]);

  const recordClick = () => {
    if (!ad || !enabled || !analytics || !readConsent()?.analytics) return;
    trackAdvertisement('advertisement_click', { ...ad, slotId });
    void apiClient.post(`/advertisements/public/${ad.id}/record_click/`, undefined, {
      headers: { 'X-IK-Analytics': '1' },
    }).catch(() => {});
  };

  return { imageRef, recordClick };
}
