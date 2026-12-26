import { cache } from 'react';
import { LightPage, account, light } from '@/components/account/LightPage';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { newsletterApi, NewsletterApiError, NEWSLETTER_ARCHIVE_PATH } from '@/lib/api/newsletter';
import { NewsletterDate } from '@/components/newsletter/NewsletterArchiveList';

type Props = { params: Promise<{ id: string }> };

const getIssue = cache(async (id: string) => {
  if (!/^\d+$/.test(id) || Number(id) < 1 || !Number.isSafeInteger(Number(id))) notFound();
  return newsletterApi.detail(id).catch(error => {
    if (error instanceof NewsletterApiError && error.status === 404) notFound();
    throw error;
  });
});

export async function generateMetadata({ params }: Props) {
  const issue = await getIssue((await params).id);
  return {
    title: issue.title + ' – newsletter',
    description: 'Przeczytaj wydanie „' + issue.title + '” w archiwum newslettera Inicjatywy Katolickiej.',
  };
}

export default async function ArchivedNewsletterPage({ params }: Props) {
  const newsletter = await getIssue((await params).id);

  return (
    <LightPage
      title={newsletter.title}
      description={<NewsletterDate value={newsletter.sent_at} />}
      art="newsletter"
      width="medium"
      back={<Link href={NEWSLETTER_ARCHIVE_PATH} className={light.link}><ArrowLeft size={17} aria-hidden="true" /> Wróć do archiwum</Link>}
    >
      <article className={`${light.panel} ${light.stack}`} aria-label={newsletter.title}>
        <div
          className="min-w-0 overflow-x-auto text-slate-800 leading-relaxed [&_p]:my-4 [&_a]:text-primary-700 [&_a]:underline [&_img]:max-w-full [&_img]:h-auto [&_h1]:text-2xl [&_h2]:text-xl [&_h2]:mt-6 [&_h3]:text-lg [&_h1]:font-bold [&_h2]:font-bold [&_h3]:font-bold [&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-6 [&_ol]:pl-6 [&_blockquote]:border-l-4 [&_blockquote]:pl-4 [&_table]:block [&_table]:overflow-x-auto [&_td]:p-2 [&_th]:p-2"
          dangerouslySetInnerHTML={{ __html: newsletter.content }}
        />
        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-5">
          <p className={light.muted}>Chcesz otrzymywać kolejne wydania?</p>
          <Link href="/newsletter" className={account.primary}>Zapisz się do newslettera</Link>
        </footer>
      </article>
    </LightPage>
  );
}
