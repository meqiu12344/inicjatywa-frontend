import { notFound } from 'next/navigation';
import NewsletterEditor from '../NewsletterEditor';

export default async function EditNewsletterPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))) notFound();
  return <NewsletterEditor draftId={Number(id)} />;
}
