'use client';

import Link from 'next/link';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { AuthShell, auth } from '@/components/account/AuthShell';

export default function ChangePasswordPage() {
  return (
    <AuthShell title="Zmiana hasła" description="Hasło możesz zmienić w ustawieniach swojego profilu.">
      <Link href="/profil" className={auth.submit}>
        <ShieldCheck className="w-5 h-5" />
        Przejdź do profilu
      </Link>
      <div className={auth.switch}>
        <Link href="/" className={auth.link}>
          <ArrowLeft className="w-4 h-4" />
          Strona główna
        </Link>
      </div>
    </AuthShell>
  );
}
