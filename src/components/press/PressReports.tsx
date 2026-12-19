'use client';

import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Archive, CalendarDays, ChartNoAxesColumn, ChevronDown, ChevronUp, Download, ExternalLink, Files,
  Inbox, Info, Newspaper, Printer, Radio, RefreshCw, SlidersHorizontal, UsersRound,
} from 'lucide-react';
import { apiClient } from '@/lib/api/client';
import { downloadPressResource, pressError } from '@/lib/api/press';
import { EventSelector } from './MaterialEditor';
import { Feedback } from './PressFeedback';
import styles from './PressReports.module.css';

type Scope = 'admin' | 'organizer' | 'partner';
type Props = { scope: Scope; userId: number };
type Filters = { from: string; to: string; event: { id: number; title: string } | null };
const initialFilters: Filters = { from: '', to: '', event: null };
const labels = {
  newsrooms: 'Aktywne redakcje', downloads: 'Próby pobrania', received: 'Potwierdzone odbiory', publications: 'Deklaracje publikacji', broadcasts: 'Deklaracje emisji',
  views: 'Otwarcia', previews: 'Podglądy', plays: 'Odtworzenia', interests: 'Zainteresowania',
  files: 'Pliki w próbach', packages: 'Paczki ZIP', radio_packages: 'W tym radiowe',
  events: 'Wydarzenia', materials: 'Materiały',
};
type Metric = keyof typeof labels;
type Metrics = Record<Metric, number> & {
  declared_materials?: number; declaring_newsrooms?: number;
  publication_materials?: number; publication_newsrooms?: number;
  broadcast_materials?: number; broadcast_newsrooms?: number;
};
type Identity = {
  event_id?: number;
  event_date?: string | null;
  event_city?: string | null;
  material_id?: number | null;
};
type Row = Metrics & Identity & { label: string };
type Usage = Identity & {
  kind: 'publication' | 'broadcast';
  title: string;
  publication_url: string;
  created_at: string;
  newsroom?: string;
};
type Report = Identity & {
  scope: Scope;
  event_title: string | null;
  inferred_history?: boolean;
  unlinked_history?: boolean;
  totals: Metrics & { saves?: number };
  events: Row[];
  materials: Row[];
  topics: Row[];
  media?: Row[];
  kinds: Row[];
  newsrooms?: Row[];
  usage: Usage[];
  truncated: boolean;
};

const introductions = {
  admin: 'Aktywność partnerów w IK Media Hub, bez działań personelu.',
  organizer: 'Twoje wydarzenia i przesłane przez Ciebie materiały bez powiązanego wydarzenia.',
  partner: 'Aktywność Twojego konta dla materiałów, które nadal są dla Ciebie dostępne.',
};

const formatNumber = new Intl.NumberFormat('pl-PL');
const formatDay = new Intl.DateTimeFormat('pl-PL', {
  timeZone: 'Europe/Warsaw', day: '2-digit', month: '2-digit', year: 'numeric',
});

function ReportIdentity({ item }: { item: Identity }) {
  const details = [
    item.material_id && `Materiał #${item.material_id}`,
    item.event_id && `Wydarzenie #${item.event_id}`,
    item.event_date && formatDay.format(new Date(item.event_date)),
    item.event_city,
  ].filter(Boolean);
  return details.length ? <small className={styles.identity}>{details.join(' · ')}</small> : null;
}

function period({ from, to }: Filters) {
  const start = from && formatDay.format(new Date(from));
  const end = to && formatDay.format(new Date(to));
  if (start && end) return start === end ? start : start + ' – ' + end;
  if (start) return 'Od ' + start;
  if (end) return 'Do ' + end;
  return 'Cały okres';
}

// Offset calendar dates, not absolute hours, across the Warsaw daylight saving change.
function dateSpan(days: number) {
  if (!days) return { from: '', to: '' };
  const parts = formatDay.formatToParts(new Date());
  const part = (type: 'day' | 'month' | 'year') => Number(parts.find(p => p.type === type)?.value);
  const day = new Date(Date.UTC(part('year'), part('month') - 1, part('day')));
  const to = day.toISOString().slice(0, 10);
  day.setUTCDate(day.getUTCDate() - days + 1);
  return { from: day.toISOString().slice(0, 10), to };
}

