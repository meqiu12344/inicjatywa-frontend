'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import Link from 'next/link';
import { ArrowLeft, BarChart3, ExternalLink, FlaskConical, Link2, MousePointerClick, RefreshCw, Search, Settings, ShoppingBag, Wallet } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { affiliateHref } from '@/lib/affiliate';
import {
  getAffiliateReport,
  type AffiliateEvent,
  type AffiliateMetrics,
  type AffiliatePartner,
  type AffiliateReport,
} from '@/lib/api/affiliate-admin';
import { NetworkSettingsPanel } from './NetworkSettingsPanel';
import { NetworkResults } from './NetworkResults';

const money = new Intl.NumberFormat('pl-PL', { style: 'currency', currency: 'PLN' });
const percent = new Intl.NumberFormat('pl-PL', { style: 'percent', maximumFractionDigits: 2 });
const rate = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 2 });
const field = 'rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500';
const pageSize = 20;
const views = [
  { id: 'simulation', label: 'Symulacja', icon: FlaskConical },
  { id: 'network', label: 'Wyniki sieci', icon: BarChart3 },
  { id: 'settings', label: 'Ustawienia sieci', icon: Settings },
] as const;

function conversion(row: AffiliateMetrics) {
  return row.clicks ? percent.format(row.sales / row.clicks) : '—';
}

