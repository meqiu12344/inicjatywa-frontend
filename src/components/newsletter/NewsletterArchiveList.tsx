import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { NEWSLETTER_ARCHIVE_PATH, type NewsletterSummary } from '@/lib/api/newsletter';

const dateFormatter = new Intl.DateTimeFormat('pl-PL', {
  day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Warsaw',
});

export function NewsletterDate({ value }: { value: string | null }) {
  if (!value) return <span>Data wysyłki nieznana</span>;
  return <time dateTime={value}>{dateFormatter.format(new Date(value))}</time>;
}

export function NewsletterArchiveList({ newsletters }: { newsletters: NewsletterSummary[] }) {
  return (
    <ul className="divide-y divide-slate-200 border-y border-slate-200">
      {newsletters.map(newsletter => (
        <li key={newsletter.id}>
          <Link
            href={`${NEWSLETTER_ARCHIVE_PATH}/${newsletter.id}`}
            className="group flex items-center justify-between gap-3 rounded-lg px-2 py-4 transition-colors hover:bg-sky-50"
          >
            <div className="min-w-0">
              <p className="mb-1 text-sm text-slate-600"><NewsletterDate value={newsletter.sent_at} /></p>
              <h3 className="font-semibold leading-snug text-sky-800 group-hover:underline">{newsletter.title}</h3>
            </div>
            <ChevronRight className="text-sky-700" size={20} aria-hidden="true" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
