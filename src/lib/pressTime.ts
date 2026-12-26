// The editor uses Warsaw wall time. API datetimes carry an explicit offset.
const warsaw = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Warsaw', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});

function wallTime(instant: number): string {
  const parts = Object.fromEntries(warsaw.formatToParts(instant).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}`;
}

export function pressLocalDate(value?: string | null): string {
  if (!value) return '';
  // Legacy rights snapshots already contain the Warsaw wall time, without an offset.
  if (!/(Z|[+-]\d\d:\d\d)$/.test(value)) return value.slice(0, 19);
  return wallTime(Date.parse(value));
}

export function pressStamp(value: string): string {
  const [day, time] = pressLocalDate(value).split('T');
  return `${day.split('-').reverse().join('.')}, ${time} (Warszawa)`;
}

const fields = {
  available_from: 'Dostępny od',
  embargo_until: 'Embargo do',
  license_expires_at: 'Wygaśnięcie licencji',
};
type PressDates = Partial<Record<keyof typeof fields, string | null>>;

// Try both sides of any clock change. A gap has no matching instant and a fold has two.
function instants(wall: string): number[] {
  const utc = Date.parse(wall + 'Z');
  if (!Number.isFinite(utc)) return [];
  const day = 86_400_000;
  const offsets = new Set([utc - day, utc + day].map(t => Date.parse(wallTime(t) + 'Z') - t));
  return Array.from(offsets, offset => utc - offset).filter(t => wallTime(t) === wall);
}

/** Normalize nonempty datetime-local fields for submission, or return a form error. */
export function preparePressTimes(form: FormData, original?: PressDates): string | null {
  for (const name of Object.keys(fields) as (keyof typeof fields)[]) {
    const raw = form.get(name);
    if (!raw) continue;
    // datetime-local serializes whole seconds either as :ss or :ss.000, and can omit :00.
    const input = String(raw).replace(/\.0+$/, '');
    const wall = input.length === 16 ? input + ':00' : input;
    const saved = original?.[name];
    if (saved && wall === pressLocalDate(saved)) {
      // Keep subsecond precision and the original offset, even in a repeated hour.
      form.set(name, saved);
      continue;
    }
    const matches = instants(wall);
    if (matches.length !== 1) {
      const reason = matches.length ? 'występuje dwukrotnie' : 'nie istnieje';
      return `Pole „${fields[name]}”. Ta godzina ${reason} w Warszawie w dniu zmiany czasu. Wybierz inną godzinę.`;
    }
    form.set(name, new Date(matches[0]).toISOString());
  }
  return null;
}
