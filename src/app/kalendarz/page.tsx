import CalendarPageClient from './CalendarPageClient';
import { warsawToday } from '@/lib/eventCalendar';
import { getBackendUrl } from '@/lib/env';
import { fetchCalendarMonth } from '@/lib/calendarMonth';

export const dynamic = 'force-dynamic';

function formatLocalDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

// ?month=RRRR-MM — miesiąc oglądany przed otwarciem wydarzenia; domyślnie bieżący.
function requestedMonth(value: string | string[] | undefined, today: string): Date {
  const match = typeof value === 'string' ? /^(\d{4})-(0[1-9]|1[0-2])$/.exec(value) : null;
  const now = new Date(today + 'T12:00:00');
  return match ? new Date(Number(match[1]), Number(match[2]) - 1, 1) : new Date(now.getFullYear(), now.getMonth(), 1);
}

async function getMonthEvents(month: Date) {
  try {
    return await fetchCalendarMonth(month, async ({ date_from, date_to, page, page_size }) => {
      const params = new URLSearchParams({ date_from, date_to, page: String(page), page_size: String(page_size) });
      const response = await fetch(`${getBackendUrl()}/api/events/?${params}`, { cache: 'no-store' });
      if (!response.ok) throw new Error(`Calendar API returned ${response.status}`);
      return response.json();
    });
  } catch (error) {
    console.error('Calendar API request failed', error);
  }
}

export const metadata = {
  title: 'Kalendarz wydarzeń katolickich',
  description: 'Przejrzyj wydarzenia według dni i miesięcy. Sprawdź terminy pielgrzymek, rekolekcji i spotkań cyklicznych.',
  alternates: { canonical: '/kalendarz' },
};

export default async function CalendarPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const today = warsawToday();
  const month = requestedMonth(params.month, today);
  return (
    <CalendarPageClient
      initialEvents={await getMonthEvents(month)}
      today={today}
      initialMonth={formatLocalDate(month)}
      initialDay={typeof params.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(params.day) ? params.day : undefined}
    />
  );
}
