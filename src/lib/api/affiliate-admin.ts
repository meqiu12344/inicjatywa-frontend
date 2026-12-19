import { isAxiosError } from 'axios';
import { AFFILIATE_TEST_ENABLED } from '@/lib/affiliate';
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

export type Network = 'tradedoubler' | 'awin';

export interface NetworkSettings {
  network: Network;
  publisher_id: string;
  configured: boolean;
  enabled: boolean;
  last_sync: string | null;
  error: string;
}

export interface NetworkMetrics {
  clicks: number;
  sales: number;
  revenue: string;
  commission: string;
  pending: number;
  pending_commission: string;
  declined: number;
}

export interface NetworkPartner extends NetworkMetrics {
  partner: 'eventim' | 'ebilet';
  partner_name: string;
}

export interface NetworkEvent extends NetworkPartner {
  event_id: number;
  event_title: string;
  host: string;
}

export interface NetworkReport {
  totals: NetworkMetrics;
  partners: NetworkPartner[];
  events: NetworkEvent[];
}

export interface AffiliateReport {
  days: number;
  mode: 'simulation';
  totals: AffiliateMetrics;
  partners: AffiliatePartner[];
  events: AffiliateEvent[];
  can_manage: boolean;
  networks: NetworkSettings[];
  network_report: NetworkReport;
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

export type NetworkAction =
  | { action: 'activate'; publisher_id: string; token?: string; confirmed: true }
  | { action: 'pause' | 'sync' };

// Nie oddajemy do komponentu obiektów Axios z konfiguracją żądania ani treścią formularza.
export async function updateNetwork(network: Network, action: NetworkAction) {
  const failure = { ok: false, detail: 'Nie udało się potwierdzić operacji. Odśwież panel i sprawdź stan połączenia.' };
  if (!AFFILIATE_TEST_ENABLED || !['tradedoubler', 'awin'].includes(network)) return failure;
  const secret = action.action === 'activate' && action.token;
  function safeMessage(data: unknown) {
    const message = (data as { detail?: unknown } | null)?.detail;
    return typeof message === 'string' && message.trim() && !(secret && message.includes(secret)) ? message : null;
  }
  try {
    const { data } = await apiClient.post(`/statistics/affiliate/admin/${network}/`, action);
    const detail = safeMessage(data);
    return detail ? { ok: true, detail } : failure;
  } catch (error) {
    if (isAxiosError(error)) {
      const detail = safeMessage(error.response?.data);
      if (detail) return { ok: false, detail };
    }
    return failure;
  }
}
