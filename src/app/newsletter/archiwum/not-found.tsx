import { LightPage, account, light } from '@/components/account/LightPage';
import Link from 'next/link';

export default function NewsletterArchiveNotFound() {
  return (
    <LightPage
      title="Nie znaleziono wydania newslettera"
      description="To wydanie lub strona archiwum nie istnieje. W archiwum znajdziesz dostępne newslettery."
      art="missing"
      width="form"
    >
      <div className={`${light.panel} ${light.actions}`}>
        <Link href="/newsletter/archiwum" className={account.primary}>Przejdź do archiwum</Link>
      </div>
    </LightPage>
  );
}
