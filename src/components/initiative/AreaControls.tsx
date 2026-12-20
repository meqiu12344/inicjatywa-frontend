'use client';

import { CalendarDays, Compass, Gift, List, Map as MapIcon, Sparkles, Sun } from 'lucide-react';
import { radii, type Radius, type Scope } from '@/lib/api/homeDiscovery';

const scopes = [
  ['all', 'Najbliższe', Compass],
  ['today', 'Dzisiaj', Sun],
  ['weekend', 'W ten weekend', CalendarDays],
  ['free', 'Bezpłatne', Gift],
  ['new', 'Nowo dodane', Sparkles],
] as const;

export function RadiusPicker({ value, change }: { value: Radius; change: (km: Radius) => void }) {
  return (
    <select aria-label="Promień" value={value} onChange={e => change(Number(e.target.value) as Radius)}
      className="min-h-11 rounded-xl border border-primary-200 bg-white px-3 text-sm font-medium text-slate-800 focus:ring-2 focus:ring-primary-500">
      {radii.map(km => <option key={km} value={km}>{km} km</option>)}
    </select>
  );
}

export function EventScopes({ scope, change }: { scope: Scope; change: (key: Scope) => void }) {
  return (
    <div className="my-3 flex flex-wrap gap-1.5 sm:gap-2" role="group" aria-label="Wybór wydarzeń w okolicy">
      {scopes.map(([key, label, Icon]) => (
        <button key={key} type="button" aria-pressed={scope === key} onClick={() => change(key)}
          className={'inline-flex min-h-10 items-center gap-1.5 rounded-full border px-2.5 text-xs font-semibold transition-colors sm:px-3 sm:text-sm ' +
            (scope === key ? 'border-primary-700 bg-primary-700 text-white' : 'border-slate-200 bg-white text-slate-700 hover:border-primary-400')}>
          <Icon size={15} className="hidden sm:block" aria-hidden /> {label}
        </button>
      ))}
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
