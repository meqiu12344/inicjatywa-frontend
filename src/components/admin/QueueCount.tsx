'use client';

import type { UseQueryResult } from '@tanstack/react-query';

type QueueQuery = Pick<UseQueryResult, 'isPending' | 'isFetching' | 'isError' | 'isPaused' | 'refetch'>;

export function QueueCount({ query, value, empty, suffix }: {
  query: QueueQuery;
  value?: number;
  empty?: string;
  suffix?: string;
}) {
  if (!query.isPaused && (query.isFetching || (query.isPending && !query.isError))) {
    return <span role="status" className="text-sm font-normal text-gray-600">Pobieram…</span>;
  }
  if (query.isError || query.isPaused || typeof value !== 'number') {
    return (
      <span className="inline-flex flex-wrap items-center gap-x-2 text-sm font-normal text-red-800">
        <span role="alert">{query.isPaused ? 'Brak połączenia.' : 'Nie udało się pobrać.'}</span>
        <button type="button" className="relative z-10 min-h-11 font-medium text-indigo-700 underline"
          onClick={() => void query.refetch()}>Spróbuj ponownie</button>
      </span>
    );
  }
  if (!value && empty) return <span className="text-sm font-medium text-emerald-800">{empty}</span>;
  return <>{value}{suffix && ` ${suffix}`}</>;
}

export function QueueError({ retry, label }: { retry: () => void; label: string }) {
  return (
    <div role="alert" className="p-6 text-center">
      <p className="text-gray-700">Nie udało się wczytać {label}.</p>
      <button type="button" className="mt-2 min-h-11 px-4 font-medium text-indigo-700" onClick={retry}>
        Spróbuj ponownie
      </button>
    </div>
  );
}
