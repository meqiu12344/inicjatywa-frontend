// Kalendarz publiczny, karty i panel użytkownika pokazują czas obowiązujący w Polsce.
const zone = 'Europe/Warsaw';
const dateISO = new Intl.DateTimeFormat('sv-SE', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' });
const clock = new Intl.DateTimeFormat('pl-PL', { timeZone: zone, hour: '2-digit', minute: '2-digit' });

export const warsawToday = () => dateISO.format(new Date());

// Unzoned server dates already use Warsaw local time. An explicit offset denotes an instant.
export function eventStamp(value: string) {
  if (!/(Z|[+-]\d\d:\d\d)$/i.test(value)) {
    return { day: value.slice(0, 10), time: value.slice(11, 16) };
  }
  const instant = new Date(value);
  return { day: dateISO.format(instant), time: clock.format(instant) };
}

export function compactEventDate(value: string) {
  const [year, month, day] = eventStamp(value).day.split('-');
  return [Number(day), month, year].join('.');
}
