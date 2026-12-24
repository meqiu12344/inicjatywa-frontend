'use client';

import { useEffect, useRef } from 'react';

export function useMaterialGuard() {
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const node = form.current;
    if (!node) return;
    // Include controlled fields such as the event and recipients, but ignore transient search boxes.
    const snapshot = () => JSON.stringify(Array.from(new FormData(node).entries()));
    const initial = snapshot();
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (snapshot() === initial) return;
      event.preventDefault();
      event.returnValue = true;
    };
    const beforeClick = (event: MouseEvent) => {
      if (!(event.target instanceof Element) || event.defaultPrevented) return;
      const link = event.target.closest('a[href]');
      if (link) {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0 ||
            link.getAttribute('target') === '_blank' || link.hasAttribute('download') ||
            /^(mailto:|tel:|#)/.test(link.getAttribute('href') ?? '')) return;
      } else if (!event.target.closest('.press-sidebar button:not([aria-current]), [data-close-material]')) return;
      if (snapshot() !== initial && !window.confirm('Odrzucić niezapisane zmiany w materiale?')) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener('beforeunload', beforeUnload);
    document.addEventListener('click', beforeClick, true);
    return () => {
      window.removeEventListener('beforeunload', beforeUnload);
      document.removeEventListener('click', beforeClick, true);
    };
  }, []);
  return form;
}
