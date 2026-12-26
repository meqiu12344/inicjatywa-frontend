'use client';

import { useSyncExternalStore } from 'react';
import { readConsent, subscribeConsent } from '@/lib/consent';

const analytics = () => readConsent()?.analytics === true;
const marketing = () => readConsent()?.marketing === true;
const initiallyOff = () => false;

export function useAnalyticsConsent() {
  return useSyncExternalStore(subscribeConsent, analytics, initiallyOff);
}

export function useMarketingConsent() {
  return useSyncExternalStore(subscribeConsent, marketing, initiallyOff);
}
