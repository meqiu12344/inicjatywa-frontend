'use client';

import { useEffect } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { PressPage } from '@/lib/api/press';
import { RESULT_FORMS, pluralPl } from '@/lib/utils/polish';

export function Feedback({ error, message }: { error?: string; message?: string }) {
  return (
    <>
      {error && (
        <p className="press-error" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="press-success" role="status">
          {message}
        </p>
      )}
    </>
  );
}

export function Pages({
  data,
  page,
  setPage,
}: {
  data?: PressPage<unknown>;
  page: number;
  setPage: (page: number) => void;
}) {
  const current = data?.page ?? page;
  useEffect(() => {
    if (current !== page) setPage(current);
  }, [current, page, setPage]);
  if (!data || (!data.next && !data.previous)) return null;
  return (
    <nav className="press-pagination" aria-label="Strony wyników">
      <button
        title="Poprzednia strona"
        aria-label="Poprzednia strona"
        disabled={!data.previous}
        onClick={() => setPage(current - 1)}
      >
        <ChevronLeft size={18} />
      </button>
      <span>
        Strona {current} · {data.count} {pluralPl(data.count, RESULT_FORMS)}
      </span>
      <button
        title="Następna strona"
        aria-label="Następna strona"
        disabled={!data.next}
        onClick={() => setPage(current + 1)}
      >
        <ChevronRight size={18} />
      </button>
    </nav>
  );
}
