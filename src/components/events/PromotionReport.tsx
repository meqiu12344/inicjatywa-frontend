'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { apiClient } from '@/lib/api/client';
import type { PromotionStatus } from '@/types';

interface Report {
  promotion: PromotionStatus & { is_expired: boolean };
  stats: { impressions: number; clicks: number; ctr: number };
}

const day = new Intl.DateTimeFormat('pl-PL', {
  timeZone: 'Europe/Warsaw', day: 'numeric', month: 'long', year: 'numeric',
});

// Przy przejściu z listy nagłówek pojawia się dopiero po pobraniu raportu.
function focusLinkedReport(heading: HTMLHeadingElement | null) {
  if (heading && window.location.hash === '#' + heading.id) {
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ block: 'start' });
  }
}

export function PromotionReport({ eventId, userId, promotionId }: {
  eventId: string;
  userId: number;
  promotionId: number;
}) {
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ['event-promotion-stats', eventId, userId, promotionId],
    queryFn: async () => {
      const { data } = await apiClient.get<Report>(`/events/${eventId}/promotion-stats/`, {
        params: { promotion_id: promotionId },
      });
      if (data?.promotion?.promotion_id !== promotionId || !data.stats) {
        throw new Error('Nie udało się potwierdzić danych promocji.');
      }
      return data;
    },
    retry: false,
    staleTime: 0,
    refetchOnMount: 'always',
  });

  if (isPending) return <p role="status" className="mb-6">Wczytuję statystyki promocji…</p>;
  if (isError) return (
    <div role="alert" className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-slate-900">
      <p>Nie udało się pobrać statystyk tej promocji.</p>
      <button type="button" className="mt-2 min-h-11 font-semibold underline" onClick={() => void refetch()}>
        Spróbuj ponownie
      </button>
    </div>
  );

  const { promotion, stats } = data;
  return (
    <section aria-labelledby="campaign-results" className="mb-8 rounded-xl border border-slate-200 bg-white p-5 text-slate-900 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="campaign-results" ref={focusLinkedReport} tabIndex={-1} className="scroll-mt-28 text-xl font-bold">
          {promotion.is_expired ? 'Wyniki zakończonej promocji' : 'Statystyki promocji'}
        </h2>
        <Link href={`/moje-wydarzenia/${eventId}/statystyki`} className="text-sm font-semibold text-sky-800 underline">
          Statystyki wydarzenia
        </Link>
      </div>
      <p className="mt-2 text-sm text-slate-700">
        Pakiet {promotion.level_display} · {day.format(new Date(promotion.start_date))} – {day.format(new Date(promotion.end_date))}
      </p>
      <dl className="mt-5 grid gap-3 sm:grid-cols-3">
        {[
          ['Widoczne karty promocji', stats.impressions.toLocaleString('pl-PL')],
          ['Kliknięcia kart', stats.clicks.toLocaleString('pl-PL')],
          ['CTR', stats.ctr.toLocaleString('pl-PL') + '%'],
        ].map(([label, value]) => (
          <div className="rounded-lg bg-slate-50 p-4" key={label}>
            <dt className="text-sm text-slate-700">{label}</dt>
            <dd className="mt-1 text-2xl font-bold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 text-sm text-slate-600">
        Widoczność karty liczymy, gdy co najmniej połowa pozostaje na ekranie przez sekundę lub ktoś w nią kliknie.
        Widoczność i kliknięcia liczymy osobno, raz na 30 minut dla sesji lub konta.
      </p>
    </section>
  );
}
