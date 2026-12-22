export interface Inventory {
  total: number;
  sold: number;
  reserved: number;
  available: number;
}

interface Pool {
  is_active: boolean;
  is_hidden: boolean;
  sales_status: string;
  quantity_total: number;
  quantity_reserved: number;
  quantity_sold: number;
  available_now: number;
}

function poolStatus(pool: Pool) {
  if (pool.is_hidden) return 'Pula ukryta';
  if (!pool.is_active || pool.sales_status === 'inactive') return 'Pula wyłączona';
  if (pool.sales_status === 'upcoming') return 'Sprzedaż jeszcze się nie rozpoczęła';
  if (pool.sales_status === 'ended') return 'Sprzedaż zakończona';
  if (pool.sales_status === 'sold_out') return 'Brak wolnych miejsc';
  return null;
}

function Figures({ numbers, compact = false }: { numbers: Inventory; compact?: boolean }) {
  const rows = [
    [compact ? 'Pula' : 'Suma pul biletów', numbers.total],
    ['Sprzedane', numbers.sold],
    ['Zarezerwowane', numbers.reserved],
    ['Dostępne teraz', numbers.available],
  ] as const;
  return (
    <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
      {rows.map(([label, count]) => (
        <div key={label} className={compact ? '' : 'rounded-lg border border-gray-200 p-3'}>
          <dt className={compact ? 'text-xs text-gray-600' : 'text-sm text-gray-600'}>{label}</dt>
          <dd className={`tabular-nums text-gray-900 ${compact ? 'font-medium' : 'text-2xl font-semibold'}`}>{count ?? '—'}</dd>
        </div>
      ))}
    </dl>
  );
}

export function PoolInventory({ pool, checkout }: { pool: Pool; checkout: boolean }) {
  const label = poolStatus(pool);
  return (
    <div className="mt-4">
      {label && <p className="mb-2 text-sm font-medium text-slate-700">{label}</p>}
      <Figures compact numbers={{
        total: pool.quantity_total, sold: pool.quantity_sold,
        reserved: pool.quantity_reserved, available: checkout ? pool.available_now : 0,
      }} />
    </div>
  );
}

export function TicketInventory({ inventory, remaining, message, checkout }: {
  inventory: Inventory;
  remaining: number | null;
  message?: string;
  checkout: boolean;
}) {
  return (
    <section className="mb-6" aria-label="Dostępność biletów">
      <Figures numbers={checkout ? inventory : { ...inventory, available: 0 }} />
      <p className="mt-2 text-sm text-gray-600">
        Dostępność obejmuje tylko bilety, które można teraz kupić.
        {remaining != null && <> Wspólny limit dla wszystkich pul · wolne miejsca {remaining}.</>}
      </p>
      {message && <p className="mt-1 text-sm text-amber-900">{message}</p>}
    </section>
  );
}
