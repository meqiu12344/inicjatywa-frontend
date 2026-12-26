import { LightPage, account, light } from '@/components/account/LightPage';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, ArrowRight, Mail } from 'lucide-react';
import { newsletterApi, NewsletterApiError, NEWSLETTER_ARCHIVE_PATH } from '@/lib/api/newsletter';
import { NewsletterArchiveList } from '@/components/newsletter/NewsletterArchiveList';

export const metadata = {
  title: 'Archiwum newslettera',
  description: 'Przeczytaj wcześniejsze wydania newslettera i wróć do polecanych wydarzeń, ogłoszeń i inicjatyw.',
};

export default async function NewsletterArchivePage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const { page: rawPage = '1' } = await searchParams;
  const page = Number(rawPage);
  if (!/^\d+$/.test(rawPage) || !Number.isSafeInteger(page) || page < 1) notFound();
  const archive = await newsletterApi.archive(page).catch(error => {
    if (error instanceof NewsletterApiError && error.status === 404) notFound();
    throw error;
  });

  return (
    <LightPage
      title="Archiwum newsletterów"
      description="Czytaj poprzednie wydania bez logowania i subskrypcji."
      art="newsletter"
      width="medium"
      back={<Link href="/newsletter" className={light.link}><ArrowLeft size={17} aria-hidden="true" /> Newsletter</Link>}
      actions={<Link href="/newsletter" className={account.primary}><Mail size={17} aria-hidden="true" /> Zapisz się do newslettera</Link>}
    >
      <section className={`${light.panel} ${light.stack}`}>
        <h2 className="text-xl font-bold">Wydania newslettera</h2>
        {archive.newsletters.length > 0
          ? <NewsletterArchiveList newsletters={archive.newsletters} />
          : <p className={light.info}>Nie ma jeszcze wysłanych newsletterów. Pierwsze wydanie pojawi się tutaj po wysyłce.</p>}
        {archive.total_pages > 1 && (
          <nav aria-label="Strony archiwum" className="flex flex-wrap items-center justify-between gap-3">
            {page > 1 && (
              <Link href={`${NEWSLETTER_ARCHIVE_PATH}?page=${page - 1}`} className={account.secondary}>
                <ArrowLeft size={16} aria-hidden="true" /> Nowsze wydania
              </Link>
            )}
            <span className={light.muted}>Strona {page} z {archive.total_pages}</span>
            {page < archive.total_pages && (
              <Link href={`${NEWSLETTER_ARCHIVE_PATH}?page=${page + 1}`} className={account.secondary}>
                Starsze wydania <ArrowRight size={16} aria-hidden="true" />
              </Link>
            )}
          </nav>
        )}
      </section>
    </LightPage>
  );
}
