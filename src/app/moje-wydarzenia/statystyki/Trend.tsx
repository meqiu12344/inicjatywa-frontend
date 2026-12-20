import { useId, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, Eye, Heart, Ticket, UserRoundCheck } from 'lucide-react';
import { Area, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { count, dates, dayLabel, metrics, type Metric, type Report } from './report';

export function Change({ value, previous }: { value: number; previous: number }) {
  const change = value - previous;
  const Icon = change > 0 ? ArrowUpRight : ArrowDownRight;
  const style = change === 0 ? 'text-slate-500' : change > 0 ? 'text-emerald-700' : 'text-rose-700';
  const percent = previous && Math.abs(change * 100 / previous);
  const label = !change ? 'Bez zmian' : !previous ? '+' + count(value) :
    (percent < 0.1 ? '<0,1' : percent.toLocaleString('pl-PL', { maximumFractionDigits: 1 })) + '%';
  return (
    <span className={'inline-flex items-center gap-0.5 whitespace-nowrap text-xs font-semibold ' + style}
      title={'Poprzedni okres · ' + count(previous)}>
      {change !== 0 && <><Icon size={15} aria-hidden /><span className="sr-only">{change > 0 ? 'Wzrost ' : 'Spadek '}</span></>}
      {label}
    </span>
  );
}

const highlights = [
  ['views', Eye, 'bg-sky-50 text-sky-700'],
  ['ticket_clicks', Ticket, 'bg-amber-50 text-amber-800'],
  ['registrations', UserRoundCheck, 'bg-emerald-50 text-emerald-700'],
  ['saves', Heart, 'bg-rose-50 text-rose-700'],
] as const;

export function Highlights({ data, metric, select }: ChartProps) {
  return (
    <div role="group" aria-label="Wybierz wskaźnik na wykresie" className="grid grid-cols-2 gap-2 sm:gap-4 lg:grid-cols-4">
      {highlights.map(([key, Icon, style]) => (
        <button key={key} type="button" aria-pressed={metric === key} onClick={() => select(key)}
          className="flex min-w-0 flex-col items-start rounded-2xl border border-slate-200 bg-white p-3 text-left shadow-sm transition hover:border-primary-400 aria-pressed:border-primary-600 aria-pressed:ring-1 aria-pressed:ring-primary-600 sm:p-5">
          <span className="flex w-full flex-wrap items-center justify-between gap-1">
            <span className={'inline-flex size-9 items-center justify-center rounded-xl ' + style}><Icon size={19} aria-hidden /></span>
            <Change value={data.current[key]} previous={data.previous[key]} />
          </span>
          <span className="mt-3 text-2xl font-bold tracking-tight tabular-nums text-slate-950 sm:text-3xl">{count(data.current[key])}</span>
          <span className="mt-1 text-xs font-medium text-slate-600 sm:text-sm">{metrics[key]}</span>
        </button>
      ))}
    </div>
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
    <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold text-slate-900">Aktywność dzień po dniu</h2>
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
