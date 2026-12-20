import { InitiativeDashboard } from '@/components/initiative/InitiativeDashboard';

export const metadata = {
  title: 'Moja Inicjatywa',
  robots: { index: false, follow: false },
  manifest: '/initiative.webmanifest',
  appleWebApp: { capable: true, title: 'Moja Inicjatywa' },
};

export default function MyInitiativePage() {
  return <InitiativeDashboard />;
}
