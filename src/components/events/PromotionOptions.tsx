'use client';

import { useRef, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Check, Crown, Loader2, Medal, RefreshCw, Star } from 'lucide-react';
import Link from 'next/link';
import toast from 'react-hot-toast';
import { promotionFeature } from './promotionCopy';
import { apiClient, getErrorMessage } from '@/lib/api/client';
import { promotionNames, promotionSelection, withPromotionPlan, type PromotionData } from '@/lib/promotionSelection';
import type { PromotionLevel } from '@/types';

const icons = { bronze: Medal, silver: Star, gold: Crown };
export const levelColors = {
  bronze: 'from-amber-600 to-amber-700',
  silver: 'from-gray-400 to-gray-500',
  gold: 'from-yellow-400 to-yellow-600',
};

export function useEventPromotion(eventId: string | number | undefined, userId: number | undefined) {
  return useQuery<PromotionData>({
    queryKey: ['event-promotion', eventId, userId],
    queryFn: async () => (await apiClient.get(`/events/${eventId}/promote/`)).data,
    enabled: !!userId && !!eventId,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
    refetchInterval: 60_000,
  });
}

type Props = {
  data: PromotionData;
  requested: PromotionLevel | null;
  refresh: () => void;
  refreshing: boolean;
};

export function PromotionOptions({ data, requested, refresh, refreshing }: Props) {
  const [directChoice, setDirectChoice] = useState<PromotionLevel | null>(null);
  const choice = requested ?? directChoice;

  function choose(level: PromotionLevel) {
    // When arriving via the price list, keep the amended choice after a reload.
    if (!requested) return setDirectChoice(level);
    const url = new URL(window.location.href);
    url.searchParams.set('plan', level);
    window.history.replaceState(null, '', url.href);
  }

  const { upgrade, options, selected } = promotionSelection(data, choice);
  const pending = data.pending_checkout;
  const submitting = useRef(false);
  const checkout = useMutation({
    mutationFn: async (level: PromotionLevel) => {
      const action = upgrade ? 'upgrade-promotion' : 'promote';
      const response = await apiClient.post(`/events/${data.event_id}/${action}/`, { level });
      if (!response.data?.checkout_url) throw new Error();
      return response.data.checkout_url;
    },
    retry: false,
    onSettled: () => { submitting.current = false; },
    onSuccess: url => { window.location.href = url; },
    onError: error => {
      toast.error(getErrorMessage(error, 'Nie udało się rozpocząć płatności za promocję.'));
      refresh();
    },
  });
  const busy = checkout.isPending || refreshing;
  const unavailable = !pending && choice && !selected;
  const resumable = pending && !!selected;
  const label = pending ? 'Kontynuuj płatność' : upgrade ? 'Ulepsz do' : 'Kup promocję';

  if (!options.length && !pending) return null;

  return (
    <section aria-label="Wybór pakietu promocji" className="space-y-5">
      {upgrade && <div>
        <h2 className="text-xl font-bold text-slate-950">Ulepsz swój pakiet</h2>
        <p className="mt-1 text-sm text-slate-600">Po dopłacie nowy pakiet zastąpi obecną promocję.</p>
      </div>}
      {pending && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
          <div role="status" className="min-w-0 flex-1 basis-64">
            <p className="font-bold">Oczekująca płatność{data.pending_level && ' · ' + promotionNames[data.pending_level]}</p>
            <p className="mt-1">{resumable
              ? 'Jeśli płatność nie została dokończona, możesz do niej wrócić. Po zapłacie odśwież status.'
              : 'Przed wyborem kolejnego pakietu poczekaj na potwierdzenie lub wygaśnięcie rozpoczętej płatności.'}</p>
          </div>
          <button type="button" disabled={busy} onClick={() => refresh()}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-amber-300 bg-white px-3 font-semibold disabled:opacity-60">
            <RefreshCw size={16} aria-hidden className={refreshing ? 'animate-spin' : ''} /> Odśwież status
          </button>
        </div>
      )}
      {unavailable && <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
        {upgrade && data.active_promotion?.level === choice
          ? `Pakiet ${promotionNames[choice]} jest już aktywny.`
          : `Pakiet ${promotionNames[choice]} jest niedostępny dla tego wydarzenia.`}
        {options.some(plan => plan.available) && ' Możesz wybrać inny dostępny pakiet.'}
      </p>}
      <fieldset disabled={checkout.isPending} className={`grid min-w-0 gap-4 ${upgrade ? 'md:grid-cols-2' : 'md:grid-cols-3'}`}>
        <legend className="sr-only">Wybierz pakiet promocji</legend>
        {options.map(plan => {
          const Icon = icons[plan.level];
          const checked = selected?.level === plan.level;
          const id = 'promo-' + plan.level;
          return (
            <div key={id} className={`relative flex min-w-0 flex-col rounded-2xl border-2 bg-white p-5 shadow-sm transition-colors focus-within:ring-2 focus-within:ring-indigo-400 focus-within:ring-offset-2 ${checked
              ? 'border-indigo-600' : plan.available ? 'border-slate-200 hover:border-indigo-300' : 'border-slate-200 bg-slate-50'}`}>
              <input type="radio" name="promotion" id={id} value={plan.level}
                disabled={!plan.available} checked={checked} aria-describedby={id + '-summary'}
                onChange={() => choose(plan.level)}
                className="absolute right-5 top-6 z-10 size-5 cursor-pointer accent-indigo-700 disabled:cursor-not-allowed" />
              <div className="flex flex-wrap items-center gap-2 pr-7">
                <span className={`grid size-9 place-items-center rounded-full bg-gradient-to-br ${levelColors[plan.level]}`}>
                  <Icon aria-hidden size={20} className="text-white" />
                </span>
                <h3 className="text-xl font-bold text-slate-950">
                  <label htmlFor={id} className={`after:absolute after:inset-0 ${plan.available ? 'cursor-pointer' : 'cursor-not-allowed'}`}>{plan.name}</label>
                </h3>
              </div>
              <div id={id + '-summary'} className="mt-4">
                <p className="text-sm text-slate-600">
                  <strong className="mr-1 text-2xl text-slate-950">{upgrade && '+'}{plan.price} zł</strong> · {plan.days} dni
                </p>
                {!plan.available && <p className="mt-3 text-sm font-medium text-amber-900">{plan.reason}</p>}
              </div>
              <ul className="mt-4 space-y-2 text-sm text-slate-600">
                {plan.features.map(feature => (
                  <li key={feature} className="flex items-start gap-2">
                    <Check size={16} aria-hidden className="mt-0.5 shrink-0 text-emerald-700" />{promotionFeature(feature)}
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </fieldset>
      <div className="space-y-2 text-center">
        {options.some(option => option.available) && <>
          <button type="button" disabled={!selected || busy}
            onClick={() => {
              if (!selected || busy || submitting.current) return;
              submitting.current = true;
              checkout.mutate(selected.level);
            }}
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-indigo-700 px-5 py-3 font-semibold text-white hover:bg-indigo-800 disabled:cursor-not-allowed disabled:opacity-60">
            {checkout.isPending && <Loader2 className="size-5 animate-spin" aria-hidden />}
            {selected ? label + ' ' + selected.name + ' · ' + selected.price + ' zł' : 'Wybierz plan'}
          </button>
          <p className="text-sm text-slate-600">Po potwierdzeniu przejdziesz do płatności w Stripe.</p>
        </>}
        <Link href={withPromotionPlan('/moje-wydarzenia', choice)}
          className="inline-flex min-h-11 items-center text-sm font-semibold text-indigo-700 hover:underline">
          Wybierz inne wydarzenie
        </Link>
      </div>
    </section>
  );
}
