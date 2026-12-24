'use client';

import { AccountHeader, account } from '@/components/account/AccountHeader';
import { TrackedEventLink } from '@/components/events/TrackedEventLink';

import { Fragment, useEffect, useRef, useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { format, startOfMonth, endOfMonth, eachDayOfInterval, isSameDay, addMonths, subMonths, parseISO } from 'date-fns';
import { pl } from 'date-fns/locale';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, MapPin, Clock, Calendar as CalendarIcon, Plus, Infinity as InfinityIcon } from 'lucide-react';
import Link from 'next/link';
import { eventsApi } from '@/lib/api/events';
import { getPlaceLabel } from '@/lib/eventUtils';
import { useRestoreListingScroll } from '@/lib/returnContext';
import { EventListItem } from '@/types';
import type { PaginatedResponse } from '@/lib/api/client';
import { EVENT_FORMS, pluralPl } from '@/lib/utils/polish';

interface CalendarPageProps {
  initialEvents?: PaginatedResponse<EventListItem>;
  // RRRR-MM-DD — miesiąc i dzień z adresu, żeby powrót z wydarzenia pokazał ten sam widok.
  initialMonth?: string;
  initialDay?: string;
}

function getEventHref(event: EventListItem): string {
  return `/wydarzenia/${event.slug}-${event.id}`;
}

function eventCountLabel(count: number) {
  return `${count} ${pluralPl(count, EVENT_FORMS)}`;
}

type CalendarCardProps = { event: EventListItem } & (
  | { view: 'day'; timing: string }
  | { view: 'month'; date: Date; timing: string }
  | { view: 'permanent' }
);

function CalendarCard(props: CalendarCardProps) {
  const { event, view } = props;
  const place = getPlaceLabel(event);
  const eventType = event.event_types?.[0]?.name;

  return (
    <TrackedEventLink
      event={event}
      href={getEventHref(event)}
      className={`group flex items-start gap-3 p-4 transition-colors hover:bg-sky-50 ${
        view === 'day' ? 'rounded-xl border border-[color:var(--line)]' : account.panel
      }`}
    >
      {view !== 'day' && (
        <div className="flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-xl bg-[#e5f4ff] text-[color:var(--link)]">
          {view === 'permanent' ? (
            <InfinityIcon aria-hidden="true" className="h-6 w-6" />
          ) : (
            <>
              <span className="text-xs font-semibold uppercase">{format(props.date, 'MMM', { locale: pl })}</span>
              <span className="text-xl font-bold leading-tight">{format(props.date, 'd')}</span>
            </>
          )}
        </div>
      )}
      <div className="min-w-0 flex-1">
        <h3 className="line-clamp-2 font-semibold leading-snug group-hover:text-[color:var(--link)]">{event.title}</h3>
        <div className="space-y-1 text-sm text-[color:var(--muted)]">
          {view === 'permanent' ? (
            <p className="mt-2">Wydarzenie trwa cały czas</p>
          ) : props.timing && (
            <p className="mt-2 flex items-center gap-1.5">
              <Clock aria-hidden="true" className="h-4 w-4 text-[color:var(--link)]" />
              {props.timing}
            </p>
          )}
          {place && (
            <p className="mt-2 flex items-center gap-1.5">
              <MapPin aria-hidden="true" className="h-4 w-4 text-[color:var(--link)]" />
              <span className="line-clamp-1">{place}</span>
            </p>
          )}
        </div>
        {eventType && (
          <span className="mt-2 inline-block rounded-lg bg-[#edf5fb] px-2 py-1 text-xs font-medium text-[#17557b]">
            {eventType}
          </span>
        )}
      </div>
      {view === 'day' && <ChevronRight className="h-5 w-5 self-center text-[color:var(--link)]" aria-hidden="true" />}
    </TrackedEventLink>
  );
}

function CalendarLoading({ count }: { count: number }) {
  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} aria-hidden="true" className="rounded-xl border border-[color:var(--line)] bg-white p-4 motion-safe:animate-pulse">
          <div className="mb-3 h-4 w-3/4 rounded bg-slate-200" />
          <div className="mb-2 h-3 w-1/2 rounded bg-slate-100" />
          <div className="h-3 w-2/3 rounded bg-slate-100" />
        </div>
      ))}
    </>
  );
}

