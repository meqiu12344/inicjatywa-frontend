import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AFFILIATE_TEST_ENABLED } from '@/lib/affiliate';
import AffiliateSimulator from './AffiliateSimulator';

export const metadata: Metadata = {
  title: 'Symulacja zakupu u partnera',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default async function AffiliatePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!AFFILIATE_TEST_ENABLED || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)) notFound();
  return <AffiliateSimulator key={id} id={id} />;
}
