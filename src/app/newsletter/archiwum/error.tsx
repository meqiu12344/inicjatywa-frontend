'use client';

import { LightPage, account, light } from '@/components/account/LightPage';
import Link from 'next/link';
import { NEWSLETTER_ARCHIVE_PATH } from '@/lib/api/newsletter';

export default function NewsletterArchiveError() {
  return (
    <LightPage
      title="Nie udało się otworzyć archiwum"
      description="Archiwum jest chwilowo niedostępne. Spróbuj ponownie za chwilę."
      art="error"
      width="form"
    >
      <div className={`${light.panel} ${light.actions}`}>
        {/* Pełne przeładowanie wymusza ponowne pobranie archiwum po błędzie serwera. */}
        <a href={NEWSLETTER_ARCHIVE_PATH} className={account.primary}>Spróbuj ponownie</a>
        <Link href="/newsletter" className={account.secondary}>Wróć do newslettera</Link>
      </div>
    </LightPage>
  );
}
