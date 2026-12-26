import PressHub from '@/components/press/PressHub';

export const metadata = {
  title: 'IK Media Hub | Dla mediów',
  description: 'Strefa prasowa dla redakcji i organizatorów. Znajdź komunikaty o wydarzeniach i materiały do publikacji.',
  robots: { index: false, follow: false },
};

export default function PressPage() {
  return <PressHub />;
}