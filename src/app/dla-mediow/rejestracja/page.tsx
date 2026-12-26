import { Suspense } from 'react';
import { PressRegister, PressRegisterForm } from '@/components/press/PressAuth';

export const metadata = {
  title: 'Rejestracja | IK Media Hub',
  description: 'Zgłoś redakcję do IK Media Hub i uzyskaj dostęp do materiałów prasowych o wydarzeniach katolickich.',
  robots: { index: false, follow: false },
};

export default function PressRegisterPage() {
  return <Suspense fallback={<PressRegisterForm />}><PressRegister /></Suspense>;
}
