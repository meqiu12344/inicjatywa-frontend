export interface EntryWindow {
  entry_opens_at?: string;
  entry_closes_at?: string | null;
}

export function entryEnded(event: EntryWindow, now = Date.now()) {
  return !!event.entry_closes_at && Date.parse(event.entry_closes_at) <= now;
}

const format = new Intl.DateTimeFormat('pl-PL', {
  timeZone: 'Europe/Warsaw', dateStyle: 'medium', timeStyle: 'short',
});

export function entryWindowLabel(event: EntryWindow) {
  if (!event.entry_opens_at) return '';
  const start = format.format(new Date(event.entry_opens_at));
  const end = event.entry_closes_at ? ' do ' + format.format(new Date(event.entry_closes_at)) : '';
  return 'Wejście od ' + start + end + ' (czas polski)';
}
