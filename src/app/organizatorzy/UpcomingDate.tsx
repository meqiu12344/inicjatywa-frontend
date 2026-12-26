import { format, parseISO } from 'date-fns';
import { pl } from 'date-fns/locale';

// API returns the Warsaw calendar day, including for meetings without a known hour.
export function UpcomingDate({ day }: { day: string }) {
  return (
    <span className="text-sm">
      Najbliższy termin <time dateTime={day} className="font-semibold">{format(parseISO(day), 'd MMM yyyy', { locale: pl })}</time>
    </span>
  );
}
