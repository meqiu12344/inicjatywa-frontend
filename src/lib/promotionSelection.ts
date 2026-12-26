import type { EventStatus, PromotionLevel, PromotionStatus } from '@/types';

type Offer = {
  level: PromotionLevel;
  name: string;
  // Older responses do not include availability. The server validates again on checkout.
  available?: boolean;
  unavailable_reason?: string;
};

export type PromotionData = {
  event_id: number;
  event_title: string;
  event_status: EventStatus;
  is_promoted: boolean;
  report_promotion_id?: number | null;
  active_promotion: PromotionStatus | null;
  promotion: PromotionStatus | null;
  pending_checkout?: boolean;
  pending_level?: PromotionLevel | null;
  plans: (Offer & { price: number; days: number; features: string[] })[];
  upgrade_options: (Offer & { price_difference: number; new_days: number })[] | null;
};

export const promotionNames: Record<PromotionLevel, string> = {
  bronze: 'Bronze', silver: 'Silver', gold: 'Gold',
};

export function promotionLevel(input: string | null): PromotionLevel | null {
  return input === 'bronze' || input === 'silver' || input === 'gold' ? input : null;
}

export function withPromotionPlan(path: string, level: PromotionLevel | null) {
  return level ? path + '?plan=' + level : path;
}

export function promotionLogin(path: string) {
  return '/logowanie?redirect=' + encodeURIComponent(path);
}

// Requested tier is only a preference. Prices, available upgrades and pending checkouts come from the server.
export function promotionSelection(data: PromotionData, requested: PromotionLevel | null) {
  const upgrade = data.is_promoted;
  const offers = upgrade ? data.upgrade_options ?? [] : data.plans;
  const preferred = data.pending_checkout ? data.pending_level : requested;
  const options = offers.map(offer => {
    const blocked = data.pending_checkout && offer.level !== data.pending_level;
    const available = !blocked && offer.available !== false;
    return {
      level: offer.level,
      name: offer.name,
      days: 'new_days' in offer ? offer.new_days : offer.days,
      price: 'price_difference' in offer ? offer.price_difference : offer.price,
      features: data.plans.find(plan => plan.level === offer.level)?.features ?? [],
      available,
      reason: available ? '' : offer.unavailable_reason ||
        (blocked ? 'Trwa płatność za inną promocję.' : 'Ten pakiet jest obecnie niedostępny.'),
    };
  });

  return { upgrade, options, selected: options.find(plan => plan.level === preferred && plan.available) };
}
