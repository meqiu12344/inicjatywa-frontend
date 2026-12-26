'use client';

import { useState, useEffect, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import toast from 'react-hot-toast';
import {
  ArrowRight, Bell, BellRing, CalendarDays, CheckCheck, ChevronRight, Clock3, Heart, MapPin, RefreshCw,
  Search, SlidersHorizontal, Ticket, UsersRound, X,
} from 'lucide-react';

import { useAuthStore, useHydration } from '@/stores/authStore';
import { getErrorMessage } from '@/lib/api/client';
import {
  useDashboard, useNearby, useWatchToggle, useWatchUpdate,
  type Dashboard, type PersonalEvent, type Watch,
} from '@/lib/api/initiative';
import { WatchButton } from './WatchButtons';
import { PersonalCalendar } from './PersonalCalendar';
import { useNotificationSettings } from '@/lib/api/initiativeNotifications';
import { NotificationSettings, reminderChannels } from './NotificationSettings';
import s from './InitiativeDashboard.module.css';

const zone = 'Europe/Warsaw';
const date = new Intl.DateTimeFormat('pl-PL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: zone });
const hour = new Intl.DateTimeFormat('pl-PL', { hour: '2-digit', minute: '2-digit', timeZone: zone });
const inWarsaw = new Intl.DateTimeFormat('sv-SE', { timeZone: zone, year: 'numeric', month: '2-digit' });
const shortMonth = new Intl.DateTimeFormat('pl-PL', { month: 'short', timeZone: zone });
const changes = {
  schedule: 'Zmiana terminu', place: 'Zmiana miejsca lub linku', cancelled: 'Wydarzenie odwołane',
  removed: 'Wydarzenie usunięte z portalu', unavailable: 'Wydarzenie niedostępne', restored: 'Wydarzenie ponownie dostępne',
};

function when(e: Pick<PersonalEvent, 'start' | 'start_time_unknown'>) {
  if (!e.start) return 'Dostępne stale';
  const start = new Date(e.start);
  return date.format(start) + (e.start_time_unknown ? '' : ' · ' + hour.format(start));
}

function href(e: PersonalEvent) {
  return '/wydarzenia/' + (e.slug ? encodeURIComponent(e.slug) + '-' : '') + e.id;
}

function Meeting({ event, extra, children }: { event: PersonalEvent; extra?: string; children?: ReactNode }) {
  const start = event.start && new Date(event.start);
  return (
    <div className={s.meeting}>
      <Link href={href(event)} className={s.eventLink}>
        <span className={s.date} aria-hidden="true">
          {start ? <><b>{event.start?.slice(8, 10)}</b>{shortMonth.format(start)}</> : <CalendarDays />}
        </span>
        <span className={s.info}>
          {extra && <small>{extra}</small>}
          <strong>{event.title}</strong>
          <span><Clock3 size={14} />{when(event)}{event.recurring ? ' · cyklicznie' : ''}</span>
          {event.place && <span><MapPin size={14} />{event.place}</span>}
        </span>
      </Link>
      {children}
    </div>
  );
}

function Alert({ row }: { row: Watch }) {
  const update = useWatchUpdate();
  const messages = row.changes.map(k => changes[k]);
  if (row.reminder_due) messages.push('Zbliża się termin');
  const previous = row.previous;
  const event = row.event;
  const dateChange = previous && event && row.changes.includes('schedule') && when(previous) !== when(event);
  const placeChange = previous && event && row.changes.includes('place') && previous.place !== event.place;
  return (
    <article data-initiative-alert={row.event_id} className={s.notice}>
      <b>{messages.join(' · ')}</b>
      {event ? <Link href={href(event)}>{row.title}</Link> : <strong>{row.title}</strong>}
      {event && (
        <p>{dateChange && previous && <><del>{when(previous)}</del> → </>}{when(event)}</p>
      )}
      {event?.place && <p>{placeChange && previous && <><del>{previous.place}</del> → </>}{event.place}</p>}
      {row.changes.includes('unavailable') && <p>Organizator może aktualizować szczegóły. Sprawdź ponownie później.</p>}
      <button type="button" disabled={update.isPending} onClick={() => update.mutate({
        id: row.event_id, acknowledge: true, version: row.version,
      }, { onError: e => toast.error(getErrorMessage(e)) })}>
        <CheckCheck size={16} /> Oznacz jako przeczytane
      </button>
    </article>
  );
}

function Saved({ row, channels }: { row: Watch; channels: ReturnType<typeof reminderChannels> }) {
  const update = useWatchUpdate();
  const toggle = useWatchToggle();
  const event = row.event;
  const disabled = update.isPending || toggle.isPending;
  const deliveryId = 'reminder-delivery-' + row.event_id;
  const times = row.reminder_times ?? {};
  const [now, setNow] = useState(Date.now);
  const nextDeadline = Math.min(...Object.values(times).map(Date.parse).filter(time => time > now));
  useEffect(() => {
    if (!Number.isFinite(nextDeadline)) return;
    // The dashboard refreshes once a minute. Disable the option at its actual deadline.
    const timer = window.setTimeout(() => setNow(Date.now()), Math.min(2_147_483_647, Math.max(0, nextDeadline - Date.now())));
    return () => window.clearTimeout(timer);
  }, [nextDeadline, now]);
  const available = (hours: number) => Date.parse(times[hours]) > now;
  const selected = row.reminder_hours && available(row.reminder_hours) ? times[row.reminder_hours] : null;
  const hasOptions = Number.isFinite(nextDeadline);
  return (
    <article className={s.row} data-watch-row={row.event_id}>
      {event ? <Meeting event={event} extra={event.past ? 'Zakończone' :
        event.recurring && event.start && Date.parse(event.start) > now ? 'Następne spotkanie' : undefined} /> :
        <div className={s.info}><strong>{row.title}</strong><span>{row.cancelled ? 'Odwołane' : 'Obecnie niedostępne'}</span></div>}
      <div className={s.rowActions}>
        {event && !event.past && event.start && (
          <>
            <label>
              <Bell size={15} aria-hidden /> Przypomnienie
              <select disabled={disabled || (!row.reminder_hours && !hasOptions)} value={row.reminder_hours} aria-describedby={deliveryId}
                onChange={e => {
                  const hours = Number(e.target.value);
                  if (hours && !(Date.parse(times[hours]) > Date.now())) {
                    setNow(Date.now());
                    toast.error('Termin przypomnienia już minął.');
                    return;
                  }
                  update.mutate({ id: row.event_id, reminder_hours: hours }, {
                    onError: error => toast.error(getErrorMessage(error)),
                    onSuccess: () => toast.success(hours ? 'Zapisano termin przypomnienia.' : 'Wyłączono przypomnienie o tym wydarzeniu.'),
                  });
                }}>
                <option value="0">Wyłączone</option>
                {(!event.start_time_unknown || row.reminder_hours === 1) &&
                  <option value="1" disabled={!available(1)}>{event.start_time_unknown ? 'Brak godziny' : 'Godzinę wcześniej'}</option>}
                <option value="24" disabled={!available(24)}>Dzień wcześniej</option>
                <option value="168" disabled={!available(168)}>Tydzień wcześniej</option>
              </select>
            </label>
            <div className={s.delivery}>
              <span id={deliveryId}>
                {selected ? (
                  <>Przypomnienie <time dateTime={selected}>{when({ start: selected, start_time_unknown: false })}</time> (czas polski) · {channels.text}</>
                ) : row.reminder_hours > 0 && event.start_time_unknown && row.reminder_hours === 1 ? (
                  'Brak godziny rozpoczęcia. Wybierz inny termin przypomnienia.'
                ) : !hasOptions ? (
                  'Minęły wszystkie terminy przypomnienia o tym spotkaniu.'
                ) : row.reminder_hours > 0 ? (
                  'Wybrany termin przypomnienia już minął. Możesz wybrać inny.'
                ) : <>Po wybraniu terminu · {channels.text}</>}
              </span>
              {channels.link && <a href="#przypomnienia">Ustawienia powiadomień <ArrowRight size={14} aria-hidden /></a>}
            </div>
          </>
        )}
        <button type="button" disabled={disabled} onClick={() => toggle.mutate({
          kind: 'event', key: row.event_id, follow: false,
        }, { onError: e => toast.error(getErrorMessage(e)), onSuccess: () => toast.success('Usunięto z obserwowanych.') })}>
          <X size={15} /> Przestań obserwować
        </button>
      </div>
    </article>
  );
}

function Around({ city }: { city: string }) {
  const { query, save } = useNearby(city);
  const [draft, setDraft] = useState(city);
  const events = query.data?.events;
  return (
    <section className={s.card} id="okolica">
      <h2><MapPin /> W Twojej okolicy</h2>
      <p>Wybierz miejscowość, żeby zobaczyć wydarzenia do 30 km od jej centrum. Na koncie zapiszemy tylko nazwę miejscowości.</p>
      <form className={s.city} onSubmit={e => {
        e.preventDefault();
        if (draft.trim()) save.mutate(draft.trim());
      }}>
        <input aria-label="Miejscowość" placeholder="Np. Kraków" value={draft} required maxLength={100}
          onChange={e => { setDraft(e.target.value); if (save.isError) save.reset(); }} />
        <button className={s.primary} type="submit" disabled={!draft.trim() || save.isPending}>
          <Search size={16} />{save.isPending ? 'Szukam…' : 'Zapisz i pokaż'}
        </button>
      </form>
      {save.isError && <p className={s.problem} role="alert">{getErrorMessage(save.error)}</p>}
      {city && <div className={s.areaTitle}>
        <b>{city} · 30 km</b>
        <button onClick={() => save.mutate('', { onSuccess: () => setDraft('') })} disabled={save.isPending}>Usuń miejscowość</button>
      </div>}
      {city && query.isLoading && <p role="status">Szukam wydarzeń w pobliżu…</p>}
      {city && query.isError && <p role="alert">{getErrorMessage(query.error)} <button onClick={() => void query.refetch()}>Spróbuj ponownie</button></p>}
      {city && events?.length === 0 && <p>Brak nadchodzących wydarzeń w tym promieniu. <Link href="/szukaj">Poszukaj dalej</Link></p>}
      {city && events?.map(item => (
        <div className={s.row} key={item.id}>
          <Meeting event={item} extra={item.distance_km.toLocaleString('pl-PL') + ' km od centrum'}>
            <WatchButton kind="event" id={item.id} slug={item.slug} />
          </Meeting>
        </div>
      ))}
    </section>
  );
}

function Organizers({ data }: { data: Dashboard }) {
  const [expanded, setExpanded] = useState(false);
  const items = expanded ? data.recommendations : data.recommendations.slice(0, 3);
  return (
    <section className={s.card} id="organizatorzy">
      <div className={s.heading}>
        <h2><UsersRound /> Obserwowani organizatorzy</h2>
        <Link href="/organizatorzy">Znajdź profil <ArrowRight size={15} /></Link>
      </div>
      {data.organizers.length === 0 && <p>Obserwuj profile parafii, wspólnot i organizatorów. Tutaj pojawią się ich najbliższe wydarzenia.</p>}
      {data.organizers.map(org => (
        <div key={org.slug} className={s.organization}>
          <Link href={'/organizatorzy/' + encodeURIComponent(org.slug)}>{org.name}</Link>
          <WatchButton kind="organizer" slug={org.slug} />
        </div>
      ))}
      {data.organizers.length > 0 && (data.recommendations.length ? <h3>Najbliższe wydarzenia organizatorów</h3> : <p>Brak zaplanowanych wydarzeń.</p>)}
      {items.map(item => (
        <div className={s.row} key={item.id}>
          <Meeting event={item} extra={item.organizer}>
            <WatchButton kind="event" id={item.id} slug={item.slug} />
          </Meeting>
        </div>
      ))}
      {data.recommendations.length > 3 && (
        <button className={s.ticketLink} type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {expanded ? 'Pokaż mniej' : 'Pokaż kolejne wydarzenia (' + (data.recommendations.length - 3) + ')'}
        </button>
      )}
    </section>
  );
}

function Tickets({ rows }: { rows: Dashboard['participation'] }) {
  return (
    <section className={s.card} id="bilety">
      <h2><Ticket /> Bilety i zapisy</h2>
      {rows.length === 0 && <p>Tutaj zobaczysz ważne bilety i zgłoszenia na nadchodzące wydarzenia w portalu.</p>}
      {rows.map(({ event, tickets, registration }) => (
        <div className={s.row} key={event.id}>
          <Meeting event={event} />
          <div className={s.chips}>
            {tickets > 0 && <span>Ważne bilety · {tickets}</span>}
            {registration && <span>{registration === 'confirmed' ? 'Zapis potwierdzony' : 'Zapis oczekuje'}</span>}
          </div>
        </div>
      ))}
      <Link className={s.ticketLink} href="/moje-bilety">Moje bilety i zamówienia <ChevronRight size={16} /></Link>
    </section>
  );
}

function Skyline() {
  return (
    <svg viewBox="0 0 480 174" className={s.sky} aria-hidden="true" fill="none">
      <circle cx="309" cy="85" r="52" fill="#ffda94" />
      <path d="M0 174Q97 73 212 117T480 80V174" fill="#b9e1ef" />
      <path d="M0 174Q112 160 219 117T480 139V174" fill="#82c5d9" />
      <path d="M354 124V79l14-9 13 9v49m-97 0V68h30v60m-35-60 20-40 20 40Zm20-40V10m-7 7h14m8 72 26-21 25 21v40h-51Z"
        fill="#f3fbff" stroke="#226781" strokeWidth="2.4" strokeLinejoin="round" />
      <path d="M296 88v-9a3 3 0 0 1 6 0v9zm38 41v-18a6 6 0 0 1 12 0v18z" fill="#43809a" />
      <circle cx="340" cy="90" r="4" fill="#f3bc63" />
      <path d="M0 174Q143 191 243 140T480 161V174" fill="#3c93ae" />
      <path d="M187 66q8-1 13 6 4-9 13-9m4-16q6 0 10 5 3-6 10-6" stroke="#3c829b" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M228 153q14-66 23-19 9-75 24-4m105 1q14-103 29-19 13-63 25 31" fill="#236d8b" />
      <path d="M144 174Q230 143 301 145T480 117V174" fill="#205d7d" />
    </svg>
  );
}

function Board({ owner }: { owner: number }) {
  const [month, setMonth] = useState(() => inWarsaw.format(new Date()));
  const [showPast, setShowPast] = useState(false);
  const report = useDashboard(month);
  const notifications = useNotificationSettings(owner);
  const channels = reminderChannels(notifications);
  const data = report.data;
  if (report.isError) return <div className={s.card} role="alert">
    <p>{getErrorMessage(report.error, 'Nie udało się odczytać Twoich wydarzeń.')}</p>
    <button className={s.primary} onClick={() => void report.refetch()}>Spróbuj ponownie</button>
  </div>;
  if (!data) return <p role="status">Wczytuję Twoje wydarzenia…</p>;
  const alerts = data.watches.filter(row => row.changes.length || row.reminder_due);
  const current = data.watches.filter(row => !row.event?.past);
  const past = data.watches.filter(row => row.event?.past);
  const entries = showPast ? past : current;
  const ordered = [...entries].sort((a, b) => (a.event?.start || 'z').localeCompare(b.event?.start || 'z') * (showPast ? -1 : 1));
  return (
    <>
      <nav className={s.shortcuts} aria-label="Skróty pulpitu">
        <a href="#obserwowane"><Heart /> Wydarzenia <b>{current.length}</b></a>
        {notifications.settings.data && <a href="#przypomnienia"><Bell /> Przypomnienia</a>}
        <a href="#kalendarz"><CalendarDays /> Kalendarz</a>
        <a href="#bilety"><Ticket /> Bilety i zapisy</a>
        <a href="#okolica"><MapPin /> W okolicy</a>
        <a href="#organizatorzy"><UsersRound /> Organizatorzy <b>{data.organizers.length}</b></a>
        <button type="button" disabled={report.isFetching} onClick={() => void report.refetch()}><RefreshCw /> Odśwież</button>
      </nav>
      <div className={s.layout}>
        <div className={s.column}>
          {alerts.length > 0 && (
            <section className={s.alerts} aria-label="Powiadomienia">
              <h2><BellRing /> Powiadomienia <span>{alerts.length}</span></h2>
              {alerts.map(row => <Alert key={row.event_id} row={row} />)}
            </section>
          )}
          <section className={s.card} id="obserwowane">
            <div className={s.heading}>
              <h2><Heart /> Obserwowane wydarzenia</h2>
              <Link href="/szukaj">Znajdź wydarzenie <ArrowRight size={15} /></Link>
            </div>
            <p>Wybierz, kiedy przypomnieć Ci o wydarzeniu. Zmiany terminu i miejsca zobaczysz tutaj. Obserwowanie nie rezerwuje miejsca.</p>
            {(past.length > 0 || showPast) && (
              <div className={s.tabs}>
                <button aria-pressed={!showPast} onClick={() => setShowPast(false)}>Aktualne ({current.length})</button>
                <button aria-pressed={showPast} onClick={() => setShowPast(true)}>Zakończone ({past.length})</button>
              </div>
            )}
            {ordered.map(row => <Saved key={row.event_id} row={row} channels={channels} />)}
            {!entries.length && (showPast ? <p>Brak zakończonych wydarzeń.</p> :
              <div className={s.empty}>
                <Heart size={30} />
                <strong>Co Cię interesuje?</strong>
                <p>Kliknij serce przy wydarzeniu, żeby zapisać je na później i dodać termin do kalendarza.</p>
                <Link href="/szukaj" className={s.primary}>Przeglądaj wydarzenia <ArrowRight size={16} /></Link>
              </div>)}
          </section>
          <NotificationSettings {...notifications} />
          <Around key={data.city} city={data.city} />
          <Organizers data={data} />
        </div>
        <aside className={s.column} aria-label="Twój plan">
          <div className={s.card} id="kalendarz" aria-busy={report.isPlaceholderData}>
            <PersonalCalendar month={month} onMonth={setMonth} items={month === data.month ? data.calendar : []} />
            <p className={s.caption}>{report.isPlaceholderData ? 'Aktualizuję kalendarz…' : 'Obserwowane wydarzenia, bilety i zapisy. Godziny według czasu w Polsce.'}</p>
          </div>
          <Tickets rows={data.participation} />
          <Link className={s.settings} href="/profil/zainteresowania"><SlidersHorizontal size={17} /> Moje zainteresowania <ChevronRight size={16} /></Link>
        </aside>
      </div>
    </>
  );
}

export function InitiativeDashboard() {
  const router = useRouter();
  const hydrated = useHydration();
  const owner = useAuthStore(state => state.isAuthenticated ? state.user?.id : undefined);
  useEffect(() => {
    if (hydrated && !owner) {
      const section = window.location.hash === '#przypomnienia' ? '%23przypomnienia' : '';
      router.replace('/logowanie?redirect=/moja-inicjatywa' + section);
    }
  }, [router, hydrated, owner]);
  return (
    <div className={s.page}>
      <div className={s.wrap} data-initiative="">
        <header className={s.hero}>
          <div><h1>Moja Inicjatywa</h1><p>Twoje wydarzenia, przypomnienia i plany w jednym miejscu.</p></div>
          <Skyline />
        </header>
        {hydrated && owner ? <Board key={owner} owner={owner} /> : <p role="status">Sprawdzam dostęp do konta…</p>}
      </div>
    </div>
  );
}
