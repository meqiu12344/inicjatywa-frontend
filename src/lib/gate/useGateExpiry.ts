'use client';

import { useEffect, useState } from 'react';

export type GateWindow = {
  entry_closes_at?: string | null;
  gates_expired?: boolean;
  server_time?: string;
  sync_until?: string | null;
};

// Use the last response's time even when the organizer's computer has a clock offset.
// The API checks every action independently, including while this tab is suspended.
export function useGateExpiry(data?: GateWindow | null, receivedAt?: number) {
  const [, wake] = useState(0);
  const closes = Date.parse(data?.entry_closes_at ?? '');
  const syncUntil = Date.parse(data?.sync_until ?? '');
  const server = Date.parse(data?.server_time ?? '');
  const offset = receivedAt && Number.isFinite(server) ? server - receivedAt : 0;
  const now = Date.now() + offset;
  const expired = data?.gates_expired === true || closes <= now;
  const canSync = expired && syncUntil > now;
  const next = expired ? syncUntil : closes;

  useEffect(() => {
    if (!Number.isFinite(next) || (expired && !canSync)) return;
    let timer: number;
    const check = () => {
      window.clearTimeout(timer);
      const left = next - offset - Date.now();
      if (left <= 0) wake(i => i + 1);
      else timer = window.setTimeout(check, Math.min(left, 86400000));
    };
    check();
    window.addEventListener('pageshow', check);
    window.document.addEventListener('visibilitychange', check);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pageshow', check);
      window.document.removeEventListener('visibilitychange', check);
    };
  }, [next, offset, expired, canSync]);

  return { expired, canSync };
}
