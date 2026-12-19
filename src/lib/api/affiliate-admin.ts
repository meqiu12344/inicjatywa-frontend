import { apiClient } from './client';

export interface AffiliateMetrics {
  clicks: number;
  sales: number;
  refunds: number;
  revenue: string;
  commission: string;
}

interface AffiliateRow extends AffiliateMetrics {
  partner: string;
  partner_name: string;
}

export interface AffiliatePartner extends AffiliateRow {
  rate: string;
  window_days: number;
}

export interface AffiliateEvent extends AffiliateRow {
  event_id: number;
  event_title: string;
  event_slug: string;
  host: string;
  can_test: boolean;
}

export interface AffiliateReport {
  days: number;
  mode: 'simulation';
  totals: AffiliateMetrics;
  partners: AffiliatePartner[];
  events: AffiliateEvent[];
}

export async function getAffiliateReport(days: number, signal: AbortSignal) {
  const { data } = await apiClient.get<AffiliateReport>('/statistics/affiliate/admin/', {
    params: { days },
    signal,
  });
  if (data.mode !== 'simulation' || data.days !== days) {
    throw new Error('Nieoczekiwany tryb lub zakres raportu afiliacji.');
  }
  return data;
}
