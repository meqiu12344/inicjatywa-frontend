import PressHub from '@/components/press/PressHub';
import { Suspense } from 'react';

export const metadata = {
  title: 'IK Media Hub | Dla mediów',
  description: 'Strefa prasowa dla redakcji i organizatorów. Znajdź komunikaty o wydarzeniach i materiały do publikacji.',
  robots: { index: false, follow: false },
};

export default function PressPage() {
  return <Suspense fallback={<p role="status">Ładowanie strefy prasowej...</p>}><PressHub /></Suspense>;
}