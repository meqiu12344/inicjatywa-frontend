import Link from 'next/link';
import { Home, Search } from 'lucide-react';
import { LightPage, account, light } from '@/components/account/LightPage';

export default function NotFound() {
  return (
    <LightPage title="Nie znaleziono strony" description="Błąd 404" art="missing" width="compact">
      <div className={`${light.panel} ${light.stack}`}>
        <p>Sprawdź adres strony lub wyszukaj interesujące Cię wydarzenie.</p>
        <div className={light.actions}>
          <Link href="/szukaj" className={account.primary}>
            <Search size={18} aria-hidden="true" />
            Szukaj wydarzeń
          </Link>
          <Link href="/" className={account.secondary}>
            <Home size={18} aria-hidden="true" />
            Strona główna
          </Link>
        </div>
      </div>
    </LightPage>
  );
}
