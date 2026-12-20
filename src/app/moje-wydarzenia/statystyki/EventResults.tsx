import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, ChevronDown, ChevronLeft, ChevronRight, Download, Search } from 'lucide-react';
import { Checklist } from './Quality';
import { count, downloadReport, metrics, rate, status, type Report } from './report';

const columns = [
  ['views', 'Wyświetlenia'], ['ticket_clicks', 'Bilety'], ['registrations', 'Rejestracje'], ['saves', 'Obserwacje'],
] as const;
type SortKey = typeof columns[number][0] | 'quality' | 'qualityHigh';
const pageSize = 6;
const nav = 'inline-flex min-h-10 items-center gap-1 rounded-xl border border-slate-200 px-2 text-sm font-semibold text-primary-700 hover:bg-primary-50 disabled:opacity-40';
const grid = 'lg:grid lg:grid-cols-[minmax(0,1.9fr)_minmax(0,2fr)_8rem] lg:items-center lg:gap-4';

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
    <section id="wyniki-wydarzen" className="min-w-0 scroll-mt-32 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-6">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900">Wyniki wydarzeń</h2>
          <p className="mt-1 text-sm text-slate-600">Bilety oznaczają kliknięcia w link do zakupu. Plik obejmuje wszystkie wyniki wyszukiwania.</p>
        </div>
        <button type="button" data-guide={rows.length ? "export" : undefined} disabled={!rows.length} onClick={() => downloadReport(filtered, data.daily)}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-primary-200 px-4 text-sm font-semibold text-primary-700 hover:bg-primary-50 disabled:opacity-50">
          <Download size={17} aria-hidden /> Pobierz CSV
        </button>
      </div>
      {!data.events.length ? (
        <div className="px-5 pb-6 text-sm text-slate-600">
          Nie masz jeszcze wydarzeń. <Link className="font-semibold text-primary-700 hover:underline" href="/wydarzenia/dodaj">Dodaj pierwsze wydarzenie</Link>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 pb-4 sm:px-6">
            <label className="relative min-w-0 grow sm:max-w-md">
              <Search size={17} className="pointer-events-none absolute top-3.5 left-3 text-slate-500" aria-hidden />
              <input data-guide="results" type="search" aria-label="Szukaj wydarzenia" placeholder="Szukaj wydarzenia" value={term}
                onChange={e => { setTerm(e.target.value); setIndex(0); }}
                className="min-h-11 w-full rounded-xl border border-slate-200 py-2 pr-3 pl-10 text-base outline-primary-600 sm:text-sm" />
            </label>
            {data.events.some(event => !!event.quality) && (
              <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold text-slate-700">
                <input type="checkbox" className="size-4 accent-primary-700" checked={incomplete}
                  onChange={event => { changeFilter(event.target.checked); setIndex(0); }} />
                Tylko do uzupełnienia
              </label>
            )}
            <label className="flex max-w-full items-center gap-2 text-sm text-slate-600">
              Sortuj
              <select aria-label="Sortuj wydarzenia" value={sort} onChange={e => { setSort(e.target.value as SortKey); setIndex(0); }}
                className="min-h-11 min-w-0 rounded-xl border border-slate-200 bg-white px-2 text-sm text-slate-900">
                <option value="quality">Ocena od najniższej</option>
                <option value="qualityHigh">Ocena od najwyższej</option>
                {columns.map(([key]) => <option key={key} value={key}>{metrics[key]}</option>)}
              </select>
            </label>
          </div>
          <div aria-hidden className={'hidden bg-slate-50 px-6 py-3 text-xs font-semibold text-slate-600 ' + grid}>
            <span>Wydarzenie</span>
            <div className="grid grid-cols-4 text-center">{columns.map(([key, label]) => <span key={key}>{label}</span>)}</div>
          </div>
          <ul className="divide-y divide-slate-100">
            {rows.map(row => (
              <li key={row.id} id={'event-result-' + row.id} className={'px-4 py-4 sm:px-6 ' + grid}
                onClickCapture={event => {
                  const link = (event.target as Element).closest('a');
                  if (link && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
                    const detail = link.pathname.endsWith('/statystyki');
                    remember({ sort, term, index: page, expanded: detail ? row.id : undefined, checked: detail ? undefined : row.id });
                  }
                }}>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold leading-relaxed text-slate-900 [overflow-wrap:anywhere]">{row.title}</h3>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="text-xs text-slate-500">{status(row)} · #{row.id}</span>
                    {row.quality && <button type="button" aria-expanded={checked === row.id}
                      aria-controls={'event-quality-' + row.id} data-event-quality={row.id}
                      aria-label={'Ocena jakości „' + row.title + '” · ' + row.quality.score + '/100'}
                      onClick={() => setChecked(checked === row.id ? undefined : row.id)}
                      className={'inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold hover:underline ' +
                        (row.quality.score === 100 ? 'bg-emerald-50 text-emerald-800' : 'bg-primary-50 text-primary-800')}>
                      Jakość {row.quality.score}/100 <ChevronDown size={14} aria-hidden className={checked === row.id ? 'rotate-180' : ''} />
                    </button>}
                  </div>
                </div>
                <dl className="my-3 grid grid-cols-2 gap-y-3 sm:grid-cols-4 sm:text-center lg:my-0">
                  {columns.map(([key, label]) => (
                    <div key={key}>
                      <dt className="text-xs text-slate-500 lg:sr-only">{label}</dt>
                      <dd className={'font-semibold tabular-nums ' + (key === sort ? 'text-primary-700' : 'text-slate-800')}>{count(row[key])}</dd>
                    </div>
                  ))}
                </dl>
                <button type="button" aria-expanded={expanded === row.id}
                  aria-controls={'event-summary-' + row.id} aria-label={'Szczegóły wyników „' + row.title + '”'}
                  onClick={() => setExpanded(expanded === row.id ? undefined : row.id)}
                  className="inline-flex min-h-10 items-center gap-1.5 text-sm font-semibold text-primary-700 hover:underline lg:justify-self-end">
                  {expanded === row.id ? 'Zwiń' : 'Szczegóły'} <ChevronDown size={16} aria-hidden className={expanded === row.id ? 'rotate-180' : ''} />
                </button>
                <div id={'event-quality-' + row.id} hidden={checked !== row.id} className="mt-2 rounded-xl bg-slate-50 p-2 sm:p-4 lg:col-span-3 lg:mt-0">
                  {checked === row.id && row.quality && <Checklist quality={row.quality} editor={'/moje-wydarzenia/' + row.id + '/edytuj'} />}
                </div>
                <div id={'event-summary-' + row.id} hidden={expanded !== row.id} className="mt-2 rounded-xl bg-slate-50 p-4 lg:col-span-3 lg:mt-0">
                  <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
                    {(['card_impressions', 'card_clicks', 'shares', 'contact_clicks', 'website_clicks'] as const).map(key => (
                      <div key={key} className="flex items-start justify-between gap-2 sm:block">
                        <dt className="text-slate-600">{metrics[key]}</dt><dd className="font-bold text-slate-900">{count(row[key])}</dd>
                      </div>
                    ))}
                    <div className="flex items-start justify-between gap-2 sm:block">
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
          {!rows.length && <p className="p-5 text-sm text-slate-600" role="status">Nie znaleziono wydarzeń. <button type="button" className="font-semibold text-primary-700" onClick={() => { setTerm(''); changeFilter(false); setIndex(0); }}>Wyczyść filtry</button></p>}
          {pages > 1 && <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-4 py-3 sm:px-6">
            <span role="status" className="text-sm text-slate-600">Strona {page + 1} z {pages} · Wyniki {count(filtered.length)}</span>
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
