import { notFound } from 'next/navigation';
import { AFFILIATE_TEST_ENABLED } from '@/lib/affiliate';
import AffiliateDashboard from './AffiliateDashboard';

export const metadata = { title: 'Afiliacja – panel administracyjny' };

export default function AffiliatePage() {
  if (!AFFILIATE_TEST_ENABLED) notFound();
  return <AffiliateDashboard />;
}
