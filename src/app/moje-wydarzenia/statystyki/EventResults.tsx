import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, CalendarPlus, ChevronDown, ChevronLeft, ChevronRight, Download, Search, SearchX } from 'lucide-react';
import { Checklist } from './Quality';
import { count, downloadReport, metrics, rate, status, type Report } from './report';

const columns = [
  ['views', 'Wyświetlenia'], ['ticket_clicks', 'Bilety'], ['registrations', 'Rejestracje'], ['saves', 'Obserwacje'],
] as const;
type SortKey = typeof columns[number][0] | 'quality' | 'qualityHigh';
const pageSize = 6;
const nav = 'inline-flex min-h-10 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold text-sky-800 transition-colors hover:bg-sky-50 disabled:opacity-40';
const grid = 'lg:grid lg:grid-cols-[minmax(0,1.55fr)_minmax(22rem,2fr)_13rem] lg:items-center lg:gap-4';

export type TableState = {
  checked?: number; expanded?: number; sort: SortKey; term: string; index: number;
};
type Props = {
  data: Report; incomplete: boolean; changeFilter: (value: boolean) => void;
  initial?: TableState; remember: (table: TableState) => void;
};

export default function EventResults({ data, incomplete, changeFilter, initial, remember }: Props) {
  const [checked, setChecked] = useState(initial?.checked);
  const [expanded, setExpanded] = useState(initial?.expanded);
  const [sort, setSort] = useState<SortKey>(initial?.sort ?? (incomplete ? 'quality' : 'views'));
  const [term, setTerm] = useState(initial?.term ?? '');
  const [index, setIndex] = useState<number>();
  useEffect(() => {
    if (!initial) return;
    const id = initial.expanded ?? initial.checked;
    const frame = requestAnimationFrame(() => {
      const row = document.getElementById('event-result-' + id);
      (row ?? document.getElementById('wyniki-wydarzen'))?.scrollIntoView({ block: 'center' });
    });
    return () => cancelAnimationFrame(frame);
  }, [initial]);
  const filtered = useMemo(() => {
    const query = term.trim().toLocaleLowerCase('pl');
    return data.events.filter(row => (!incomplete || (row.quality && row.quality.score < 100))
      && row.title.toLocaleLowerCase('pl').includes(query)).sort((a, b) => {
        if (sort === 'quality') return (a.quality?.score ?? 101) - (b.quality?.score ?? 101);
        if (sort === 'qualityHigh') return (b.quality?.score ?? -1) - (a.quality?.score ?? -1);
        return b[sort] - a[sort];
      });
  }, [term, data.events, sort, incomplete]);
  const pages = Math.ceil(filtered.length / pageSize);
  // A quality edit or a new view can move the selected row to a different page.
  const selected = initial?.expanded ?? initial?.checked;
  const position = index == null && selected != null ? filtered.findIndex(row => row.id === selected) : -1;
  const restoredPage = position >= 0 ? Math.floor(position / pageSize) : initial?.index ?? 0;
  const page = Math.max(0, Math.min(index ?? restoredPage, pages - 1));
  const rows = filtered.slice(page * pageSize, (page + 1) * pageSize);

  return (
    <section id="wyniki-wydarzen" tabIndex={-1} aria-labelledby="wyniki-tytul"
      className="min-w-0 scroll-mt-24 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="p-4 sm:px-6 sm:py-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <h2 id="wyniki-tytul" className="text-base font-bold tracking-tight text-slate-950 min-[360px]:text-lg sm:text-xl">Wyniki wydarzeń</h2>
            {!!data.events.length && <span role="status" className="sr-only rounded-md bg-slate-100 text-xs font-semibold tabular-nums text-slate-700 sm:not-sr-only sm:px-2 sm:py-1">
              <span className="sr-only">Liczba wyników </span>{count(filtered.length)}
            </span>}
          </div>
          <button type="button" data-guide={rows.length ? 'export' : undefined} disabled={!rows.length}
            onClick={() => downloadReport(filtered, data.daily)} aria-label="Pobierz CSV"
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-sm font-semibold text-sky-800 shadow-sm transition hover:border-sky-200 hover:bg-sky-50 disabled:opacity-50 sm:gap-2 sm:px-3">
            <Download size={16} aria-hidden /> <span><span className="hidden sm:inline">Pobierz </span>CSV</span>
          </button>
        </div>
        {!!data.events.length && <>
          <p className="mt-1 text-xs leading-relaxed text-slate-600 sm:text-sm">„Bilety” to kliknięcia w link do zakupu. Plik CSV obejmuje wszystkie pasujące wydarzenia.</p>
          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
            <label className="relative min-w-0 basis-full lg:mr-auto lg:max-w-md lg:flex-1">
              <Search size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" aria-hidden />
              <input data-guide="results" type="search" aria-label="Szukaj wydarzenia" placeholder="Szukaj wydarzenia" value={term}
                onChange={e => { setTerm(e.target.value); setIndex(0); }}
                className="min-h-11 w-full rounded-lg border border-slate-200 bg-slate-50/60 py-2 pl-10 pr-3 text-base text-slate-950 outline-sky-700 placeholder:text-slate-500 focus:bg-white sm:text-sm" />
            </label>
            {data.events.some(event => !!event.quality) && (
              <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 text-sm font-medium text-slate-700">
                <input type="checkbox" className="size-4 accent-sky-700" checked={incomplete}
                  onChange={event => { changeFilter(event.target.checked); setIndex(0); }} />
                Tylko do uzupełnienia
              </label>
            )}
            <label className="flex min-w-0 max-w-full grow items-center gap-2 text-sm text-slate-600 sm:ml-auto sm:grow-0">
              Sortuj
              <select aria-label="Sortuj wydarzenia" value={sort} onChange={e => { setSort(e.target.value as SortKey); setIndex(0); }}
                className="min-h-11 min-w-0 flex-auto rounded-lg border border-slate-200 bg-white px-2 text-sm font-medium text-slate-900 outline-sky-700">
                <option value="quality">Ocena od najniższej</option>
                <option value="qualityHigh">Ocena od najwyższej</option>
                {columns.map(([key]) => <option key={key} value={key}>{metrics[key]}</option>)}
              </select>
            </label>
          </div>
        </>}
      </div>
      {!data.events.length ? (
        <div className="flex flex-col items-center gap-3 border-t border-slate-100 bg-slate-50/60 p-6 text-center">
          <CalendarPlus size={24} className="text-sky-700" aria-hidden />
          <p className="text-sm text-slate-600">Nie masz jeszcze wydarzeń.</p>
          <Link className="rounded-lg bg-sky-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-900" href="/wydarzenia/dodaj">Dodaj pierwsze wydarzenie</Link>
        </div>
      ) : (
        <>
          {!!rows.length && <div aria-hidden className={'hidden border-y border-slate-200 bg-slate-50 px-6 py-3 text-xs font-semibold text-slate-600 ' + grid}>
            <span>Wydarzenie</span>
            <div className="grid grid-cols-4 text-center">
              {columns.map(([key, label]) => <span key={key} className={sort === key ? 'text-sky-800' : ''}>{label}</span>)}
            </div>
            <span className={'w-24 text-center ' + (sort === 'quality' || sort === 'qualityHigh' ? 'text-sky-800' : '')}>Jakość</span>
          </div>}
          <ul className="divide-y divide-slate-200 border-t border-slate-200 lg:border-t-0">
            {rows.map(row => (
              <li key={row.id} id={'event-result-' + row.id}
                className={'grid min-w-0 grid-cols-1 gap-3 px-4 py-4 transition-colors sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:px-6 lg:py-3 ' + grid +
                  (checked === row.id || expanded === row.id ? ' bg-sky-50/40' : ' hover:bg-slate-50/60')}
                onClickCapture={event => {
                  const link = (event.target as Element).closest('a');
                  if (link && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
                    const detail = link.pathname.endsWith('/statystyki');
                    remember({ sort, term, index: page, expanded: detail ? row.id : undefined, checked: detail ? undefined : row.id });
                  }
                }}>
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold leading-snug text-slate-950 [overflow-wrap:anywhere]">{row.title}</h3>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
                    <span>{status(row)}</span><span className="text-slate-500">#{row.id}</span>
                  </div>
                </div>
                <dl className="grid min-w-0 grid-cols-2 gap-x-3 gap-y-1.5 rounded-lg bg-slate-50 p-2.5 [overflow-wrap:anywhere] sm:col-span-2 sm:grid-cols-4 sm:text-center lg:col-span-1 lg:gap-0 lg:bg-transparent lg:p-0">
                  {columns.map(([key, label]) => (
                    <div key={key} className="flex flex-wrap items-baseline justify-between gap-x-1 sm:block lg:px-1">
                      <dt className="text-xs text-slate-600 lg:sr-only">{label}</dt>
                      <dd className={'text-sm font-semibold tabular-nums sm:text-base ' + (key === sort ? 'text-sky-800' : 'text-slate-900')}>{count(row[key])}</dd>
                    </div>
                  ))}
                </dl>
                <div className="flex flex-wrap items-center justify-between gap-1 sm:col-start-2 sm:row-start-1 sm:min-w-[13rem] lg:col-start-auto lg:row-start-auto">
                  {row.quality && <button type="button" aria-expanded={checked === row.id}
                    aria-controls={'event-quality-' + row.id} data-event-quality={row.id}
                    aria-label={'Ocena jakości „' + row.title + '” · ' + row.quality.score + '/100'}
                    onClick={() => setChecked(checked === row.id ? undefined : row.id)}
                    className={'inline-flex min-h-10 items-center justify-center gap-1 rounded-lg px-2 text-xs font-semibold tabular-nums transition-colors lg:w-24 ' +
                      (row.quality.score === 100 ? 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100' : 'bg-sky-50 text-sky-800 hover:bg-sky-100')}>
                    <span className="lg:hidden">Jakość</span>{row.quality.score}/100
                    <ChevronDown size={14} aria-hidden className={checked === row.id ? 'rotate-180' : ''} />
                  </button>}
                  <button type="button" aria-expanded={expanded === row.id}
                    aria-controls={'event-summary-' + row.id} aria-label={'Szczegóły wyników „' + row.title + '”'}
                    onClick={() => setExpanded(expanded === row.id ? undefined : row.id)}
                    className="ml-auto inline-flex min-h-10 items-center gap-1.5 rounded-lg px-1.5 text-sm font-semibold text-sky-800 hover:bg-sky-50">
                    {expanded === row.id ? 'Zwiń' : 'Szczegóły'} <ChevronDown size={16} aria-hidden className={expanded === row.id ? 'rotate-180' : ''} />
                  </button>
                </div>
                <div id={'event-quality-' + row.id} hidden={checked !== row.id} className="min-w-0 rounded-xl border border-slate-200 bg-white p-2 sm:col-span-2 sm:p-4 lg:col-span-3">
                  {checked === row.id && row.quality && <Checklist quality={row.quality} editor={'/moje-wydarzenia/' + row.id + '/edytuj'} />}
                </div>
                <div id={'event-summary-' + row.id} hidden={expanded !== row.id} className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 [overflow-wrap:anywhere] sm:col-span-2 lg:col-span-3">
                  <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
                    {(['card_impressions', 'card_clicks', 'shares', 'contact_clicks', 'website_clicks'] as const).map(key => (
                      <div key={key} className="flex flex-wrap items-start justify-between gap-x-2 sm:block">
                        <dt className="text-slate-600">{metrics[key]}</dt><dd className="font-bold text-slate-900">{count(row[key])}</dd>
                      </div>
                    ))}
                    <div className="flex flex-wrap items-start justify-between gap-x-2 sm:block">
                      <dt className="text-slate-600">Rejestracje / wyświetlenia</dt>
                      <dd className="font-bold text-slate-900">{rate(row.registrations, row.views)}</dd>
                    </div>
                  </dl>
                  <Link prefetch={false} href={'/moje-wydarzenia/' + row.id + '/statystyki?days=' + data.timeframe_days + '&from=centrum'}
                    aria-label={'Statystyki wydarzenia „' + row.title + '”'}
                    className="mt-3 inline-flex min-h-10 items-center gap-1.5 text-sm font-semibold text-primary-700 hover:underline">
                    Osobny raport wydarzenia <ArrowRight size={16} aria-hidden />
                  </Link>
                  <p className="text-xs text-slate-600">Raport otworzy się dla tego samego okresu.</p>
                </div>
              </li>
            ))}
          </ul>
          {!rows.length && <div className="flex flex-col items-center gap-2 p-6 text-center" role="status">
            <SearchX size={24} className="text-slate-500" aria-hidden />
            <p className="text-sm text-slate-600">Nie znaleziono wydarzeń.</p>
            <button type="button" className="min-h-10 text-sm font-semibold text-sky-800 hover:underline"
              onClick={() => { setTerm(''); changeFilter(false); setIndex(0); }}>Wyczyść filtry</button>
          </div>}
          {pages > 1 && <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50/60 px-4 py-3 sm:px-6">
            <span role="status" className="text-sm tabular-nums text-slate-600">Strona {page + 1} z {pages} · Wyniki {count(filtered.length)}</span>
            <div className="flex gap-2">
              <button type="button" className={nav} disabled={!page} onClick={() => setIndex(page - 1)}><ChevronLeft size={16} aria-hidden /> Wstecz</button>
              <button type="button" className={nav} disabled={page >= pages - 1} onClick={() => setIndex(page + 1)}>Dalej <ChevronRight size={16} aria-hidden /></button>
            </div>
          </div>}
        </>
      )}
    </section>
  );
}
