'use client';

import { useEffect, useState } from 'react';
import type { UseQueryResult } from '@tanstack/react-query';

// Ustawienia dotyczą tylko biletów. Inne strony nie muszą odświeżać się po powrocie do karty.
export const ticketSyncOptions = {
  staleTime: 0,
  gcTime: 0,
  refetchOnWindowFocus: true,
  refetchOnReconnect: true,
};

type TicketQuery = Pick<UseQueryResult, 'dataUpdatedAt' | 'isPaused' | 'isError' | 'isFetching' | 'refetch'>;

export function useTicketSync(query: TicketQuery, enabled: boolean) {
  const { dataUpdatedAt, isPaused, isError, isFetching, refetch } = query;
  const [online, setOnline] = useState(true);
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    const update = () => {
      setOnline(navigator.onLine);
      setVisible(!document.hidden);
    };
    const hide = () => setVisible(false);
    // Zdarzenia dokumentu nie zawsze docierają do okna. Jednoczesne sygnały
    // powrotu do karty współdzielą odczyt uruchomiony przez React Query.
    const resume = (event: Event) => {
      if (event.type === 'pageshow' && !(event as PageTransitionEvent).persisted) return;
      if (!navigator.onLine || document.hidden) return update();
      hide();
      setOnline(true);
      void refetch({ cancelRefetch: false }).then(() => { if (active) update(); });
    };
    update();
    window.addEventListener('focus', resume);
    window.addEventListener('pageshow', resume);
    window.addEventListener('pagehide', hide);
    window.addEventListener('online', resume);
    window.addEventListener('offline', update);
    document.addEventListener('visibilitychange', resume);
    return () => {
      active = false;
      window.removeEventListener('focus', resume);
      window.removeEventListener('pageshow', resume);
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('online', resume);
      window.removeEventListener('offline', update);
      document.removeEventListener('visibilitychange', resume);
    };
  }, [enabled, refetch]);

  const offline = !online || isPaused;
  const current = enabled && visible && !offline && !isError && !isFetching && !!dataUpdatedAt;
  return { current, offline, isError, isFetching, dataUpdatedAt, refetch };
}

const date = new Intl.DateTimeFormat('pl-PL', {
  timeZone: 'Europe/Warsaw', dateStyle: 'medium', timeStyle: 'medium',
});

export function TicketSync({ sync, dark }: { sync: ReturnType<typeof useTicketSync>; dark?: boolean }) {
  return (
    <div className={`my-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm ${dark ? 'text-slate-300' : 'text-slate-600'}`}>
      <div role="status">
        {sync.offline ? (
          <p>Brak połączenia. Kod QR pokażemy po sprawdzeniu biletu. Możesz użyć wcześniej pobranego pliku.</p>
        ) : sync.isFetching ? (
          <p>Sprawdzamy status biletów…</p>
        ) : sync.isError ? (
          <p>Nie udało się potwierdzić statusu biletów.</p>
        ) : null}
        {!!sync.dataUpdatedAt && <p>Ostatnie sprawdzenie · {date.format(sync.dataUpdatedAt)} (czas polski)</p>}
      </div>
      {!sync.offline && !sync.isError && !!sync.dataUpdatedAt && (
        <button type="button" className="font-medium underline disabled:opacity-50" disabled={sync.isFetching}
          onClick={() => void sync.refetch()}>Odśwież bilety</button>
      )}
    </div>
  );
}
