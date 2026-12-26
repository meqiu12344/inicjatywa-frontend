'use client';

import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, CalendarDays, ChevronLeft, ChevronRight, Clock3, FileText, LockKeyhole, Search } from 'lucide-react';
import { apiClient } from '@/lib/api/client';
import { pressError, pressWorkflow } from '@/lib/api/press';
import { Feedback } from './PressFeedback';
import { Library } from './MaterialLibrary';
import styles from './PressCalendar.module.css';

const kinds = {
  event: { name: 'Wydarzenia', label: 'Wydarzenie', Icon: CalendarDays },
  publication: { name: 'Publikacje', label: 'Udostępnienie', Icon: FileText },
  embargo: { name: 'Koniec embarga', label: 'Koniec embarga', Icon: LockKeyhole },
};
type Kind = keyof typeof kinds;
type Material = {
  id: number; title: string; workflow: string; published: boolean; urgent: boolean;
  internal?: boolean; scheduled?: boolean; expired?: boolean;
};
type Entry = {
  kind: Kind; day: string; at: string | null; title: string;
  event_id: number | null; city: string; embargo_mode: 'notice' | 'block' | null;
  materials: Material[];
};
type Month = { month: string; today: string; entries: Entry[] };
const zone = 'Europe/Warsaw';
const dateISO = new Intl.DateTimeFormat('sv-SE', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' });
const clock = new Intl.DateTimeFormat('pl-PL', { timeZone: zone, hour: '2-digit', minute: '2-digit', second: '2-digit' });
const dayLabel = new Intl.DateTimeFormat('pl-PL', { timeZone: 'UTC', weekday: 'long', month: 'long', day: 'numeric' });
const shortName = new Intl.DateTimeFormat('pl-PL', { timeZone: 'UTC', month: 'long', year: 'numeric' });
const toDate = (iso: string) => new Date(iso + 'T00:00:00Z');
const monthOK = (value: string) => /^(?:19\d{2}|20\d{2}|2100)-(?:0[1-9]|1[0-2])$/.test(value);
const normalized = (text: string) => text.toLocaleLowerCase('pl-PL').replace(/ł/g, 'l').normalize('NFD').replace(/\p{M}/gu, '');

function shift(month: string, delta: number) {
  const date = toDate(month + '-01');
  date.setUTCMonth(date.getUTCMonth() + delta);
  return date.toISOString().slice(0, 7);
}

function daysIn(month: string) {
  const first = toDate(month + '-01');
  const count = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const offset = (first.getUTCDay() + 6) % 7;
  return Array.from({ length: count }, (_, index) => ({
    iso: month + '-' + String(index + 1).padStart(2, '0'),
    column: (offset + index) % 7 + 1,
    number: index + 1,
  }));
}

function includesWords(item: Entry, words: string[]) {
  if (!words.length) return true;
  const text = normalized([item.title, item.city, item.event_id, ...item.materials.map(m => m.title)].join(' '));
  return words.every(word => text.includes(word));
}

type Props = { userId: number; admin?: boolean; partner?: boolean };

export function PressCalendar({ userId, admin = false, partner = false }: Props) {
  const params = useSearchParams();
  const [phrase, setPhrase] = useState('');
  const [limit, setLimit] = useState(40);
  const lastLink = useRef<string | null>(null);
  const container = useRef<HTMLElement>(null);
  const isDetail = params.has('material');
  const requested = params.get('month') ?? '';
  const month = monthOK(requested) ? requested : dateISO.format(new Date()).slice(0, 7);
  const days = daysIn(month);
  const day = days.find(d => d.iso === params.get('day'))?.iso;
  const kind = (Object.keys(kinds) as Kind[]).find(k => k === params.get('kind'));
  const query = useQuery({
    queryKey: ['press', userId, 'calendar', month],
    queryFn: async ({ signal }) => (await apiClient.get<Month>('/press/calendar/', { params: { month }, signal })).data,
    enabled: !isDetail, retry: false, gcTime: 0, staleTime: 0, refetchInterval: 60_000,
  });
  const today = query.data?.today ?? dateISO.format(new Date());
  const words = normalized(phrase.trim()).split(/\s+/).filter(Boolean);
  const matches = (query.isError ? [] : query.data?.entries ?? []).filter(entry => includesWords(entry, words));
  const filtered = matches.filter(entry => !kind || entry.kind === kind);
  const agenda = day ? filtered.filter(entry => entry.day === day) : filtered;
  const dots = new Map<string, Set<Kind>>();
  for (const item of filtered) {
    if (!dots.has(item.day)) dots.set(item.day, new Set());
    dots.get(item.day)?.add(item.kind);
  }

  function show(nextMonth: string, selectedDay?: string, selectedKind: Kind | 'all' = kind ?? 'all') {
    const url = new URL(window.location.href);
    url.searchParams.set('month', nextMonth);
    if (selectedDay) url.searchParams.set('day', selectedDay);
    else url.searchParams.delete('day');
    if (selectedKind !== 'all') url.searchParams.set('kind', selectedKind);
    else url.searchParams.delete('kind');
    window.history.replaceState(null, '', url);
    setLimit(40);
  }

  const filterBy = (value?: Kind) => show(month, undefined, value ?? 'all');

  useEffect(() => {
    if (isDetail || !lastLink.current || !query.isSuccess) return;
    const link = container.current?.querySelector<HTMLAnchorElement>('[data-return="' + lastLink.current + '"]');
    lastLink.current = null;
    if (link) {
      link.focus({ preventScroll: true });
      link.scrollIntoView({ block: 'center', behavior: 'instant' });
    }
  }, [isDetail, query.isSuccess]);

  if (isDetail) return <Library userId={userId} admin={admin} partner={partner} />;

  function open(event: MouseEvent<HTMLAnchorElement>) {
    if (event.ctrlKey || event.shiftKey || event.metaKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    lastLink.current = event.currentTarget.dataset.return ?? null;
    window.history.pushState({ pressFromList: true }, '', event.currentTarget.href);
  }

  const listParams = new URLSearchParams(params.toString());
  listParams.set('month', month);
  const base = (admin ? '/admin/prasa?' : '/dla-mediow?') + listParams.toString();
  const busy = query.isPending || query.isError;
  return (
    <section ref={container} data-press-calendar="" className={styles.calendar}>
      <div className={styles.heading}>
        <h2>Kalendarz redakcyjny</h2>
        <span><Clock3 size={15} aria-hidden /> Czas w Warszawie</span>
      </div>
      <div className={styles.controls}>
        <div className={styles.month}>
          <button type="button" aria-label="Poprzedni miesiąc" disabled={month === '1900-01'}
            onClick={() => show(shift(month, -1))}><ChevronLeft size={18} /></button>
          <label>
            <span>{shortName.format(toDate(month + '-01'))}</span>
            <CalendarDays size={16} aria-hidden />
            <input type="month" aria-label="Miesiąc kalendarza" min="1900-01" max="2100-12" value={month}
              onChange={event => { if (monthOK(event.target.value)) show(event.target.value); }} />
          </label>
          <button type="button" aria-label="Następny miesiąc" disabled={month === '2100-12'}
            onClick={() => show(shift(month, 1))}><ChevronRight size={18} /></button>
        </div>
        <button type="button" className={styles.today} onClick={() => show(today.slice(0, 7), today)}>Dzisiaj</button>
        <label className={styles.search}>
          <Search size={17} aria-hidden />
          <input type="search" aria-label="Szukaj w kalendarzu" placeholder="Wydarzenie, materiał lub miasto"
            maxLength={150} value={phrase} onChange={event => { setPhrase(event.target.value); setLimit(40); }} />
        </label>
      </div>
      <div className={styles.filters} role="group" aria-label="Rodzaj terminu">
        <button type="button" aria-pressed={!kind} onClick={() => filterBy()}>
          Wszystkie <span>{busy ? '–' : matches.length}</span>
        </button>
        {(Object.keys(kinds) as Kind[]).map(key => (
          <button key={key} type="button" aria-pressed={kind === key} onClick={() => filterBy(key)}>
            <i data-type={key} aria-hidden />{kinds[key].name}
            <span>{busy ? '–' : matches.filter(item => item.kind === key).length}</span>
          </button>
        ))}
      </div>
      <div className={styles.layout}>
        <div className={styles.side}>
          <div className={styles.grid} role="group" aria-label="Wybór dnia">
            {['Pn', 'Wt', 'Śr', 'Cz', 'Pt', 'So', 'Nd'].map(name => <span key={name}>{name}</span>)}
            {days.map(date => {
              const types = dots.get(date.iso);
              return (
                <button key={date.iso} type="button" style={{ gridColumn: date.column }}
                  aria-label={[dayLabel.format(toDate(date.iso)), ...Array.from(types ?? [], k => kinds[k].name)].join(', ')}
                  aria-pressed={date.iso === day} aria-current={date.iso === today ? 'date' : undefined}
                  onClick={() => show(month, date.iso === day ? undefined : date.iso)}>
                  {date.number}
                  <span aria-hidden>{!busy && Array.from(types ?? [], k => <i key={k} data-type={k} />)}</span>
                </button>
              );
            })}
          </div>
          <button type="button" className={styles.allDays} disabled={!day} onClick={() => show(month)}>Cały miesiąc</button>
          <p>Publikacja oznacza termin udostępnienia materiału w strefie prasowej.
            {!partner && ' Terminy robocze wymagają publikacji przez redakcję.'}</p>
        </div>
        <div className={styles.agenda}>
          <div className={styles.summary}>
            <strong aria-live="polite">{day ? dayLabel.format(toDate(day)) : 'Terminy w miesiącu'}{!busy && ' · ' + agenda.length}</strong>
            <button type="button" onClick={() => void query.refetch()} disabled={query.isFetching}>Odśwież</button>
          </div>
          {query.isPending && <p role="status">Wczytywanie terminów…</p>}
          {query.isError && <Feedback error={pressError(query.error)} />}
          {!busy && !agenda.length && (
            <div className={styles.empty}>
              <CalendarDays size={29} aria-hidden />
              <p>{words.length || kind ? 'Brak terminów pasujących do filtrów.' :
                day ? 'Brak terminów w wybranym dniu.' : 'Brak terminów w tym miesiącu.'}</p>
              {(day || kind || words.length > 0) && (
                <button type="button" onClick={() => { setPhrase(''); filterBy(); }}>Wyczyść filtry</button>
              )}
            </div>
          )}
          {!busy && agenda.slice(0, limit).map((entry, index) => {
            const { label, Icon } = kinds[entry.kind];
            const event = entry.kind === 'event';
            return (
              <div key={[entry.kind, entry.day, entry.at, entry.event_id, entry.materials[0].id].join('-')}>
                {!day && agenda[index - 1]?.day !== entry.day && (
                  <h3>{entry.day === today && <span>Dzisiaj</span>}{dayLabel.format(toDate(entry.day))}</h3>
                )}
                <article className={styles.row} data-kind={entry.kind} data-type={entry.kind}>
                  <time data-unknown={!entry.at || undefined} dateTime={entry.at ?? entry.day}>
                    {entry.at ? clock.format(new Date(entry.at)).replace(/^(\d\d:\d\d):00$/, '$1') : 'Godzina nieznana'}
                  </time>
                  <div>
                    <div className={styles.meta}>
                      <Icon size={15} aria-hidden />{label}
                      {entry.kind === 'embargo' && <span>{entry.embargo_mode === 'block' ? 'Blokada pobierania' : 'Informacja o embargu'}</span>}
                    </div>
                    {event && <strong>{entry.title}</strong>}
                    {event && <small>{entry.city && entry.city + ' · '}Wydarzenie #{entry.event_id}</small>}
                    {entry.materials.map(m => (
                      <div key={m.id} className={styles.material}>
                        <a href={base + '&material=' + m.id} data-return={index + '-' + m.id} onClick={open}>
                          {m.title}<ArrowUpRight size={15} aria-hidden />
                        </a>
                        {m.urgent && <span data-alert>Pilne</span>}
                        {m.internal && <span>Tylko IK</span>}
                        {m.scheduled && <span>Zaplanowano</span>}
                        {m.expired && <span data-alert>Licencja wygasła</span>}
                        {!m.published && <span>Termin roboczy · {pressWorkflow[m.workflow] || 'Szkic'}</span>}
                      </div>
                    ))}
                  </div>
                </article>
              </div>
            );
          })}
          {!busy && agenda.length > limit && (
            <button type="button" onClick={() => setLimit(value => value + 40)}>Pokaż więcej terminów</button>
          )}
        </div>
      </div>
    </section>
  );
}
