import { Suspense } from 'react';
import { PressLogin, PressLoginForm } from '@/components/press/PressAuth';

export const metadata = {
  title: 'Logowanie | IK Media Hub',
  description: 'Zaloguj się do strefy prasowej, aby korzystać z materiałów dla swojej redakcji.',
  robots: { index: false, follow: false },
};

export default function PressLoginPage() {
  return <Suspense fallback={<PressLoginForm />}><PressLogin /></Suspense>;
}