function EmptyCalendar({ day = false }: { day?: boolean }) {
  return (
    <div className={day ? account.empty : `${account.panel} ${account.empty}`}>
      <div><CalendarIcon aria-hidden="true" className="h-8 w-8" /></div>
      <h3>{day ? 'Brak wydarzeń w tym dniu' : 'Brak wydarzeń w tym miesiącu'}</h3>
      <p className="mb-4 text-sm">{day ? 'Wybierz inny dzień lub dodaj wydarzenie.' : 'Zmień miesiąc lub dodaj wydarzenie.'}</p>
      <Link href="/wydarzenia/dodaj" className={account.secondary}>
        <Plus aria-hidden="true" className="h-4 w-4" /> Dodaj wydarzenie
      </Link>
    </div>
  );
}

const eventGrid = 'grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3';
const monthButton = 'grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[#edf5fb] text-[#17557b] transition-colors hover:bg-[#dceefa]';

export default function CalendarPage({ initialEvents, initialMonth, initialDay }: CalendarPageProps) {
  const [currentMonth, setCurrentMonth] = useState(() => (initialMonth ? parseISO(initialMonth) : new Date()));
  const [selectedDate, setSelectedDate] = useState<Date>(() => {
    const day = initialDay ? parseISO(initialDay) : new Date();
    return isSameDay(startOfMonth(day), startOfMonth(currentMonth)) ? day : startOfMonth(currentMonth);
  });

  const selectedButton = useRef<HTMLButtonElement>(null);
  const dayPanel = useRef<HTMLElement>(null);

  function showDay() {
    dayPanel.current?.focus({ preventScroll: true });
    dayPanel.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
  }

  function returnToDate() {
    selectedButton.current?.focus({ preventScroll: true });
    selectedButton.current?.scrollIntoView({ block: 'center', behavior: 'instant' });
  }

  // Miesiąc i dzień w adresie (bez przeładowania strony) — „Powrót” z wydarzenia wraca do tego widoku.
  useEffect(() => {
    const params = new URLSearchParams({ month: format(currentMonth, 'yyyy-MM'), day: format(selectedDate, 'yyyy-MM-dd') });
    window.history.replaceState(window.history.state, '', `${window.location.pathname}?${params}`);
  }, [currentMonth, selectedDate]);

  const monthStart = startOfMonth(currentMonth);
  const monthEnd = endOfMonth(currentMonth);
  
  // Pobierz wydarzenia dla bieżącego miesiąca
  const { data: eventsData, isLoading, isError, refetch } = useQuery({
    queryKey: ['events', 'calendar', format(currentMonth, 'yyyy-MM')],
    queryFn: () => eventsApi.getEvents({
      date_from: format(monthStart, 'yyyy-MM-dd'),
      date_to: format(monthEnd, 'yyyy-MM-dd'),
      page_size: 100,
    }),
    initialData: initialEvents,
  });
  const hasLoadError = isError && !eventsData;
  useRestoreListingScroll(!isLoading);

  // Deduplicate events by ID
  const events = useMemo(() => {
    const results = eventsData?.results || [];
    const seen = new Set<number>();
    return results.filter(event => {
      if (seen.has(event.id)) return false;
      seen.add(event.id);
      return true;
    });
  }, [eventsData]);


  // Wydarzenia stałe trwają latami, więc nie trafiają do siatki dni ani do listy miesiąca.
  const datedEvents = useMemo(() => events.filter((event) => !event.is_permanent), [events]);
  const permanentEvents = useMemo(() => events.filter((event) => event.is_permanent), [events]);

  // Wielodniowe pokazujemy w każdym dniu, który obejmują; cykliczne — tylko w dniach swoich terminów.
  const eventsByDate = datedEvents.reduce((acc: Record<string, EventListItem[]>, event) => {
    if (event.recurrence) {
      (event.occurrences || []).forEach((term) => {
        const dateStr = format(parseISO(term.start), 'yyyy-MM-dd');
        (acc[dateStr] ||= []).push(event);
      });
      return acc;
    }
    const start = parseISO(event.start_date);
    const end = event.end_date ? parseISO(event.end_date) : start;
    const eventStart = start < monthStart ? monthStart : start;
    const eventEnd = end > monthEnd ? monthEnd : end;

    eachDayOfInterval({ start: eventStart, end: eventEnd }).forEach((day) => {
      const dateStr = format(day, 'yyyy-MM-dd');
      if (!acc[dateStr]) {
        acc[dateStr] = [];
      }
      acc[dateStr].push(event);
    });

    return acc;
  }, {});

  // Na liście miesiąca: pierwszy dzień wydarzenia w tym miesiącu, a nie data pierwszego terminu.
  const firstDayInMonth = (event: EventListItem): Date => {
    const firstTerm = event.recurrence ? event.occurrences?.[0] : undefined;
    const start = parseISO(firstTerm?.start ?? event.start_date);
    return start < monthStart ? monthStart : start;
  };
  // Bez podanej godziny rozpoczęcia nie pokazujemy wymyślonego „00:00”.
  const startTime = (event: EventListItem): string =>
    event.start_time_unknown ? '' : format(parseISO(event.start_date), 'HH:mm', { locale: pl });
  const describeTiming = (event: EventListItem): string => {
    const time = startTime(event);
    if (event.recurrence_label) return [event.recurrence_label, time].filter(Boolean).join(', ');
    if (event.end_date && !isSameDay(parseISO(event.start_date), parseISO(event.end_date))) {
      return [time, `trwa do ${format(parseISO(event.end_date), 'd MMMM', { locale: pl })}`].filter(Boolean).join(' • ');
    }
    return time;
  };

  // Generuj dni miesiąca
  const days = eachDayOfInterval({ start: monthStart, end: monthEnd });
  
  // Dodaj dni z poprzedniego miesiąca dla wyrównania
  const startDayOfWeek = monthStart.getDay();
  const paddingDays = startDayOfWeek === 0 ? 6 : startDayOfWeek - 1;

  const showMonth = (month: Date) => {
    setCurrentMonth(month);
    const today = new Date();
    setSelectedDate(isSameDay(startOfMonth(month), startOfMonth(today)) ? today : startOfMonth(month));
  };
  const previousMonth = () => showMonth(subMonths(currentMonth, 1));
  const nextMonth = () => showMonth(addMonths(currentMonth, 1));

  // Wydarzenia dla wybranego dnia
  const selectedDayEvents = selectedDate 
    ? eventsByDate[format(selectedDate, 'yyyy-MM-dd')] || []
    : [];

  // Nazwy dni tygodnia
  const dayNames = ['Pn', 'Wt', 'Śr', 'Cz', 'Pt', 'So', 'Nd'];

  return (
    <div className={account.page}>
      <div className={account.wrap}>
        <AccountHeader section="calendar">
          <Link href="/wydarzenia/dodaj" className={account.primary}>
            <Plus aria-hidden="true" className="h-5 w-5" /> Dodaj wydarzenie
          </Link>
        </AccountHeader>

        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)] lg:gap-5">
          <section aria-labelledby="calendar-month" className={`${account.panel} min-w-0 px-2 py-4 sm:p-6`}>
            <div className="mb-4 flex items-center justify-between gap-2 px-1 sm:px-0">
              <button type="button" onClick={previousMonth} className={monthButton} aria-label="Poprzedni miesiąc">
                <ChevronLeft aria-hidden="true" className="h-5 w-5" />
              </button>
              <h2 id="calendar-month" aria-live="polite" className="text-center text-lg font-bold capitalize sm:text-2xl">
                {format(currentMonth, 'LLLL yyyy', { locale: pl })}
              </h2>
              <button type="button" onClick={nextMonth} className={monthButton} aria-label="Następny miesiąc">
                <ChevronRight aria-hidden="true" className="h-5 w-5" />
              </button>
            </div>

            <div id="calendar-grid" className="grid grid-cols-7 gap-1 text-center sm:gap-2">
              {dayNames.map((day, index) => (
                <div
                  key={day}
                  className={`pb-2 text-xs font-semibold sm:text-sm ${
                    index >= 5 ? 'text-[color:var(--link)]' : 'text-[color:var(--muted)]'
                  }`}
                >
                  {day}
                </div>
              ))}
              {Array.from({ length: paddingDays }, (_, i) => <div key={`padding-${i}`} aria-hidden="true" />)}
              {days.map((day) => {
                const dateStr = format(day, 'yyyy-MM-dd');
                const dayEvents = eventsByDate[dateStr] || [];
                const eventCount = dayEvents.length;
                const isSelected = isSameDay(day, selectedDate);
                const isToday = isSameDay(day, new Date());
                const isWeekend = day.getDay() === 0 || day.getDay() === 6;
                const dayLabel = format(day, 'EEEE, d MMMM yyyy', { locale: pl });

                return (
                  <Fragment key={dateStr}>
                    <button
                      ref={isSelected ? selectedButton : undefined}
                      type="button"
                      onClick={() => setSelectedDate(day)}
                      aria-label={isLoading || hasLoadError ? dayLabel : `${dayLabel}, ${eventCountLabel(eventCount)}`}
                      aria-current={isToday ? 'date' : undefined}
                      aria-pressed={isSelected}
                      aria-controls="calendar-day"
                      className={`relative flex h-12 min-w-0 flex-col items-center justify-center rounded-lg text-sm font-semibold tabular-nums transition-colors focus-visible:z-10 sm:h-16 sm:rounded-xl sm:text-base ${
                        isSelected
                          ? 'bg-[#036d9e] text-white'
                          : isWeekend
                            ? 'bg-[#edf7ff] text-[#17557b] hover:bg-sky-100'
                            : 'bg-[#f5f8fc] hover:bg-sky-100'
                      } ${isToday ? 'bg-clip-content p-1 ring-2 ring-inset ring-[#036d9e]' : ''}`}
                    >
                      <span>{format(day, 'd')}</span>
                      <span aria-hidden="true" className="flex h-4 items-center justify-center gap-0.5 sm:h-5">
                        {eventCount > 3 ? (
                          <span className={`rounded-full px-1 text-[10px] font-bold leading-[14px] sm:px-1.5 sm:text-xs ${
                            isSelected ? 'bg-white text-[#036d9e]' : 'bg-[#d5ecfa] text-[#074c75]'
                          }`}>
                            {eventCount}
                          </span>
                        ) : dayEvents.map((_, i) => (
                          <span
                            key={i}
                            className={`h-1 w-1 rounded-full sm:h-1.5 sm:w-1.5 ${isSelected ? 'bg-white' : 'bg-[#036d9e]'}`}
                          />
                        ))}
                      </span>
                    </button>
                    {/* Tab prowadzi od razu z wybranego dnia do skrótu pod siatką. */}
                    {isSelected && !isLoading && !hasLoadError && (
                      <div className="order-last col-span-7 mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-sky-50 p-2 text-sm sm:px-4">
                        <span id="calendar-choice" className="font-semibold">{format(day, 'd MMMM', { locale: pl })}</span>
                        {eventCount > 0 ? (
                          <button type="button" className={account.primary} onClick={showDay}
                            aria-controls="calendar-day" aria-describedby="calendar-choice">
                            Zobacz {eventCountLabel(eventCount)} <ArrowDown size={16} aria-hidden />
                          </button>
                        ) : <span className="text-[color:var(--muted)]">Brak wydarzeń</span>}
                      </div>
                    )}
                  </Fragment>
                );
              })}
            </div>

            <ul aria-label="Legenda kalendarza" className="mt-4 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 border-t border-[color:var(--line)] pt-4 text-xs text-[color:var(--muted)] sm:text-sm">
              <li className="flex items-center gap-2">
                <span className="h-3.5 w-3.5 rounded ring-2 ring-inset ring-[#036d9e]" />
                Dzisiaj
              </li>
              <li className="flex items-center gap-2">
                <span className="h-3.5 w-3.5 rounded bg-[#036d9e]" />
                Wybrany dzień
              </li>
              <li className="flex items-center gap-2">
                <span aria-hidden="true" className="flex items-center gap-0.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#036d9e]" />
                  <span className="h-1.5 w-1.5 rounded-full bg-[#036d9e]" />
                  <span className="ml-1 rounded-full bg-[#d5ecfa] px-1.5 text-xs font-bold text-[#074c75]">4</span>
                </span>
                Liczba wydarzeń
              </li>
            </ul>
          </section>

          <section ref={dayPanel} tabIndex={-1} id="calendar-day" aria-labelledby="calendar-date"
            className={`${account.panel} min-w-0 scroll-mt-[calc(var(--ik-nav-height,80px)+12px)] p-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-700 sm:p-5 lg:sticky lg:top-[calc(var(--ik-nav-height,80px)+12px)]`}>
            <div className="mb-3 flex items-center gap-3 border-b border-[color:var(--line)] pb-4" aria-live="polite" aria-atomic="true">
              <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[#e5f4ff] text-[color:var(--link)]">
                <CalendarIcon aria-hidden="true" className="h-6 w-6" />
              </div>
              <div>
                <h2 id="calendar-date" className="text-xl font-bold">
                  {format(selectedDate, 'd MMMM', { locale: pl })}
                </h2>
                <p className="text-sm text-[color:var(--muted)]">
                  <span className="capitalize">{format(selectedDate, 'EEEE, yyyy', { locale: pl })}</span>
                  {!isLoading && !hasLoadError && ` · ${eventCountLabel(selectedDayEvents.length)}`}
                </p>
              </div>
            </div>

            {isLoading ? (
              <div role="status" className="space-y-3">
                <span className="sr-only">Wczytywanie wydarzeń…</span>
                <CalendarLoading count={3} />
              </div>
            ) : hasLoadError ? (
              <p role="alert" className="py-8 text-center text-rose-800">Nie udało się pobrać wydarzeń.</p>
            ) : selectedDayEvents.length > 0 ? (
              <div key={format(selectedDate, 'yyyy-MM-dd')} className="-mx-1.5 max-h-[60vh] space-y-3 overflow-y-auto p-1.5 lg:max-h-[min(60vh,420px)]">
                {selectedDayEvents.map((event) => (
                  <CalendarCard key={event.id} view="day" event={event} timing={startTime(event)} />
                ))}
              </div>
            ) : (
              <EmptyCalendar day />
            )}
            <button type="button" className={`${account.secondary} mt-3 w-full`} aria-controls="calendar-grid" onClick={returnToDate}>
              <ArrowUp size={16} aria-hidden /> Wróć do kalendarza
            </button>
          </section>
        </div>

        <section className="mt-8" aria-labelledby="calendar-month-events">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 id="calendar-month-events" className="text-xl font-bold sm:text-2xl">
              Wszystkie wydarzenia <span className="text-[color:var(--link)]">· {format(currentMonth, 'LLLL yyyy', { locale: pl })}</span>
            </h2>
            {!isLoading && !hasLoadError && (
              <span className="text-sm text-[color:var(--muted)]">{eventCountLabel(datedEvents.length)}</span>
            )}
          </div>
          {isLoading ? (
            <div className={eventGrid}>
              <CalendarLoading count={6} />
            </div>
          ) : hasLoadError ? (
            <div className={`${account.panel} py-12 text-center`}>
              <p className="mb-4 text-rose-800">Nie udało się pobrać wydarzeń.</p>
              <button type="button" onClick={() => refetch()} className={account.primary}>
                Spróbuj ponownie
              </button>
            </div>
          ) : datedEvents.length > 0 ? (
            <div className={eventGrid}>
              {datedEvents.map((event) => (
                <CalendarCard key={event.id} view="month" event={event} date={firstDayInMonth(event)} timing={describeTiming(event)} />
              ))}
            </div>
          ) : (
            <EmptyCalendar />
          )}
        </section>

        {!isLoading && permanentEvents.length > 0 && (
          <section className="mt-8" aria-labelledby="calendar-permanent">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 id="calendar-permanent" className="text-xl font-bold sm:text-2xl">Wydarzenia stałe</h2>
              <span className="text-sm text-[color:var(--muted)]">{eventCountLabel(permanentEvents.length)}</span>
            </div>
            <div className={eventGrid}>
              {permanentEvents.map((event) => (
                <CalendarCard key={event.id} view="permanent" event={event} />
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
