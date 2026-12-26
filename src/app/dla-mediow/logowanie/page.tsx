import { Suspense } from 'react';
import { PressLogin, PressLoginForm } from '@/components/press/PressAuth';

export const metadata = { title: 'Logowanie | IK Media Hub', robots: { index: false, follow: false } };

export default function PressLoginPage() {
  return <Suspense fallback={<PressLoginForm />}><PressLogin /></Suspense>;
}
