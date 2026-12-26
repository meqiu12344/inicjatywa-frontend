'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { syncMarketingTags } from '@/lib/analytics';
import { subscribeConsent } from '@/lib/consent';

export function MarketingTags() {
  const pathname = usePathname();

  useEffect(() => {
    syncMarketingTags();
    return subscribeConsent(syncMarketingTags);
  }, [pathname]);

  return null;
}
