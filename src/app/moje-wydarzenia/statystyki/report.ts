export const reportPeriods = [7, 14, 30, 90];

export function reportDays(value: string | null) {
  return reportPeriods.find(days => String(days) === value);
}

export const metrics = {
  views: 'Wyświetlenia wydarzeń',
  ticket_clicks: 'Kliknięcia w bilety',
  registrations: 'Rejestracje',
  saves: 'Nowe obserwacje wydarzeń',
  follows: 'Nowe obserwacje profilu',
  card_impressions: 'Wyświetlenia kart',
  card_clicks: 'Kliknięcia w karty',
  shares: 'Kliknięcia udostępniania',
  contact_clicks: 'Kliknięcia w kontakt',
  website_clicks: 'Inne linki zewnętrzne',
} as const;

export type Metric = keyof typeof metrics;
type Activity = Record<Metric, number>;
export type Period = Activity & { visitors: number };
export type Day = Activity & { date: string };
export type QualityCheck = {
  key: string;
  points: number;
  met: boolean;
  essential?: boolean;
  minimum?: number;
  length?: number;
  external?: boolean;
  pending?: boolean;
  permanent?: boolean;
  nationwide?: boolean;
};
export type Quality = { score: number; checks: QualityCheck[] };
export type EventRow = Omit<Activity, 'follows'> & {
  id: number; slug: string; title: string; visible: boolean; status: string; quality?: Quality;
  organizer_status?: { code: string; label: string };
};
export type Recommendation =
  | { kind: 'create'; id: null; reason: 'first_event'; field: null }
  | { kind: 'profile'; id: number; reason: 'missing'; field: string }
  | { kind: 'event'; id: number; reason: 'missing' | 'low_card_rate' | 'no_ticket_clicks'; field: string; sales_views?: number };
export type Recommendations = {
  items: Recommendation[];
  active_count: number;
  traffic_ready: boolean;
  min_impressions: number;
  min_views: number;
  low_ctr_percent: number;
};
export type Report = {
  recommendations?: Recommendations;
  owner_id: number;
  timeframe_days: number;
  as_of: string;
  previous_as_of?: string;
  current: Period;
  previous: Period;
  daily: Day[];
  previous_daily: Day[];
  profiles: { id: number; name: string; slug: string | null; followers: number; rank: number | null; quality?: Quality }[];
  device_breakdown: { desktop: number; mobile: number; tablet: number; other: number };
  event_count: number;
  public_count: number;
  upcoming_count: number;
  promotable_count?: number;
  saved_events: number;
  followers: number;
  events: EventRow[];
};

export const count = (n: number) => n.toLocaleString('pl-PL');
export function rate(n: number, total: number) {
  return total ? (100 * n / total).toLocaleString('pl-PL', { maximumFractionDigits: 2 }) + '%' : '—';
}

const dateFormat = new Intl.DateTimeFormat('pl-PL', { day: 'numeric', month: 'short', timeZone: 'UTC' });
export function dayLabel(iso: string) {
  return dateFormat.format(new Date(iso + 'T00:00:00Z'));
}

export function dates(days: Day[]) {
  const start = days[0].date;
  const end = days[days.length - 1].date;
  const year = start.slice(0, 4) === end.slice(0, 4) ? '' : ' ' + start.slice(0, 4);
  return dayLabel(start) + year + ' – ' + dayLabel(end) + ' ' + end.slice(0, 4);
}

export const statuses: Record<string, string> = {
  draft: 'Szkic', ai_draft: 'Do moderacji', public: 'Opublikowane', hidden: 'Ukryte',
  closed: 'Zamknięte', pending: 'Do moderacji', ended: 'Zakończone', rejected: 'Odrzucone — wymaga poprawy',
};
export function status(row: EventRow) {
  if (row.organizer_status?.label) return row.organizer_status.label;
  if (row.status === 'public' && !row.visible) return statuses.hidden;
  return statuses[row.status] || 'Inny status';
}

function csvCell(value: number | string) {
  // Neutralize spreadsheet formulas, including titles beginning with whitespace.
  let text = String(value).replace(/[\r\n\t]/g, ' ');
  if (/^\s*[=+@-]/.test(text)) text = "'" + text;
  return '"' + text.replace(/"/g, '""') + '"';
}

export function downloadReport(rows: EventRow[], days: Day[]) {
  const from = days[0].date;
  const to = days[days.length - 1].date;
  const columns = (Object.keys(metrics) as Metric[]).filter(key => key !== 'follows');
  const content = [
    ['Od', 'Do', 'ID', 'Wydarzenie', 'Status', 'Jakość (0–100)', ...columns.map(key => metrics[key])],
    ...rows.map(row => [from, to, row.id, row.title, status(row), row.quality?.score ?? '', ...columns.map(key => row[key])]),
  ].map(row => row.map(csvCell).join(';')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['\uFEFF', content], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'wydarzenia-' + from + '-' + to + '.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
