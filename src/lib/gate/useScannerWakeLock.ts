'use client';

import { useEffect, useState } from 'react';

type Status = 'inactive' | 'active' | 'pending' | 'unsupported' | 'failed';
const preference = 'ik.scanner.keepScreenOn';

export function useScannerWakeLock(active: boolean) {
  // Read once after hydration, before requesting anything on a saved opt-out.
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [status, setStatus] = useState<Status>('inactive');
  useEffect(() => {
    try { setEnabled(window.localStorage.getItem(preference) !== 'off'); }
    catch { setEnabled(true); }
  }, []);

  const toggle = () => {
    const next = enabled === false;
    setEnabled(next);
    try { window.localStorage.setItem(preference, next ? 'on' : 'off'); }
    catch { /* The preference still works for this session. */ }
  };

  useEffect(() => {
    if (!active || !enabled) {
      setStatus('inactive');
      return;
    }
    if (!navigator.wakeLock?.request) {
      setStatus('unsupported');
      return;
    }

    let lock: WakeLockSentinel | null = null;
    let generation = 0;
    let pending = false;
    let away = false;
    let retry: number | undefined;
    let canRetry = true;

    const visible = () => !away && document.visibilityState === 'visible';
    const release = async (item: WakeLockSentinel) => {
      try { await item.release(); } catch { /* Already released by the browser. */ }
    };

    function lost() {
      lock = null;
      setStatus(visible() ? 'failed' : 'inactive');
      // At most one automatic retry per user action or return to the scanner.
      if (visible() && canRetry) {
        canRetry = false;
        retry = window.setTimeout(acquire, 1500);
      }
    }

    async function acquire() {
      if (!visible() || lock || pending) return;
      window.clearTimeout(retry);
      pending = true;
      const attempt = ++generation;
      setStatus('pending');
      try {
        const item = await navigator.wakeLock.request('screen');
        if (attempt !== generation || !visible()) {
          void release(item);
          return;
        }
        if (item.released) {
          lost();
          return;
        }
        lock = item;
        item.addEventListener('release', lost, { once: true });
        setStatus('active');
      } catch {
        if (attempt === generation) setStatus(visible() ? 'failed' : 'inactive');
      } finally {
        if (attempt === generation) pending = false;
      }
    }

    function stop() {
      ++generation;
      pending = false;
      window.clearTimeout(retry);
      if (!lock) return;
      lock.removeEventListener('release', lost);
      void release(lock);
      lock = null;
    }

    function gesture(event: Event) {
      if ('repeat' in event && event.repeat) return;
      canRetry = true;
      void acquire();
    }

    function update(event?: Event) {
      if (event?.type === 'pagehide') away = true;
      if (event?.type === 'pageshow') away = false;
      if (visible()) {
        canRetry = true;
        void acquire();
      } else {
        stop();
        setStatus('inactive');
      }
    }

    document.addEventListener('visibilitychange', update);
    window.addEventListener('pagehide', update);
    window.addEventListener('pageshow', update);
    window.addEventListener('pointerup', gesture);
    window.addEventListener('keydown', gesture);
    update();
    return () => {
      away = true;
      stop();
      document.removeEventListener('visibilitychange', update);
      window.removeEventListener('pagehide', update);
      window.removeEventListener('pageshow', update);
      window.removeEventListener('pointerup', gesture);
      window.removeEventListener('keydown', gesture);
    };
  }, [active, enabled]);

  return { enabled: enabled !== false, toggle, status };
}
