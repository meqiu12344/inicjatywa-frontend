import { Suspense } from 'react';
import { PressRegister, PressRegisterForm } from '@/components/press/PressAuth';

export const metadata = { title: 'Rejestracja | IK Media Hub', robots: { index: false, follow: false } };

export default function PressRegisterPage() {
  return <Suspense fallback={<PressRegisterForm />}><PressRegister /></Suspense>;
}
