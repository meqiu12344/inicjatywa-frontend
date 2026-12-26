'use client';

import { useEffect } from 'react';
import { useAnalyticsConsent } from '@/hooks/useAnalyticsConsent';
import { useAuthStore, useHydration } from '@/stores/authStore';
import { trackEventView, canTrackEvent, type TrackableEvent } from '@/lib/event-tracking';

export function useEventViewTracking(event?: TrackableEvent) {
  const analytics = useAnalyticsConsent();
  const hydrated = useHydration();
  const user = useAuthStore(state => state.user);
  const id = event?.id;
  const ownerId = event?.organizer_id ?? event?.user?.id;
  const status = event?.status;
  useEffect(() => {
    if (!analytics || !hydrated || !event || !canTrackEvent(event)) return;
    let sent = false;
    const record = () => {
      if (!sent && document.visibilityState === 'visible' && canTrackEvent(event)) {
        sent = true;
        void trackEventView(event);
      }
    };
    record();
    document.addEventListener('visibilitychange', record);
    return () => document.removeEventListener('visibilitychange', record);
  }, [analytics, hydrated, id, ownerId, status, user]);
}
