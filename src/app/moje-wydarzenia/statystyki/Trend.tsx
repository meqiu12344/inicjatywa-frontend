import { useId, useState } from 'react';
import { ArrowDown, ArrowDownRight, ArrowUp, ArrowUpRight, Eye, Heart, Ticket, UserRoundCheck } from 'lucide-react';
import { Area, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { count, dates, dayLabel, metrics, type Metric, type Report } from './report';

export function Change({ value, previous, dark = false }: { value: number; previous: number; dark?: boolean }) {
  const change = value - previous;
  const Icon = change > 0 ? ArrowUpRight : ArrowDownRight;
  const style = dark
    ? (!change ? 'text-sky-100' : change > 0 ? 'text-teal-200' : 'text-rose-200')
    : (!change ? 'text-slate-500' : change > 0 ? 'text-emerald-700' : 'text-rose-700');
  const percent = previous && Math.abs(change * 100 / previous);
  const label = !change ? 'Bez zmian' : !previous ? '+' + count(value) :
    (percent < 0.1 ? '<0,1' : percent.toLocaleString('pl-PL', { maximumFractionDigits: 1 })) + '%';
  return (
    <span className={'inline-flex items-center gap-0.5 text-xs font-semibold [overflow-wrap:anywhere] ' + style}
      title={'Poprzedni okres · ' + count(previous)}>
      {change !== 0 && <><Icon size={15} aria-hidden /><span className="sr-only">{change > 0 ? 'Wzrost ' : 'Spadek '}</span></>}
      {label}
    </span>
  );
}

const highlights = [
  ['views', Eye, 'Wyświetlenia', 'text-sky-300'],
  ['ticket_clicks', Ticket, 'Kliknięcia w bilety', 'text-amber-300'],
  ['registrations', UserRoundCheck, 'Rejestracje', 'text-teal-300'],
  ['saves', Heart, 'Nowe obserwacje', 'text-rose-300'],
] as const;

function Sparkline({ days, metric }: { days: Report['daily']; metric: Metric }) {
  const values = days.map(day => day[metric]);
  const max = Math.max(...values);
  if (!max || values.length < 2) return null;
  const points = values.map((value, i) => (i * 90 / (values.length - 1)) + ',' + (30 - value * 26 / max)).join(' ');
  return (
    <svg aria-hidden viewBox="0 0 96 34" className="ml-auto hidden w-[34%] max-w-24 shrink xl:block">
      <polygon points={'0,32 ' + points + ' 90,32'} fill="currentColor" opacity=".1" />
      <polyline points={points} fill="none" stroke="currentColor" strokeLinejoin="round" strokeWidth="1.8" />
      <circle cx="90" cy={30 - values[values.length - 1] * 26 / max} r="3" fill="currentColor" />
    </svg>
  );
}

function jumpTo(id: string) {
  const target = document.getElementById(id);
  target?.focus({ preventScroll: true });
  target?.scrollIntoView({ block: 'start' });
}

export function Highlights({ data, metric, select }: ChartProps) {
  return (
    <section aria-label="Podsumowanie wyników" id="podsumowanie" tabIndex={-1}
      className="scroll-mt-28 overflow-hidden rounded-2xl bg-gradient-to-br from-[#082444] via-[#08385b] to-[#055568] text-white shadow-sm">
      <div className="flex items-center justify-between gap-2 px-3 py-2 sm:px-6 sm:py-3">
        <div className="text-[11px] leading-5 text-sky-100 sm:text-xs">
          <p className="text-xs font-semibold text-white sm:text-sm">
            {dates(data.daily)} · do {data.as_of.slice(11, 16)} <span className="hidden sm:inline">czasu polskiego</span>
          </p>
          <p><span className="hidden sm:inline">Porównanie z okresem · </span><span className="sm:hidden">Wcześniej · </span>{dates(data.previous_daily)}
            {data.previous_as_of && <> · do {data.previous_as_of.slice(11, 16)}</>}
          </p>
        </div>
        <button type="button" onClick={() => jumpTo('wyniki-wydarzen')} aria-label="Przejdź do wyników wydarzeń"
          className="inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-2 text-xs font-semibold hover:bg-white/20 sm:px-4 sm:text-sm">
          <span>Wyniki<span className="hidden sm:inline"> wydarzeń</span></span><ArrowDown size={16} aria-hidden />
        </button>
      </div>
      <div role="group" aria-label="Wybierz wskaźnik na wykresie" className="grid grid-cols-2 sm:grid-cols-4">
        {highlights.map(([key, Icon, title, color]) => (
          <button key={key} type="button" aria-pressed={metric === key} aria-controls="aktywnosc"
            title={metrics[key] + ' · Pokaż wykres'}
            onClick={() => { select(key); jumpTo('aktywnosc'); }}
            className="group relative flex min-w-0 flex-col border-t border-white/15 p-3 text-left transition-colors even:border-l hover:bg-white/10 focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-white aria-pressed:bg-white/[0.08] sm:border-l sm:p-4 sm:first:border-l-0 lg:px-6 lg:py-5">
            <span className="flex items-center gap-1.5 text-[11px] font-medium text-sky-50 min-[375px]:text-xs lg:gap-2 lg:text-sm">
              <Icon size={18} aria-hidden className={'size-4 shrink-0 lg:size-5 ' + color} />
              <span className="xl:hidden">{title}</span><span className="hidden xl:inline">{metrics[key]}</span>
            </span>
            <span className={'mt-1 flex w-full items-center gap-2 sm:mt-2 ' + color}>
              <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="text-2xl font-bold leading-tight tracking-tight text-white tabular-nums [overflow-wrap:anywhere] lg:text-[2rem]">{count(data.current[key])}</span>
                <Change value={data.current[key]} previous={data.previous[key]} dark />
              </span>
              <Sparkline days={data.daily} metric={key} />
            </span>
            <span className={'absolute inset-x-3 bottom-0 hidden h-[3px] rounded-t bg-current group-aria-pressed:block sm:inset-x-5 ' + color} />
            <span className="sr-only">Pokaż wykres</span>
          </button>
        ))}
      </div>
    </section>
  );
}

type ChartProps = { data: Report; metric: Metric; select: (metric: Metric) => void };

export function Trend({ data, metric, select }: ChartProps) {
  const gradient = useId().replace(/:/g, '');
  const [compare, setCompare] = useState(true);
  const pointLabel = (date: string, cutoff?: string) =>
    dayLabel(date) + (cutoff?.startsWith(date) ? ' do ' + cutoff.slice(11, 16) : '');
  const points = data.daily.map((day, i) => ({
    date: dayLabel(day.date), label: pointLabel(day.date, data.as_of), value: day[metric],
    pastDate: pointLabel(data.previous_daily[i].date, data.previous_as_of), past: data.previous_daily[i][metric],
  }));
  const present = data.current[metric];
  const past = data.previous[metric];
  return (
    <section id="aktywnosc" aria-label="Wykres aktywności" tabIndex={-1} className="min-w-0 scroll-mt-28 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold tracking-tight text-slate-950 sm:text-xl">Aktywność dzień po dniu</h2>
        <select data-guide="chart" aria-label="Wskaźnik na wykresie" value={metric} onChange={event => select(event.target.value as Metric)}
          className="min-h-10 max-w-full rounded-xl border border-slate-200 bg-white px-2 text-sm text-slate-800">
          {Object.entries(metrics).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-600 sm:text-sm">
        <span className="flex items-center gap-2"><span className="h-0.5 w-5 bg-primary-600" />{dates(data.daily)} <strong className="text-slate-900">{count(present)}</strong></span>
        <label className="flex cursor-pointer items-center gap-2">
          <input type="checkbox" className="size-4 accent-primary-700" checked={compare} onChange={e => setCompare(e.target.checked)} aria-label="Porównaj z poprzednim okresem" />
          <span className="w-5 border-t-2 border-dashed border-slate-400" /> {dates(data.previous_daily)} <strong className="text-slate-900">{count(past)}</strong>
        </label>
      </div>
      <div className="mt-4 h-56 min-w-0 sm:h-64">
        {!present && (!compare || !past) ? (
          <div className="flex h-full flex-col items-center justify-center rounded-xl bg-slate-50 p-4 text-center text-sm text-slate-600">
            <strong className="mb-1 text-slate-800">Brak aktywności w tym okresie</strong>
            Wybierz inny wskaźnik lub dłuższy okres.
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <ComposedChart data={points} margin={{ left: 0, top: 10, bottom: 0, right: 10 }}>
              <defs>
                <linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%" stopColor="#008acc" stopOpacity={0.25} />
                  <stop offset="100%" stopColor="#008acc" stopOpacity={0.015} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke="#e2e8f0" strokeDasharray="3 4" />
              <XAxis dataKey="date" tickLine={false} axisLine={false} minTickGap={20} tickMargin={10} tick={{ fontSize: 11, fill: '#475569' }} />
              <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={42} tick={{ fontSize: 11, fill: '#475569' }}
                tickFormatter={value => Number(value).toLocaleString('pl-PL', { notation: 'compact' })} />
              <Tooltip content={({ active, payload }) => {
                const point = payload?.[0]?.payload as typeof points[number] | undefined;
                if (!active || !point) return null;
                return <div className="space-y-1 rounded-xl border border-slate-200 bg-white p-3 text-sm shadow-lg">
                  <p className="font-semibold text-primary-700">{point.label} · {count(point.value)}</p>
                  {compare && <p className="text-slate-600">{point.pastDate} · {count(point.past)}</p>}
                </div>;
              }} />
              {compare && <Line dataKey="past" name="Poprzedni okres" stroke="#64748b" strokeDasharray="5 5" strokeWidth={2} dot={false} isAnimationActive={false} />}
              <Area dataKey="value" name={metrics[metric]} stroke="#006ca6" strokeWidth={2.5} fill={'url(#' + gradient + ')'} isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </div>
      <button type="button" className="float-right mt-3 inline-flex min-h-9 items-center gap-1 text-xs font-semibold text-sky-800 hover:underline"
        onClick={() => jumpTo('podsumowanie')}>
        <ArrowUp size={14} aria-hidden />Do góry
      </button>
      <details className="mt-3 text-xs text-slate-600">
        <summary className="cursor-pointer py-2 font-semibold text-primary-700">Dane dzienne w tabeli</summary>
        <div className="max-h-60 overflow-auto">
          <table className="w-full text-left tabular-nums">
            <caption className="sr-only">{metrics[metric]}</caption>
            <thead className="sticky top-0 bg-slate-50"><tr><th className="p-2">Dzień</th><th>Wynik</th>{compare && <><th>Wcześniej</th><th>Wynik</th></>}</tr></thead>
            <tbody>{points.map(p => <tr key={p.date} className="border-t border-slate-100"><td className="p-2">{p.label}</td><td>{count(p.value)}</td>{compare && <><td>{p.pastDate}</td><td>{count(p.past)}</td></>}</tr>)}</tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