function DateShortcuts({ filters, onChange }: { filters: Filters; onChange: (filters: Filters) => void }) {
  return (
    <div role="group" aria-label="Szybki wybór okresu" className={styles.shortcuts}>
      {[0, 7, 30, 90].map(days => {
        const range = dateSpan(days);
        const active = filters.from === range.from && filters.to === range.to;
        return (
          <button key={days} type="button" aria-pressed={active}
            aria-label={days ? `Ostatnie ${days} dni` : 'Cały okres'}
            onClick={() => onChange({ ...filters, ...dateSpan(days) })}>
            {days ? `${days} dni` : 'Cały okres'}
          </button>
        );
      })}
    </div>
  );
}

function ReportActions({ path }: { path: string }) {
  const pending = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => () => pending.current?.abort(), []);

  async function download() {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setError('');
    setBusy(true);
    try {
      await downloadPressResource(path + '&export=csv', 'raport-ik-media-hub.csv', controller.signal);
    } catch (failure) {
      if (!controller.signal.aborted) setError(pressError(failure));
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return (
    <div className={styles.actions}>
      <div className="press-actions">
        <button type="button" onClick={() => window.print()}><Printer size={16} />Drukuj / PDF</button>
        <button type="button" className="press-primary" disabled={busy} onClick={() => void download()}>
          <Download size={16} />{busy ? 'Pobieranie…' : 'Pobierz CSV'}
        </button>
      </div>
      <Feedback error={error} />
    </div>
  );
}

function DownloadBreakdown({ totals }: { totals: Metrics }) {
  const { downloads, packages, radio_packages: radio } = totals;
  const items = [
    { label: 'Pojedyncze pliki', count: downloads - packages },
    { label: 'Paczki standardowe', count: packages - radio },
    { label: 'Paczki radiowe', count: radio },
  ];
  return (
    <div className={styles.breakdown}>
      <h3><Archive size={17} aria-hidden /> Sposoby pobierania</h3>
      {downloads > 0 ? (
        <>
          <div className={styles.stack} aria-hidden="true">
            {items.map(item => <span key={item.label} style={{ flexGrow: item.count }} />)}
          </div>
          <ul>
            {items.map(item => (
              <li key={item.label}>{item.label}<strong>{formatNumber.format(item.count)}</strong></li>
            ))}
          </ul>
        </>
      ) : (
        <p>Po pierwszym pobraniu zobaczysz tu podział na pliki, paczki standardowe i radiowe.</p>
      )}
    </div>
  );
}

function Declarations({ totals }: { totals: Metrics }) {
  // A previous backend may still serve this page during the rollout.
  if (totals.declared_materials == null || !(totals.publications || totals.broadcasts)) return null;
  const rows = [
    { label: 'Publikacje', reports: totals.publications, materials: totals.publication_materials, newsrooms: totals.publication_newsrooms },
    { label: 'Emisje', reports: totals.broadcasts, materials: totals.broadcast_materials, newsrooms: totals.broadcast_newsrooms },
    { label: 'Łącznie', reports: totals.publications + totals.broadcasts, materials: totals.declared_materials, newsrooms: totals.declaring_newsrooms },
  ];
  return (
    <section className={styles.ranking}>
      <h3>Wykorzystanie materiałów</h3>
      <table aria-label="Deklaracje wykorzystania">
        <thead>
          <tr>
            <th scope="col">Rodzaj</th><th scope="col">Deklaracje</th>
            <th scope="col">Różne materiały</th><th scope="col">Zgłaszające redakcje</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(row => (
            <tr key={row.label}>
              <th scope="row">{row.label}</th>
              <td><span>Deklaracje</span>{formatNumber.format(row.reports)}</td>
              <td><span>Różne materiały</span>{formatNumber.format(row.materials ?? 0)}</td>
              <td><span>Zgłaszające redakcje</span>{formatNumber.format(row.newsrooms ?? 0)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className={styles.note}>
        Jedno konto może zgłosić dla materiału jedną emisję i jedną publikację. Powtórek nie liczymy.
        W wierszu „Łącznie” każdy materiał i każdą redakcję uwzględniamy raz, nawet jeśli dotyczą obu rodzajów zgłoszeń.
        Redakcje rozróżniamy po nazwie z chwili zgłoszenia. Data przy deklaracji wskazuje dzień zgłoszenia.
        Przy numerze wydarzenia podajemy datę jego rozpoczęcia, jeśli została zapisana.
      </p>
    </section>
  );
}

function Summary({ data }: { data: Report }) {
  const { totals, scope } = data;
  const partner = scope === 'partner';
  const main: { key: Metric; Icon: typeof Download }[] = [
    partner ? { key: 'materials', Icon: Files } : { key: 'newsrooms', Icon: UsersRound },
    { key: 'downloads', Icon: Download },
    { key: 'publications', Icon: Newspaper },
    { key: 'broadcasts', Icon: Radio },
  ];
  const details: Metric[] = ['views', 'previews', 'plays', 'interests', 'files', 'packages', 'radio_packages', 'events'];
  if (totals.received != null) details.unshift('received');
  if (!partner) details.push('materials');
  const empty = !Object.values(totals).some(Boolean);
  return (
    <section aria-label="Podsumowanie" className={styles.summary}>
      <dl className={styles.totals}>
        {main.map(({ key, Icon }) => (
          <div key={key} data-metric={key} className={styles.mainMetric}>
            <dt>{labels[key]}</dt>
            <dd>{formatNumber.format(totals[key])}<Icon size={20} aria-hidden /></dd>
          </div>
        ))}
      </dl>
      <div className={styles.secondary}>
        <div className={styles.activity}>
          <h3><ChartNoAxesColumn size={18} aria-hidden /> Aktywność w bibliotece</h3>
          <dl className={styles.details}>
            {details.map(key => (
              <div key={key} data-metric={key} className={styles.metric}>
                <dt>{labels[key]}</dt>
                <dd>{formatNumber.format(totals[key])}</dd>
              </div>
            ))}
            {scope === 'admin' && (
              <div data-metric="saves" className={styles.metric}>
                <dt>Zapisy</dt><dd>{formatNumber.format(totals.saves ?? 0)}</dd>
              </div>
            )}
          </dl>
        </div>
        {empty ? (
          <div role="status" className={styles.empty}>
            <Inbox size={24} aria-hidden />
            <strong>Brak aktywności w wybranym zakresie</strong>
            <p>Zmień filtry lub wróć po pierwszych działaniach w bibliotece.</p>
          </div>
        ) : <DownloadBreakdown totals={totals} />}
      </div>
      <div className={styles.caption}>
        <Info size={15} aria-hidden />
        <p className={styles.note}>
          Próbę pobrania ZIP liczymy raz, a jego pliki osobno. Publikacje i emisje zgłaszają partnerzy.
        </p>
      </div>
    </section>
  );
}

function Ranking({ title, rows, columns }: { title: string; rows?: Row[]; columns: Metric[] }) {
  const [expanded, setExpanded] = useState(false);
  if (!rows?.length) return null;
  const peak = Math.max(...rows.map(row => row.downloads));
  return (
    <section className={styles.ranking}>
      <h3>{title}</h3>
      <table aria-label={title}>
        <thead>
          <tr>
            <th scope="col">{title}</th>
            {columns.map(metric => <th scope="col" key={metric}>{labels[metric]}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i} className={!expanded && i >= 5 ? styles.extra : undefined}>
              <th scope="row">
                {row.label}
                <ReportIdentity item={row} />
                {peak > 0 && (
                  <span className={styles.bar} aria-hidden="true">
                    <span style={{ width: (100 * row.downloads / peak) + '%' }} />
                  </span>
                )}
              </th>
              {columns.map(metric => (
                <td key={metric}>
                  <span>{labels[metric]}</span>
                  {formatNumber.format(row[metric])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length > 5 && (
        <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {expanded ? <ChevronUp size={15} aria-hidden /> : <ChevronDown size={15} aria-hidden />}
          {expanded ? 'Pokaż mniej' : 'Pokaż więcej (' + (rows.length - 5) + ')'}
        </button>
      )}
    </section>
  );
}

function publicLink(value: string) {
  if (!value) return null;
  try {
    const link = new URL(value);
    if (!['http:', 'https:'].includes(link.protocol) || link.username || link.password) return null;
    return link;
  } catch {
    return null;
  }
}

function ReportedUsage({ data }: { data: Report }) {
  if (!data.usage.length) return null;
  return (
    <section className={styles.usage}>
      <h3>Zgłoszone publikacje i emisje</h3>
      <ul>
        {data.usage.map((item, index) => {
          const link = publicLink(item.publication_url);
          return (
            <li key={index}>
              <div>
                <span className={styles.usageKind} data-kind={item.kind}>
                  {item.kind === 'broadcast' ? <Radio size={14} aria-hidden /> : <Newspaper size={14} aria-hidden />}
                  {item.kind === 'broadcast' ? 'Emisja' : 'Publikacja'}
                </span>
                <time dateTime={item.created_at}>{formatDay.format(new Date(item.created_at))}</time>
                {data.scope === 'admin' && item.newsroom && <span>{item.newsroom}</span>}
              </div>
              <strong>{item.title}<ReportIdentity item={item} /></strong>
              {link && (
                <a href={link.href} rel="noreferrer noopener nofollow ugc" target="_blank">
                  <ExternalLink size={14} aria-hidden="true" /> {link.hostname}
                </a>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Results({ data }: { data: Report }) {
  const overview: Metric[] = ['downloads', 'interests', 'publications', 'broadcasts'];
  if (data.scope !== 'partner') overview.splice(1, 0, 'newsrooms');
  const consumption: Metric[] = ['downloads', 'views', 'previews', 'plays'];
  if (data.totals.received != null) {
    overview.splice(1, 0, 'received');
    consumption.splice(1, 0, 'received');
  }
  return (
    <>
      <Summary data={data} />
      {data.inferred_history && (
        <p className={styles.note}>
          Część starszych powiązań z wydarzeniami odtworzono według danych dostępnych przy aktualizacji systemu.
        </p>
      )}
      {data.unlinked_history && (
        <p className={styles.note}>
          Historia bez powiązania z materiałem jest uwzględniona tylko w zestawieniach ogólnych.
        </p>
      )}
      {data.truncated && (
        <p className={styles.note}>
          Na ekranie i wydruku pokazujemy do 10 pozycji w każdym zestawieniu i 25 ostatnich zgłoszeń.
          Pełne wyniki znajdziesz w CSV.
        </p>
      )}
      <Declarations totals={data.totals} />
      <ReportedUsage data={data} />
      <Ranking title="Wydarzenia" rows={data.events} columns={overview} />
      <Ranking title="Materiały" rows={data.materials} columns={[...consumption, 'publications', 'broadcasts']} />
      <Ranking title="Tematy" rows={data.topics} columns={overview} />
      {data.scope !== 'partner' && <Ranking title="Typy mediów" rows={data.media} columns={overview} />}
      <Ranking title="Rodzaje materiałów" rows={data.kinds} columns={consumption} />
      {data.scope === 'admin' && <Ranking title="Redakcje" rows={data.newsrooms} columns={[...consumption, 'publications', 'broadcasts']} />}
      <details className={styles.explanation}>
        <summary>Jak odczytywać wyniki?</summary>
        <p>
          Każdy rozpoczęty transfer to jedna próba, także dla całego ZIP. Odbiór oznacza, że przeglądarka
          potwierdziła pełny rozmiar danych. Zapisanie pliku na dysku i jego wykorzystanie pozostają odrębnymi czynnościami.
          Starsze pobrania i transfery przerwane lub bez potwierdzenia pozostają wyłącznie w liczbie prób.
        </p>
        <p>
          Paski porównują próby pobrania z najwyższym wynikiem w tym samym zestawieniu. Wydarzenia i materiały
          liczymy, jeśli odnotowano dla nich aktywność. Pobrania, podglądy, otwarcia, odtworzenia i zgłoszenia
          publikacji lub emisji przypisujemy do wydarzenia z chwili danej czynności. Typ medium pochodzi z bieżącego profilu.
        </p>
        {data.scope === 'organizer' && (
          <p>Po odpięciu lub usunięciu materiału w wynikach wydarzenia pozostają liczby zgłoszeń bez linków do publikacji.</p>
        )}
        <p>
          Otwarcie dotyczy szczegółów materiału, podgląd dotyczy pliku, a odtworzenie oznacza rozpoczęcie
          nagrania. Ponowne otwarcia lub odtworzenia tej samej pozycji z tego samego konta w tej samej minucie liczymy raz.
        </p>
        {data.scope !== 'partner' && (
          <p>
            Aktywna redakcja wykonała co najmniej jedno działanie, np. otworzyła materiał, pobrała plik lub zgłosiła publikację.
            Liczby redakcji w wierszach mogą się pokrywać.
          </p>
        )}
        <p>
          Zainteresowania obejmują nadal aktywne zgłoszenia z wybranego okresu i dotyczą bieżącego przypisania materiału.
          {data.scope === 'admin' && ' Zapisy obejmują pozycje z tego okresu, które partnerzy wciąż mają w Zapisanych, także po zgłoszeniu zainteresowania.'}
          {' '}Data przy publikacji lub emisji oznacza dzień zgłoszenia. IK nie weryfikuje zasięgu ani treści tych publikacji.
        </p>
      </details>
    </>
  );
}

function ReportPanel({ userId, scope }: Props) {
  const [filters, setFilters] = useState(initialFilters);
  const { from, to, event } = filters;
  const valid = !from || !to || from <= to;
  const params = new URLSearchParams({ scope });
  if (from) params.set('from', from);
  if (to) params.set('to', to);
  if (event) params.set('event', String(event.id));
  const path = '/press/reports/?' + params.toString();
  const report = useQuery({
    queryKey: ['press', userId, 'reports', scope, path],
    queryFn: async ({ signal }) => {
      const { data } = await apiClient.get<Report>(path, { signal });
      if (data.scope !== scope) throw new Error('Niezgodny zakres raportu');
      return data;
    },
    enabled: valid,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
  const result = valid && report.isSuccess && report.data.scope === scope ? report.data : null;
  return (
    <section className={styles.panel}>
      <div className="press-row">
        <h2>{scope === 'partner' ? 'Moje statystyki' : 'Raporty prasowe'}</h2>
        <button type="button" disabled={!valid || report.isFetching} onClick={() => void report.refetch()}>
          <RefreshCw size={16} />Odśwież
        </button>
      </div>
      <p className={styles.note}>{introductions[scope]}</p>
      <div className={styles.filters}>
        <div className={styles.presets}>
          <span><SlidersHorizontal size={16} aria-hidden /> Filtry raportu</span>
          <DateShortcuts filters={filters} onChange={setFilters} />
        </div>
        <label>
          Data od
          <input type="date" name="from" value={from} aria-invalid={!valid}
            onChange={e => setFilters({ ...filters, from: e.target.value })} />
        </label>
        <label>
          Data do
          <input type="date" name="to" value={to} aria-invalid={!valid}
            onChange={e => setFilters({ ...filters, to: e.target.value })} />
        </label>
        {scope !== 'partner' && (
          <EventSelector filter={{ value: event, onChange: value => setFilters({ ...filters, event: value }) }} />
        )}
        <button type="button" disabled={!from && !to && !event} onClick={() => setFilters(initialFilters)}>
          Wyczyść filtry
        </button>
      </div>
      {!valid ? (
        <Feedback error="Data początkowa nie może być późniejsza niż końcowa." />
      ) : report.isError ? (
        <Feedback error={pressError(report.error)} />
      ) : !result ? (
        <p role="status">Ładowanie raportu…</p>
      ) : (
        <>
          <div className={styles.context}>
            <div>
              <span className={styles.brand}>Inicjatywa Katolicka · IK Media Hub</span>
              <strong>{result.event_title || period(filters)}</strong>
              <ReportIdentity item={result} />
              <span>
                <CalendarDays size={14} aria-hidden /> {result.event_title && period(filters) + ' · '}Czas w Warszawie{from && to && ', obie daty włącznie'}
              </span>
            </div>
            <ReportActions key={path} path={path} />
          </div>
          <Results key={path} data={result} />
        </>
      )}
    </section>
  );
}

export function PressReports(props: Props) {
  return <ReportPanel key={props.userId + '-' + props.scope} {...props} />;
}
