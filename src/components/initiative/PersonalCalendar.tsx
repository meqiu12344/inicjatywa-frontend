'use client';

import { useMemo, useState, type KeyboardEvent } from 'react';
import Link from 'next/link';
import { CalendarDays, ChevronLeft, ChevronRight, Clock3, MapPin } from 'lucide-react';
import { clsx } from 'clsx';
import type { CalendarItem } from '@/lib/api/initiative';
import { rememberReturnContext } from '@/lib/returnContext';

type CalendarProps = {
  month: string;
  onMonth: (month: string) => void;
  items: CalendarItem[];
};

const zone = 'Europe/Warsaw';
const dateISO = new Intl.DateTimeFormat('sv-SE', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' });
const clock = new Intl.DateTimeFormat('pl-PL', { timeZone: zone, hour: '2-digit', minute: '2-digit' });
const monthTitle = new Intl.DateTimeFormat('pl-PL', { timeZone: 'UTC', month: 'long', year: 'numeric' });
const dayTitle = new Intl.DateTimeFormat('pl-PL', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' });
const weekdayNames = ['Pn', 'Wt', 'Śr', 'Cz', 'Pt', 'So', 'Nd'];
const focus = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-600 focus-visible:outline-offset-1';
const arrow = clsx(focus, 'inline-grid place-items-center w-9 h-9 rounded-full text-slate-600 hover:bg-slate-100 disabled:opacity-30');
const utc = (day: string) => new Date(day + 'T00:00:00Z');

function shift(month: string, delta: number) {
  const date = utc(month + '-01');
  date.setUTCMonth(date.getUTCMonth() + delta);
  return date.toISOString().slice(0, 7);
}

// Unzoned server dates already use Warsaw local time. An explicit offset denotes an instant.
function stamp(value: string) {
  if (!/(Z|[+-]\d\d:\d\d)$/i.test(value)) {
    return { day: value.slice(0, 10), time: value.slice(11, 16) };
  }
  const instant = new Date(value);
  return { day: dateISO.format(instant), time: clock.format(instant) };
}

function monthDays(month: string, items: CalendarItem[]) {
  const first = utc(month + '-01');
  const count = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const events = items.map(item => {
    const start = stamp(item.start);
    const end = item.end ? stamp(item.end) : start;
    // End times are exclusive. Midnight belongs to the following day.
    const exclusive = end.time === '00:00' && end.day > start.day;
    return { item, start, end, exclusive };
  }).sort((a, b) => a.start.day.localeCompare(b.start.day) || a.start.time.localeCompare(b.start.time));
  return Array.from({ length: count }, (_, index) => {
    const day = month + '-' + String(index + 1).padStart(2, '0');
    return {
      day,
      label: dayTitle.format(utc(day)),
      column: (first.getUTCDay() + 6 + index) % 7 + 1,
      events: events.filter(({ start, end, exclusive }) => start.day <= day && (exclusive ? end.day > day : end.day >= day)),
    };
  });
}

export function PersonalCalendar({ month, onMonth, items }: CalendarProps) {
  const [picked, setPicked] = useState('');
  const today = dateISO.format(new Date());
  const days = useMemo(() => monthDays(month, items), [month, items]);
  const firstWithEvents = days.find(d => d.events.length > 0);
  const selected = days.find(d => d.day === picked)
    ?? days.find(d => d.day >= today && d.events.length > 0)
    ?? firstWithEvents ?? days.find(d => d.day === today) ?? days[0];

  function navigate(nextMonth: string, day = '') {
    setPicked(day);
    if (month !== nextMonth) onMonth(nextMonth);
  }

  function moveFocus(e: KeyboardEvent<HTMLButtonElement>, index: number) {
    const column = days[index].column;
    const offsets: Record<string, number> = {
      ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, Home: 1 - column, End: 7 - column,
    };
    if (!Object.hasOwn(offsets, e.key)) return;
    e.preventDefault();
    const next = days[Math.min(days.length - 1, Math.max(0, index + offsets[e.key]))].day;
    setPicked(next);
    e.currentTarget.parentElement?.querySelector<HTMLButtonElement>('[data-calendar-day="' + next + '"]')?.focus();
  }

  return (
    <section data-personal-calendar="" aria-label="Mój kalendarz" className="min-w-0 text-slate-900">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h2 className="flex items-center gap-2 text-lg font-bold tracking-tight">
          <CalendarDays className="w-5 h-5 text-primary-700" aria-hidden="true" />
          Mój kalendarz
        </h2>
        <button type="button" className={clsx(focus, 'rounded-lg bg-primary-50 px-3 py-2 text-sm font-semibold text-primary-800 hover:bg-primary-100')}
          onClick={() => navigate(today.slice(0, 7), today)}>
          Dziś
        </button>
      </div>
      <div className="mt-4 mb-2 flex items-center justify-between">
        <button type="button" aria-label="Poprzedni miesiąc" className={arrow} disabled={month <= '1900-01'}
          onClick={() => navigate(shift(month, -1))}>
          <ChevronLeft className="w-5 h-5" aria-hidden="true" />
        </button>
        <p aria-live="polite" className="text-sm font-semibold first-letter:uppercase">{monthTitle.format(utc(month + '-01'))}</p>
        <button type="button" aria-label="Następny miesiąc" className={arrow} disabled={month >= '2100-12'}
          onClick={() => navigate(shift(month, 1))}>
          <ChevronRight className="w-5 h-5" aria-hidden="true" />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-y-1 gap-x-0.5 text-center" role="group" aria-label="Dni miesiąca">
        {weekdayNames.map(name => <span key={name} className="py-1 text-xs font-medium text-slate-500" aria-hidden="true">{name}</span>)}
        {days.map(({ day, label, column, events }, index) => {
          const active = day === selected.day;
          return (
            <button type="button" key={day} data-calendar-day={day} style={{ gridColumnStart: column }}
              aria-pressed={active} aria-current={day === today ? 'date' : undefined}
              aria-label={label + (events.length ? ', liczba wydarzeń ' + events.length : '')}
              tabIndex={active ? 0 : -1} onClick={() => setPicked(day)} onKeyDown={e => moveFocus(e, index)}
              className={clsx(focus, 'relative min-w-0 h-9 rounded-lg text-sm tabular-nums transition-colors',
                active ? 'bg-primary-700 text-white font-semibold' : [
                  events.length ? 'bg-primary-50 font-semibold text-primary-900 hover:bg-primary-100' : 'text-slate-700 hover:bg-slate-100',
                  day === today && 'ring-1 ring-inset ring-primary-500',
                ])}>
              {index + 1}
              {events.length > 0 && <span aria-hidden="true" className={clsx(
                'absolute bottom-1 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full', active ? 'bg-white' : 'bg-primary-700',
              )} />}
            </button>
          );
        })}
      </div>
      <div className="mt-4 border-t border-slate-100 pt-4" aria-live="polite">
        <h3 className="text-sm font-semibold first-letter:uppercase">{selected.label}</h3>
        {!selected.events.length ? (
          <p className="mt-2 text-sm text-slate-500">{firstWithEvents ? 'Brak wydarzeń w tym dniu.' : 'Brak wydarzeń w tym miesiącu.'}</p>
        ) : (
          <ul className="mt-2 divide-y divide-slate-100">
            {selected.events.map(({ item, start }) => (
              <li key={item.id + '-' + item.start}>
                <Link href={'/wydarzenia/' + (item.slug ? item.slug + '-' : '') + item.id}
                  onClick={() => rememberReturnContext(item.id)} prefetch={false}
                  className={clsx(focus, 'group flex items-center justify-between gap-2 py-3 rounded-sm')}>
                  <div className="min-w-0">
                    <p className="break-words text-sm font-semibold text-primary-800 group-hover:underline">{item.title}</p>
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-600">
                      <Clock3 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      {start.day < selected.day ? 'Kolejny dzień' : item.start_time_unknown || !start.time ? 'Godzina nieznana' : start.time}
                    </p>
                    {item.place && <p className="mt-1 flex items-start gap-1.5 text-xs text-slate-600">
                      <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span className="break-words min-w-0">{item.place}</span>
                    </p>}
                  </div>
                  <ChevronRight className="w-4 h-4 shrink-0 text-slate-400 group-hover:text-primary-700" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
