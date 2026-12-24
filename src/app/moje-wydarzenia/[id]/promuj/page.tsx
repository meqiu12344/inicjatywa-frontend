'use client';

import { useQuery } from '@tanstack/react-query';
import { useParams, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Sparkles, Crown, Eye, MousePointer, TrendingUp } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { apiClient, getErrorMessage } from '@/lib/api/client';
import { promotionLevel, promotionLogin, withPromotionPlan } from '@/lib/promotionSelection';
import { PromotionOptions, useEventPromotion, levelColors } from '@/components/events/PromotionOptions';
import { PromotionStatus } from '@/components/events/PromotionStatus';

interface PromotionStats {
  promotion: {
    level: string;
    start_date: string;
    end_date: string;
    days_remaining: number;
    is_expired: boolean;
  };
  stats: {
    impressions: number;
    clicks: number;
    ctr: number;
  };
}

export default function PromoteEventPage() {
  const { id: eventId } = useParams<{ id: string }>();
  const requested = promotionLevel(useSearchParams().get('plan'));
  const { isAuthenticated, user, isLoading: authLoading } = useAuth();
  const { data: promoData, isLoading, error, refetch, isFetching } = useEventPromotion(eventId, isAuthenticated ? user?.id : undefined);

  const { data: stats } = useQuery<PromotionStats>({
    queryKey: ['event-promotion-stats', eventId, user?.id],
    queryFn: async () => {
      const response = await apiClient.get(`/events/${eventId}/promotion-stats/`);
      return response.data;
    },
    enabled: isAuthenticated && !!eventId && promoData?.is_promoted === true,
  });

  if (!authLoading && !isAuthenticated) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-gray-900 mb-4">Brak dostępu</h1>
          <Link href={promotionLogin(withPromotionPlan(`/moje-wydarzenia/${encodeURIComponent(eventId)}/promuj`, requested))} className="text-indigo-600 hover:underline">
            Zaloguj się
          </Link>
        </div>
      </div>
    );
  }

  if (authLoading || isLoading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-indigo-600"></div>
      </div>
    );
  }

  if (error || !promoData) return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center p-6">
      <div className="text-center space-y-4">
        <h1 className="text-xl font-bold text-gray-900">Nie udało się pobrać statusu promocji</h1>
        {error && <p className="text-gray-700">{getErrorMessage(error)}</p>}
        <button type="button" onClick={() => void refetch()} className="text-indigo-600 hover:underline">Spróbuj ponownie</button>
      </div>
    </div>
  );

  const active = promoData.active_promotion;

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-5xl mx-auto px-4 py-8">
        {/* Header */}
        <div className="mb-8">
          <Link
            href={`/moje-wydarzenia/${eventId}/edytuj`}
            className="flex items-center gap-2 text-gray-600 hover:text-gray-900 mb-4"
          >
            <ArrowLeft className="w-5 h-5" />
            Powrót do wydarzenia
          </Link>
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-900 flex items-center gap-3">
            <Sparkles className="w-8 h-8 text-yellow-500" />
            Płatna promocja wydarzenia
          </h1>
          <p className="text-gray-600 mt-1 [overflow-wrap:anywhere]">{promoData.event_title}</p>
        </div>

        <div className="mb-8">
          <PromotionStatus promotion={promoData.promotion} eventStatus={promoData.event_status} />
        </div>

        {/* Active Promotion Info */}
        {active && (
          <div className={`mb-8 p-6 rounded-xl bg-gradient-to-r ${levelColors[active.level]} text-black`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xl font-bold">Statystyki promocji</h2>
              <Link
                href={`/moje-wydarzenia/${eventId}/statystyki`}
                className="px-4 py-2 bg-white/20 hover:bg-white/30 rounded-lg text-sm font-medium"
              >
                Zobacz statystyki
              </Link>
            </div>
            <p className="mt-3 text-sm">Dane z okresu tej promocji. Karta jest widoczna, gdy co najmniej połowa pozostaje na ekranie przez sekundę lub zostanie kliknięta. Widoczność i kliknięcia liczymy osobno, raz na 30 minut dla sesji lub konta. Wejścia w szczegóły są w statystykach wydarzenia.</p>

            {/* Stats */}
            {stats && (
              <div className="grid gap-4 mt-6 sm:grid-cols-3">
                <div className="bg-white/10 rounded-lg p-4">
                  <div className="flex items-center gap-2 text-black/70 text-sm mb-1">
                    <Eye className="w-4 h-4" />
                    Widoczne karty promocji
                  </div>
                  <p className="text-2xl font-bold">{stats.stats.impressions}</p>
                </div>
                <div className="bg-white/10 rounded-lg p-4">
                  <div className="flex items-center gap-2 text-black/70 text-sm mb-1">
                    <MousePointer className="w-4 h-4" />
                    Kliknięcia kart
                  </div>
                  <p className="text-2xl font-bold">{stats.stats.clicks}</p>
                </div>
                <div className="bg-white/10 rounded-lg p-4">
                  <div className="flex items-center gap-2 text-black/70 text-sm mb-1">
                    <TrendingUp className="w-4 h-4" />
                    CTR
                  </div>
                  <p className="text-2xl font-bold">{stats.stats.ctr}%</p>
                </div>
              </div>
            )}
          </div>
        )}

        <PromotionOptions key={eventId} requested={requested} data={promoData} refresh={refetch} refreshing={isFetching} />

        {/* Gold — no more upgrades available */}
        {active?.level === 'gold' && !promoData.pending_checkout && (
          <div className="mt-4 p-5 bg-yellow-50 border border-yellow-200 rounded-xl text-center">
            <Crown className="w-8 h-8 text-yellow-600 mx-auto mb-2" />
            <p className="font-semibold text-yellow-900">Masz już najwyższy pakiet promocji (Gold)</p>
            <p className="text-sm text-yellow-700 mt-1">Nie ma wyższego pakietu do wyboru.</p>
          </div>
        )}
      </div>
    </div>
  );
}