function Totals({ totals }: { totals: AffiliateMetrics }) {
  const cards = [
    { label: 'Kliknięcia', value: totals.clicks, icon: MousePointerClick, color: 'bg-indigo-50 text-indigo-700' },
    { label: 'Sprzedaże po zwrotach', value: totals.sales, icon: ShoppingBag, color: 'bg-sky-50 text-sky-700' },
    { label: 'Wartość sprzedaży netto', value: money.format(Number(totals.revenue)), icon: Wallet, color: 'bg-violet-50 text-violet-700' },
    { label: 'Prowizja testowa', value: money.format(Number(totals.commission)), icon: FlaskConical, color: 'bg-teal-50 text-teal-700' },
  ];
  return (
    <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {cards.map(({ label, value, icon: Icon, color }) => (
        <div key={label} className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <dt className="flex items-center gap-2 text-sm font-medium text-gray-600">
            <Icon className={`rounded-lg p-2 h-9 w-9 shrink-0 ${color}`} aria-hidden="true" />
            {label}
          </dt>
          <dd className="mt-2 text-2xl font-bold tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function EventName({ event }: { event: AffiliateEvent }) {
  const simulation = event.can_test && affiliateHref(event.event_id);
  const eventUrl = `/wydarzenia/${encodeURIComponent(event.event_slug || String(event.event_id))}`;
  return (
    <>
      {event.can_test ? (
        <a href={eventUrl} target="_blank" rel="noopener noreferrer" className="text-indigo-700 hover:underline">
          {event.event_title} <ExternalLink className="inline h-3.5 w-3.5" aria-hidden="true" />
        </a>
      ) : event.event_title}
      <div className="mt-1 text-xs font-normal text-gray-600">{event.partner_name} · {event.host} · #{event.event_id}</div>
      {simulation && (
        <a
          href={simulation}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-800 hover:bg-indigo-100"
          aria-label={`Otwórz symulację dla wydarzenia ${event.event_title}`}
        >
          <FlaskConical className="h-4 w-4" aria-hidden="true" />
          Otwórz symulację
        </a>
      )}
    </>
  );
}

const columns = [
  { title: 'Kliknięcia', value: (row: AffiliateMetrics) => row.clicks },
  { title: 'Sprzedaże', value: (row: AffiliateMetrics) => row.sales },
  { title: 'Zwroty', value: (row: AffiliateMetrics) => row.refunds },
  { title: 'Konwersja', value: conversion },
  { title: 'Sprzedaż netto', value: (row: AffiliateMetrics) => money.format(Number(row.revenue)) },
  { title: 'Prowizja', value: (row: AffiliateMetrics) => money.format(Number(row.commission)) },
];

function MetricsTable({ rows, label }: { rows: (AffiliatePartner | AffiliateEvent)[]; label: string }) {
  return (
    <div className="overflow-x-auto">
      <table className="block w-full text-sm lg:table">
        <thead className="hidden border-y border-gray-200 bg-gray-50 text-xs font-medium text-gray-600 lg:table-header-group">
          <tr>
            <th scope="col" className="px-5 py-3 text-left">{label}</th>
            {columns.map(({ title }) => <th key={title} scope="col" className="whitespace-nowrap px-4 py-3 text-right">{title}</th>)}
          </tr>
        </thead>
        <tbody className="block divide-y divide-gray-100 border-t border-gray-100 lg:table-row-group">
          {rows.map(row => {
            const isEvent = 'event_id' in row;
            return (
              <tr
                data-event-id={isEvent ? row.event_id : undefined}
                key={isEvent ? `${row.partner}-${row.host}-${row.event_id}` : row.partner}
                className="grid grid-cols-2 gap-3 p-5 hover:bg-gray-50 sm:grid-cols-3 lg:table-row"
              >
                <th scope="row" className="col-span-full min-w-0 text-left font-semibold [overflow-wrap:anywhere] lg:w-1/3 lg:px-5 lg:py-4">
                  {isEvent ? <EventName event={row} /> : (
                    <>
                      {row.partner_name}
                      <div className="mt-1 text-xs font-normal text-gray-600">
                        Stawka {rate.format(Number(row.rate))}% · {row.window_days} {row.window_days === 1 ? 'dzień' : 'dni'} na zakup
                      </div>
                    </>
                  )}
                </th>
                {columns.map(({ title, value }) => (
                  <td key={title} data-label={title} className="tabular-nums last:font-semibold last:text-teal-800 lg:whitespace-nowrap lg:px-4 lg:py-4 lg:text-right">
                    <span className="block text-xs font-normal text-gray-500 lg:hidden">{title}</span>
                    {value(row)}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function EventList({ events, partners }: AffiliateReport) {
  const [partner, setPartner] = useState('');
  const [search, setSearch] = useState('');
  const [available, setAvailable] = useState(false);
  const [limit, setLimit] = useState(pageSize);
  const term = search.trim().toLocaleLowerCase('pl');
  const filtered = events.filter(row =>
    (!partner || row.partner === partner)
    && (!available || row.can_test)
    && (!term || `${row.event_title} ${row.host} #${row.event_id}`.toLocaleLowerCase('pl').includes(term))
  );
  return (
    <section className="rounded-xl border border-gray-200 bg-white shadow-sm">
      <div className="space-y-3 p-5">
        <h2 className="text-lg font-semibold">Wydarzenia <span className="ml-1 text-sm font-normal text-gray-500">({filtered.length})</span></h2>
        <p className="text-sm text-gray-600">
          Tytuł prowadzi do karty wydarzenia. Otwarcie symulacji w nowej karcie zapisuje kliknięcie testowe.
        </p>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <label className="relative min-w-0 flex-1">
            <span className="sr-only">Szukaj wydarzenia</span>
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-gray-500" aria-hidden="true" />
            <input type="search" value={search} onChange={e => { setSearch(e.target.value); setLimit(pageSize); }}
              placeholder="Tytuł, domena lub numer wydarzenia" className={`${field} w-full pl-9`} />
          </label>
          <select aria-label="Partner" className={field} value={partner} onChange={e => { setPartner(e.target.value); setLimit(pageSize); }}>
            <option value="">Wszyscy partnerzy</option>
            {partners.map(p => <option key={p.partner} value={p.partner}>{p.partner_name}</option>)}
          </select>
          <label className="inline-flex items-center gap-2 text-sm">
            <input type="checkbox" className="h-4 w-4 accent-indigo-600" checked={available} onChange={e => { setAvailable(e.target.checked); setLimit(pageSize); }} />
            Tylko dostępne do testu
          </label>
        </div>
      </div>
      {filtered.length ? (
        <MetricsTable label="Wydarzenie" rows={filtered.slice(0, limit)} />
      ) : (
        <p className="border-t p-5 text-sm text-gray-600" role="status">
          {events.length ? 'Brak wyników. Zmień filtry lub wyszukiwaną frazę.' : 'Brak wydarzeń z linkiem partnera w tym okresie.'}
        </p>
      )}
      {filtered.length > limit && (
        <button type="button" className="w-full border-t py-4 text-sm font-semibold text-indigo-700 hover:bg-indigo-50" onClick={() => setLimit(limit + pageSize)}>
          Pokaż więcej wydarzeń ({limit} z {filtered.length})
        </button>
      )}
    </section>
  );
}

export default function AffiliateDashboard() {
  const { user, isAuthenticated, isLoading } = useAuth();
  const [days, setDays] = useState(30);
  const [view, setView] = useState<typeof views[number]['id']>('simulation');
  const allowed = isAuthenticated && user?.is_staff;
  const report = useQuery({
    queryKey: ['affiliate-admin', user?.id, days],
    queryFn: ({ signal }) => getAffiliateReport(days, signal),
    enabled: !isLoading && !!allowed,
    staleTime: 0,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: true,
  });

  if (isLoading) return <p className="p-8 text-center" role="status">Sprawdzamy uprawnienia…</p>;
  if (!allowed) {
    return (
      <div className="space-y-3 p-10 text-center">
        <h1 className="text-xl font-semibold">Tylko dla administratorów</h1>
        <Link className="text-indigo-700 hover:underline" href={isAuthenticated ? '/' : '/logowanie?redirect=/admin/afiliacja'}>
          {isAuthenticated ? 'Strona główna' : 'Zaloguj się'}
        </Link>
      </div>
    );
  }

  const data = report.data;
  const denied = isAxiosError(report.error) && report.error.response?.status === 403;
  return (
    <div className="mx-auto max-w-7xl space-y-5 px-4 py-8 text-gray-900 sm:px-6 lg:px-8">
      <Link href="/admin" className="inline-flex items-center gap-2 text-sm text-gray-600 hover:text-gray-900">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Panel administracyjny
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="flex items-center gap-3 text-3xl font-bold">
          <Link2 className="h-8 w-8 text-teal-700" aria-hidden="true" /> Afiliacja
        </h1>
        <div className="flex flex-wrap gap-2">
          <select hidden={view === 'settings'} aria-label="Okres kliknięć" className={field} value={days} onChange={e => setDays(Number(e.target.value))}>
            <option value={1}>Dzisiaj</option>
            {[7, 30, 90].map(d => <option key={d} value={d}>Ostatnie {d} dni</option>)}
            <option value={0}>Cały okres</option>
          </select>
          <button type="button" className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-70"
            onClick={() => void report.refetch()} disabled={report.isFetching}>
            <RefreshCw className={`h-4 w-4 ${report.isFetching ? 'animate-spin' : ''}`} aria-hidden="true" />
            Odśwież
          </button>
        </div>
      </div>
      <div role="group" aria-label="Widok afiliacji" className="grid grid-cols-3 gap-1 rounded-xl border border-gray-200 bg-white p-1 sm:flex sm:w-fit">
        {views.map(({ id, label, icon: Icon }) => (
          <button type="button" key={id} aria-pressed={id === view} onClick={() => setView(id)}
            className={`flex flex-col items-center justify-center gap-1 rounded-lg px-1 py-2 text-xs font-semibold sm:flex-row sm:gap-2 sm:px-4 sm:text-sm ${id === view ? 'bg-teal-700 text-white' : 'text-gray-700 hover:bg-gray-100'}`}>
            <Icon className="h-4 w-4" aria-hidden="true" /> {label}
          </button>
        ))}
      </div>
      {report.isError ? (
        <p role="alert" className="rounded-lg bg-red-50 p-5 text-red-800">
          {denied ? 'Brak uprawnień do raportu afiliacji.' : 'Nie udało się pobrać raportu. Spróbuj ponownie przyciskiem „Odśwież”.'}
        </p>
      ) : !data ? (
        <p role="status" className="p-8 text-center text-gray-600">Pobieramy statystyki…</p>
      ) : view !== 'simulation' && (!data.network_report || !data.networks) ? (
        <p role="status" className="rounded-lg bg-gray-100 p-4 text-sm">Serwer testowy nie udostępnia jeszcze połączeń z sieciami.</p>
      ) : view === 'settings' ? (
        <NetworkSettingsPanel key={user?.id} networks={data.networks} canManage={data.can_manage} refresh={report.refetch} />
      ) : view === 'network' ? (
        <NetworkResults {...data.network_report} />
      ) : (
        <>
          <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
            <strong>Symulacja.</strong> Sprzedaż, zwroty, stawki i prowizje służą wyłącznie do testów. Partnerzy nie wypłacają tych kwot.
          </p>
          <Totals totals={data.totals} />
          {data.totals.clicks === 0 && (
            <p className="rounded-lg bg-indigo-50 p-4 text-sm text-indigo-900" role="status">
              Brak kliknięć w tym okresie. Otwórz symulację przy wybranym wydarzeniu, aby sprawdzić przypisanie sprzedaży.
            </p>
          )}
          <section className="rounded-xl border border-gray-200 bg-white shadow-sm">
            <div className="p-5">
              <h2 className="text-lg font-semibold">Partnerzy</h2>
              <p className="mt-1 text-sm text-gray-600">
                Okres określa datę kliknięcia. Konwersja to odsetek kliknięć zakończonych zakupem po odjęciu zwrotów.
              </p>
            </div>
            <MetricsTable rows={data.partners} label="Partner" />
          </section>
          <EventList {...data} />
        </>
      )}
    </div>
  );
}
