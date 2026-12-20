import type { Event } from '@/types';

// Only public event fields go into the generated copy. Never use the account
// identity, registration links, private meeting link or HTML description.
function publicText(value: string | null | undefined, field: string, omitted: string[]) {
  // Polish titles and street names sometimes arrive without the space after the abbreviation.
  const text = (value ?? '').replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/\s+/g, ' ').trim()
    .replace(/(^|[\s(„])((?:[Kk]s|[Aa]l|[Uu]l|[Śś]w|[Ii]m)\.)(?=\p{Lu}\p{Ll}{2,}(?:[\s,)]|$))/gu, '$1$2 ');
  if (/[<>@]|&(?:lt|gt|#\d+|#x[\da-f]+);|https?:|www\.|[\p{L}\d_-]+\.\p{L}{2,}|(?:\d[\s().-]*){9}/iu.test(text)) {
    omitted.push(field);
    return '';
  }
  return text;
}

const calendar = new Intl.DateTimeFormat('pl-PL', {
  year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC',
});
const warsaw = new Intl.DateTimeFormat('pl-PL', {
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  hourCycle: 'h23', timeZone: 'Europe/Warsaw',
});

function localTerm(value?: string) {
  if (!value) return null;
  // Older responses without an offset already contain Warsaw wall time.
  const wall = /^(\d{4}-\d\d-\d\d)(?:[T ](\d\d:\d\d)(?::\d\d(?:\.\d+)?)?)?$/.exec(value);
  if (wall) {
    const day = new Date(wall[1]);
    return Number.isFinite(day.getTime()) ? { day, time: wall[2] ?? '' } : null;
  }
  const instant = new Date(value);
  if (!Number.isFinite(instant.getTime())) return null;
  const parts = Object.fromEntries(warsaw.formatToParts(instant).map(part => [part.type, part.value]));
  const day = new Date(Date.UTC(+parts.year, +parts.month - 1, +parts.day));
  return { day, time: parts.hour + ':' + parts.minute };
}

function eventDate(event: Event): string {
  if (event.is_permanent) return 'Wydarzenie stałe';
  const start = localTerm(event.recurrence ? event.next_occurrence?.start : event.start_date);
  if (!start) return event.recurrence ? 'Wydarzenie cykliczne' : '';
  const end = localTerm(event.recurrence ? event.next_occurrence?.end : event.end_date);
  const multiDay = end && end.day > start.day;
  const day = multiDay ? calendar.formatRange(start.day, end.day) : calendar.format(start.day);
  if (!start.time || event.start_time_unknown) return day;
  if (multiDay) return day + ' · od ' + start.time;
  // In a series, 23:59 can be the server's fallback rather than a stated end.
  const showEnd = end && +end.day === +start.day && end.time > start.time && !event.end_time_unknown
    && !(event.recurrence && end.time === '23:59');
  return day + ' · ' + start.time + (showEnd ? '–' + end.time : '');
}

function placeName(event: Event, omitted: string[]): string {
  const type = event.location_type ?? (event.online_event ? 'online' : 'onsite');
  if (type === 'online') return 'Online';
  if (type === 'broadcast') return 'Transmisja online';
  if (type === 'nationwide') return 'Cała Polska';
  const locationPart = (field: string, value?: string) => {
    const text = publicText(value, field, omitted);
    return /^(nieznan[aye]|brak|nie dotyczy|[-–—])$/i.test(text) ? '' : text;
  };
  const city = locationPart('miasto', event.location?.city);
  const address = locationPart('adres', event.location?.address);
  const words = (value: string) => ' ' + value.toLocaleLowerCase('pl').replace(/[^\p{L}\d]+/gu, ' ').trim() + ' ';
  const venue = city && address && !words(address).includes(words(city))
    ? city + ', ' + address : address || city;
  if (type === 'hybrid') return venue ? venue + ' i online' : 'Na miejscu i online';
  return venue;
}

function admission(event: Event, fullyBooked: boolean): string {
  if (fullyBooked) return 'Brak wolnych miejsc.';
  if (event.status === 'closed') return 'Wydarzenie zamknięte.';
  switch (event.event_type) {
    case 'free': return 'Wstęp wolny.';
    case 'voluntary': return 'Opłata jest dobrowolna.';
    case 'paid': return 'Wstęp płatny.';
    case 'ask_organizer': return 'O koszt udziału zapytaj organizatora.';
    default: return '';
  }
}

type Schedule = { date: string; place: string };
export type CopyFormat = 'invitation' | 'announcement';

function scheduleLines(format: CopyFormat, { date, place }: Schedule) {
  return format === 'invitation'
    ? [date && '📅 ' + date, place && '📍 ' + place].filter(Boolean).join('\n')
    : [date, place].filter(Boolean).join(' · ');
}

export function materialContent(event: Event, url: string, graphic?: Schedule) {
  const omitted: string[] = [];
  const title = publicText(event.title, 'tytuł', omitted) || 'Wydarzenie';
  const date = graphic?.date.trim() ?? eventDate(event);
  const place = graphic?.place.trim() ?? placeName(event, omitted);
  const profile = event.organizer_profile;
  const organizer = publicText(profile?.is_platform ? '' : profile?.name, 'organizator', omitted)
    || publicText(event.organizer, 'organizator', omitted);
  const fullyBooked = Boolean(event.is_fully_booked || event.registration_full);
  const unavailable = fullyBooked || event.status === 'closed';
  const details = admission(event, fullyBooked);
  const name = title.includes('„') ? title : '„' + title + '”';
  const headline = unavailable ? title : title === 'Wydarzenie' ? 'Zapraszamy na wydarzenie' : 'Zapraszamy na wydarzenie ' + name;
  const credit = organizer && 'Organizator – ' + organizer;
  const summary = publicText(event.meta_description, 'opis', omitted);
  const intro = !unavailable && summary && summary !== title && !/(?:\.\.\.|…)$/.test(summary) ? summary : '';
  const invitation = [
    headline, intro,
    [scheduleLines('invitation', { date, place }), credit, details].filter(Boolean).join('\n'),
    'Szczegóły wydarzenia\n' + url,
  ].filter(Boolean).join('\n\n');
  const announcement = [
    /[.?!]$/.test(headline) ? headline : headline + '.',
    scheduleLines('announcement', { date, place }), credit, details, 'Więcej informacji na stronie ' + url,
  ].filter(Boolean).join('\n');
  return { title, date, place, organizer, invitation, announcement, fullyBooked, omitted: [...new Set(omitted)] };
}

type Material = ReturnType<typeof materialContent>;

// Replace one unchanged block only. Never rewrite a hand-edited schedule or dates elsewhere in the prose.
export function syncSchedule(format: CopyFormat, value: string, previous: Material, next: Material): string | null {
  if (value === previous[format]) return next[format];
  const before = scheduleLines(format, previous);
  const after = scheduleLines(format, next);
  if (!before && !after) return value;
  const padded = '\n' + value + '\n';
  const marker = '\n' + before + '\n';
  const start = padded.indexOf(marker);
  if (!before || start < 0 || start !== padded.lastIndexOf(marker)) {
    return after && padded.includes('\n' + after + '\n') ? value : null;
  }
  return (padded.slice(0, start) + '\n' + (after ? after + '\n' : '') + padded.slice(start + marker.length)).slice(1, -1);
}
