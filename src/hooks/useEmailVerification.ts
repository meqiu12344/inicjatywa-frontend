'use client';

import { useEffect } from 'react';
import { authApi } from '@/lib/api/auth';
import { useAuthStore, useHydration } from '@/stores/authStore';

// Inna karta może wylogować użytkownika albo zmienić konto w trakcie żądania.
export function currentSession(owner: number) {
  const { isAuthenticated, user, tokens } = useAuthStore.getState();
  if (!isAuthenticated || user?.id !== owner || !tokens?.refresh) return false;
  try {
    const access = localStorage.getItem('access_token');
    return tokens.refresh === localStorage.getItem('refresh_token')
      && (!access || access === tokens.access);
  } catch {
    return false;
  }
}

export function useEmailVerification() {
  const hydrated = useHydration();
  const owner = useAuthStore(state => state.isAuthenticated ? state.user?.id : undefined);
  const verified = useAuthStore(state => state.profile?.email_verified === true);

  useEffect(() => {
    if (!hydrated || !owner) return;
    let request: AbortController | undefined;

    const refresh = async () => {
      if (verified || !currentSession(owner)) return;
      request?.abort();
      const controller = new AbortController();
      request = controller;
      try {
        const { user, profile } = await authApi.getCurrentUser(controller);
        // Ani parametr ?verified=success, ani sygnał innej karty nie potwierdzają adresu.
        if (!controller.signal.aborted && user.id === owner && profile.email_verified === true && currentSession(owner)) {
          useAuthStore.getState().updateProfile({ email_verified: true });
        }
      } catch {
        // Zostaw blokadę zakupu. Następny powrót do karty ponowi odczyt.
      }
    };

    const onStorage = (event: StorageEvent) => {
      if (event.key !== 'auth-storage' && event.key !== null) return;
      if (!currentSession(owner)) {
        request?.abort();
        // Rotacja tokenów tego samego użytkownika nie powinna usuwać jego formularzy.
        if (event.newValue) void useAuthStore.persist.rehydrate();
        // Po wylogowaniu lub zmianie konta usuń także widok i pamięć poprzedniego konta.
        if (!currentSession(owner)) window.location.reload();
        return;
      }
      void refresh();
    };
    const onVisibilityChange = () => {
      if (!document.hidden) void refresh();
    };
    void refresh();
    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', refresh);
    window.addEventListener('pageshow', refresh);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      request?.abort();
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('pageshow', refresh);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [hydrated, owner, verified]);
}
