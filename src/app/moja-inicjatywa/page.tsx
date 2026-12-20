import { InitiativeDashboard } from '@/components/initiative/InitiativeDashboard';

export const metadata = { title: 'Moja Inicjatywa', robots: { index: false, follow: false } };

export default function MyInitiativePage() {
  return <InitiativeDashboard />;
}
