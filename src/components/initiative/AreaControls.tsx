'use client';

import { CalendarDays, Compass, Gift, List, Map as MapIcon, Sparkles, Sun } from 'lucide-react';
import { radii, type Radius } from '@/lib/api/homeDiscovery';

import type { AreaFilters } from '@/lib/areaFilters';

const periods = [
  ['all', 'Dowolny termin', Compass],
  ['today', 'Dzisiaj', Sun],
  ['weekend', 'W ten weekend', CalendarDays],
] as const;

export function RadiusPicker({ value, change }: { value: Radius; change: (km: Radius) => void }) {
  return (
    <select aria-label="Promień" value={value} onChange={e => change(Number(e.target.value) as Radius)}
      className="min-h-11 rounded-xl border border-primary-200 bg-white px-3 text-sm font-medium text-slate-800 focus:ring-2 focus:ring-primary-500">
      {radii.map(km => <option key={km} value={km}>{km} km</option>)}
    </select>
  );
}

export function EventScopes({ scope, change }: { scope: AreaFilters; change: (key: AreaFilters) => void }) {
  const style = 'inline-flex min-h-10 items-center justify-center gap-1.5 rounded-full border px-2.5 text-xs ' +
    'font-semibold transition-colors sm:px-3 sm:text-sm border-slate-200 bg-white text-slate-700 hover:border-primary-400 ' +
    'aria-pressed:border-primary-700 aria-pressed:bg-primary-700 aria-pressed:text-white';
  return (
    <div className="my-3 flex flex-wrap items-center gap-2">
      <div role="group" aria-label="Termin" className="flex flex-wrap gap-1.5">
        {periods.map(([key, label, Icon]) => (
          <button key={key} type="button" className={style} aria-pressed={scope.period === key}
            onClick={() => change({ ...scope, period: key })}>
            <Icon size={15} className="hidden sm:block" aria-hidden /> {label}
          </button>
        ))}
      </div>
      <button type="button" className={style} aria-pressed={scope.free}
        onClick={() => change({ ...scope, free: !scope.free })}>
        <Gift size={15} aria-hidden /> Bezpłatne
      </button>
      <label className="inline-flex min-h-10 items-center gap-1.5 text-xs text-slate-600 sm:ml-auto sm:text-sm">
        <Sparkles size={15} aria-hidden /> Sortuj
        <select className="min-h-10 rounded-xl border border-slate-200 bg-white px-2 font-semibold text-slate-800"
          value={scope.newest ? 'new' : 'soon'} onChange={e => change({ ...scope, newest: e.target.value === 'new' })}>
          <option value="soon">Najbliższe</option>
          <option value="new">Nowo dodane</option>
        </select>
      </label>
    </div>
  );
}

export function ViewSwitch({ map, change }: { map: boolean; change: (value: boolean) => void }) {
  return (
    <div role="group" aria-label="Widok wydarzeń" className="inline-flex rounded-xl border border-slate-200 bg-white p-1 text-sm font-semibold">
      {([[false, 'Lista', List], [true, 'Mapa', MapIcon]] as const).map(([active, title, Icon]) => (
        <button key={title} type="button" aria-pressed={map === active} onClick={() => change(active)}
          className={'flex min-h-10 items-center gap-1.5 rounded-lg px-2 sm:px-3 ' +
            (map === active ? 'bg-primary-700 text-white shadow-sm' : 'text-slate-600 hover:bg-primary-50')}>
          <Icon size={16} aria-hidden /> {title}
        </button>
      ))}
    </div>
  );
}
