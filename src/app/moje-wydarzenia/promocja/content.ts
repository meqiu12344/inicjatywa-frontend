import type { Event } from '@/types';

// Only public event fields go into the generated copy. Never use the account
// identity, registration links, private meeting link or HTML description.
function publicText(value?: string | null): string {
  const text = (value ?? '').replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/\s+/g, ' ').trim();
  return /[<>@]|&(?:lt|gt|#\d+|#x[\da-f]+);|https?:|www\.|\b[\w-]+\.[a-z]{2,}\b|(?:\d[\s()-]*){9}/i.test(text) ? '' : text;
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

function placeName(event: Event): string {
  const type = event.location_type ?? (event.online_event ? 'online' : 'onsite');
  if (type === 'online') return 'Online';
  if (type === 'broadcast') return 'Transmisja online';
  if (type === 'nationwide') return 'Cała Polska';
  const locationPart = (value?: string) => {
    const text = publicText(value);
    return /^(nieznan[aye]|brak|nie dotyczy|[-–—])$/i.test(text) ? '' : text;
  };
  const city = locationPart(event.location?.city);
  const address = locationPart(event.location?.address);
  const venue = city && address && !address.toLowerCase().includes(city.toLowerCase())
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

export function materialContent(event: Event, url: string) {
  const title = publicText(event.title) || 'Wydarzenie';
  const date = eventDate(event);
  const place = placeName(event);
  const profile = event.organizer_profile;
  const organizer = publicText(profile?.is_platform ? '' : profile?.name) || publicText(event.organizer);
  const fullyBooked = Boolean(event.is_fully_booked || event.registration_full);
  const unavailable = fullyBooked || event.status === 'closed';
  const details = admission(event, fullyBooked);
  const name = title.includes('„') ? title : '„' + title + '”';
  const headline = unavailable ? title : title === 'Wydarzenie' ? 'Zapraszamy na wydarzenie' : 'Zapraszamy na wydarzenie ' + name;
  const credit = organizer && 'Organizator – ' + organizer;
  const summary = publicText(event.meta_description);
  const intro = !unavailable && summary && summary !== title && !/(?:\.\.\.|…)$/.test(summary) ? summary : '';
  const invitation = [
    headline, intro,
    [date && '📅 ' + date, place && '📍 ' + place, credit, details].filter(Boolean).join('\n'),
    'Szczegóły wydarzenia\n' + url,
  ].filter(Boolean).join('\n\n');
  const announcement = [
    /[.?!]$/.test(headline) ? headline : headline + '.',
    [date, place].filter(Boolean).join(' · '), credit, details, 'Więcej informacji na stronie ' + url,
  ].filter(Boolean).join('\n');
  return { title, date, place, organizer, invitation, announcement, fullyBooked };
}
