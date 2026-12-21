import Link from 'next/link';
import { TICKET_SALES_DISABLED_MESSAGE } from '@/lib/ticketSales';

export function SalesPaused() {
  return (
    <div className="container-page max-w-xl">
      <section className="card space-y-4 p-6 sm:p-8">
        <h1 className="text-2xl">Bilety na wydarzenie</h1>
        <p role="status">{TICKET_SALES_DISABLED_MESSAGE}</p>
        <Link href="/moje-bilety" className="btn-primary">Moje bilety</Link>
      </section>
    </div>
  );
}
