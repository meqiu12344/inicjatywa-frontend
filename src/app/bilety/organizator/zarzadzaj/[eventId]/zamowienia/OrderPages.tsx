export interface OrderPagination {
  page: number;
  pages: number;
  page_size: number;
  total: number;
}

export function OrderPages({ data, onPage }: { data: OrderPagination; onPage: (page: number) => void }) {
  const { page, pages, page_size: size, total } = data;
  if (!(pages > 1)) return null;
  const button = 'rounded-lg border border-slate-300 px-3 py-2 font-medium text-indigo-700 hover:bg-indigo-50 disabled:cursor-default disabled:border-gray-200 disabled:bg-white disabled:text-gray-500';
  return (
    <nav aria-label="Strony zamówień" className="my-4 flex flex-wrap items-center justify-between gap-3 text-sm">
      <p className="text-slate-700" aria-live="polite">
        Zamówienia {(page - 1) * size + 1}–{Math.min(page * size, total)} z {total} · Strona {page} z {pages}
      </p>
      <div className="flex items-center gap-2">
        <button type="button" className={button} disabled={page <= 1} onClick={() => onPage(page - 1)}>Poprzednia</button>
        <button type="button" className={button} disabled={page >= pages} onClick={() => onPage(page + 1)}>Następna</button>
      </div>
    </nav>
  );
}
