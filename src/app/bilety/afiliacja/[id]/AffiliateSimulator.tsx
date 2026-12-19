'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, CheckCircle2, Clock, ExternalLink, FlaskConical, RotateCcw } from 'lucide-react';
import { get, getErrorMessage, post } from '@/lib/api/client';
import { estimatedCommission, originalSellerUrl, simulationAmount } from '@/lib/affiliate';
import { formatPln } from '@/lib/utils/polish';

interface Simulation {
  partner_name: string;
  host: string;
  event_id: number;
  event_title: string;
  event_slug: string;
  original_url: string | null;
  rate: string;
  suggested_amount: string;
  amount: string | null;
  commission: string | null;
  status: 'clicked' | 'sold' | 'refunded' | 'expired';
  expires_at: string;
}

type Action = { action: 'buy'; amount: string } | { action: 'refund' };

const statusLabels = {
  clicked: 'Zapisano kliknięcie',
  sold: 'Zapisano zakup testowy',
  refunded: 'Zapisano zwrot testowy',
  expired: 'Link testowy wygasł',
};

export default function AffiliateSimulator({ id }: { id: string }) {
  const [input, setInput] = useState<string>();
  const cache = useQueryClient();
  const key = ['affiliate-simulation', id];
  const url = `/statistics/affiliate/simulate/${id}/`;
  const { data, error, isFetching, refetch } = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => get<Simulation>(url, { signal }),
    staleTime: 0,
    refetchOnWindowFocus: true,
    retry: false,
  });
  const action = useMutation({
    mutationFn: (command: Action) => post<Simulation>(url, command),
    onSuccess: updated => cache.setQueryData(key, updated),
    // Po utracie odpowiedzi lub zmianie w drugiej karcie odczytujemy stan przed ponowną próbą.
    onError: async () => { await refetch(); },
  });

  if (!data) {
    return (
      <div className="mx-auto max-w-xl space-y-4 px-4 py-12">
        {error ? (
          <>
            <p role="alert">{getErrorMessage(error, 'Nie udało się odczytać kliknięcia testowego.')}</p>
            <button type="button" className="btn-primary" disabled={isFetching} onClick={() => refetch()}>
              Spróbuj ponownie
            </button>
          </>
        ) : <p role="status">Otwieranie symulacji…</p>}
      </div>
    );
  }

  const { status } = data;
  const canBuy = status === 'clicked';
  const busy = action.isPending || isFetching;
  const seller = originalSellerUrl(data.original_url, data.host);
  const amountText = input ?? data.suggested_amount.replace('.', ',');
  const amount = simulationAmount(amountText);
  const rate = Number(data.rate);
  const commission = canBuy
    ? (amount ? formatPln(estimatedCommission(amount, rate)) : '—')
    : formatPln(status === 'sold' ? data.commission : 0);

  return (
    <div className="mx-auto max-w-2xl space-y-5 px-4 py-8 sm:py-12">
      <Link className="inline-flex items-center gap-2 text-sm font-medium text-primary-700 hover:underline"
        href={`/wydarzenia/${encodeURIComponent(data.event_slug || String(data.event_id))}`}>
        <ArrowLeft size={16} aria-hidden /> Wróć do wydarzenia
      </Link>
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="space-y-3 bg-slate-900 p-5 text-white sm:p-7">
          <div className="flex items-center gap-2 text-sm font-medium text-sky-200">
            <FlaskConical size={18} aria-hidden /> Test afiliacji · {data.partner_name}
          </div>
          <h1 className="text-2xl font-semibold">Symulacja zakupu u partnera</h1>
          <p className="text-sm leading-6 text-slate-200">
            Wynik trafi do statystyk testowych. Nie pobierzemy pieniędzy ani nie wystawimy biletu.
          </p>
        </div>
        <div className="space-y-5 p-5 sm:p-7">
          <div>
            <h2 className="break-words text-lg text-slate-900">{data.event_title}</h2>
            <div className="mt-2 flex items-center gap-2 text-sm font-medium text-slate-700" role="status">
              {status === 'expired' ? <Clock size={17} aria-hidden /> : <CheckCircle2 size={17} className="text-emerald-600" aria-hidden />}
              {statusLabels[status]}
            </div>
          </div>
          <form className="space-y-4" onSubmit={event => {
            event.preventDefault();
            if (canBuy && amount && !busy) action.mutate({ action: 'buy', amount });
          }}>
            {canBuy && (
              <div>
                <label htmlFor="simulation-amount" className="mb-1.5 block text-sm font-medium text-slate-700">
                  Wartość sprzedaży netto (zł)
                </label>
                <input id="simulation-amount" inputMode="decimal" autoComplete="off" className="input"
                  value={amountText} disabled={action.isPending} aria-invalid={!amount}
                  aria-describedby={!amount ? 'amount-error' : undefined}
                  onChange={event => { setInput(event.target.value); action.reset(); }} />
                {!amount && (
                  <p id="amount-error" className="mt-1 text-sm text-red-700">
                    Podaj kwotę od 0,01 do 99 999,99 zł z dokładnością do grosza.
                  </p>
                )}
              </div>
            )}
            {status !== 'expired' && (
              <dl className="space-y-3 rounded-xl bg-slate-50 p-4 text-sm text-slate-700">
                {!canBuy && (
                  <div className="flex items-center justify-between gap-3">
                    <dt>{status === 'refunded' ? 'Zwrócona kwota netto' : 'Sprzedaż netto'}</dt>
                    <dd className="font-semibold">{formatPln(data.amount)}</dd>
                  </div>
                )}
                <div className="flex items-center justify-between gap-3">
                  <dt>Przykładowa stawka</dt>
                  <dd>{rate.toLocaleString('pl-PL', { minimumFractionDigits: 2 })}%</dd>
                </div>
                <div className="flex items-center justify-between gap-3 border-t border-slate-200 pt-3">
                  <dt>{canBuy ? 'Szacowana prowizja' : 'Prowizja po rozliczeniu'}</dt>
                  <dd className="text-xl font-semibold text-primary-700" data-testid="affiliate-commission">{commission}</dd>
                </div>
              </dl>
            )}
            {canBuy && (
              <>
                <button type="submit" className="btn-primary w-full" disabled={busy || !amount}>
                  {action.isPending ? 'Zapisywanie…' : 'Symuluj zakup'}
                </button>
                <p className="text-sm text-slate-600">
                  Jedno kliknięcie pozwala na jeden zakup testowy. Link jest ważny do{' '}
                  <time dateTime={data.expires_at}>
                    {new Date(data.expires_at).toLocaleString('pl-PL', { dateStyle: 'medium', timeStyle: 'short' })}
                  </time>.
                </p>
              </>
            )}
            {status === 'sold' && (
              <button type="button" className="btn-secondary w-full" disabled={busy} onClick={() => action.mutate({ action: 'refund' })}>
                <RotateCcw size={16} aria-hidden /> {action.isPending ? 'Zapisywanie…' : 'Symuluj zwrot'}
              </button>
            )}
            {(status === 'refunded' || status === 'expired') && (
              <p className="text-sm text-slate-600">Aby powtórzyć test, otwórz link jeszcze raz na stronie wydarzenia.</p>
            )}
            {(action.error || error) && (
              <p role="alert" className="text-sm text-red-700">{getErrorMessage(action.error ?? error)}</p>
            )}
          </form>
        </div>
      </section>
      {seller && (
        <aside className="space-y-1 px-1 text-sm text-slate-600">
          <a className="inline-flex items-center gap-2 font-medium text-primary-700 hover:underline"
            href={seller} target="_blank" rel="noopener noreferrer nofollow">
            <ExternalLink size={16} aria-hidden /> Otwórz stronę {data.partner_name} bez afiliacji
          </a>
          <p>Opuszczasz środowisko testowe. U sprzedawcy obowiązują prawdziwe płatności.</p>
        </aside>
      )}
    </div>
  );
}
