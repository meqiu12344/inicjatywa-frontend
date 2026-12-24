import { MIN_NEW_TICKET_PRICE } from '@/lib/ticketSales';
import { formatPln } from '@/lib/utils/polish';

// Zgodnie z TicketPurchaseService.platform_fee_per_ticket. Do API trafia tylko cena.
function breakdown(price: string, minimum: number) {
  const parts = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(price);
  if (!parts) return null;
  const cents = Number(parts[1]) * 100 + Number((parts[2] ?? '').padEnd(2, '0'));
  if (cents < Math.max(50, Math.round(minimum * 100)) || cents > 99_999_999) return null;
  const fee = Math.max(50, Math.round(cents / 10));
  return { cents, fee, remaining: cents - fee };
}

export function TicketFeePreview({ price, minimum = MIN_NEW_TICKET_PRICE }: { price: string; minimum?: number }) {
  const amounts = breakdown(price, minimum);
  return (
    <div className="space-y-1 rounded-lg bg-slate-50 p-3 text-sm text-slate-700">
      <p>IK pobiera 10% ceny każdego biletu, minimum 0,50 zł za sztukę. Połowę grosza zaokrąglamy w górę.</p>
      <div role="status" className="flex flex-wrap gap-x-6 gap-y-1 font-medium tabular-nums text-slate-900">
        {amounts && (
          <>
            <span>Cena dla kupującego · {formatPln(amounts.cents / 100)}</span>
            <span>Prowizja IK · {formatPln(amounts.fee / 100)}</span>
            <span>Dla organizatora przed opłatami Stripe · {formatPln(amounts.remaining / 100)}</span>
          </>
        )}
      </div>
    </div>
  );
}
