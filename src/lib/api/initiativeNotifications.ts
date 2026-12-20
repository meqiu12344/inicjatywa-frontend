import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api/client';
import { useAuthStore } from '@/stores/authStore';
import {
  endpointHash, localPush, notificationsPath as path, pushSupport, subscribePush, type PushDevice,
} from '@/lib/initiativePush';

type Preferences = {
  email_enabled: boolean;
  email_available: boolean;
  email_verification_needed?: boolean;
  vapid_public_key: string;
  devices: PushDevice[];
};

async function readBrowser() {
  const support = pushSupport();
  if (support === 'home-screen' || support === 'unavailable') return { support, hash: null };
  const subscription = await localPush();
  return { support, hash: subscription ? await endpointHash(subscription) : null };
}

export function useNotificationSettings(owner: number) {
  const client = useQueryClient();
  const key = ['initiative-notifications', owner];
  const browserKey = [...key, 'browser'];

  // A concurrent login in another tab can change the token during the OS prompt.
  function checkOwner() {
    const { user, tokens, isAuthenticated } = useAuthStore.getState();
    const stored = localStorage.getItem('access_token');
    // The shared client removes expired access tokens before refreshing them.
    const refreshing = !stored && tokens?.refresh && tokens.refresh === localStorage.getItem('refresh_token');
    if (!isAuthenticated || user?.id !== owner || !tokens?.access
        || (!refreshing && tokens.access !== stored)) throw new Error('Session changed');
  }

  const settings = useQuery({
    queryKey: key,
    queryFn: async ({ signal }) => {
      checkOwner();
      const response = await apiClient.get<Preferences>(path, {
        signal, validateStatus: code => code === 200 || code === 404,
      });
      checkOwner();
      return response.status === 404 ? null : response.data;
    },
    retry: false, gcTime: 0,
  });

  const browser = useQuery({
    queryKey: browserKey, queryFn: readBrowser, enabled: !!settings.data, retry: false, gcTime: 0,
  });
  const current = settings.data?.devices.find(device => device.endpoint_hash === browser.data?.hash);

  async function store(data: Preferences) {
    await client.cancelQueries({ queryKey: key, exact: true });
    checkOwner();
    client.setQueryData(key, data);
  }

  async function requestVerification() {
    checkOwner();
    await apiClient.post('/auth/resend-verification/');
    checkOwner();
  }

  async function setEmail(enabled: boolean) {
    checkOwner();
    const response = await apiClient.patch<Preferences>(path, { email_enabled: enabled });
    await store(response.data);
  }

  async function enablePush(): Promise<NotificationPermission> {
    checkOwner();
    const prefs = settings.data;
    if (!prefs?.vapid_public_key) throw new Error('Push unavailable');
    // Keep this first await directly in the user gesture, including in Safari.
    const permission = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
    if (permission !== 'granted') return permission;
    checkOwner();
    const { subscription, created } = await subscribePush(prefs.vapid_public_key, prefs.devices, checkOwner);
    try {
      checkOwner();
      const json = subscription.toJSON();
      if (!json.endpoint || !json.keys?.auth || !json.keys?.p256dh) throw new Error('Incomplete subscription');
      const response = await apiClient.put<Preferences>(path + 'push/', json);
      await store(response.data);
    } catch (error) {
      if (created) await subscription.unsubscribe().catch(() => false);
      throw error;
    }
    return permission;
  }

  async function removeDevice(device: PushDevice) {
    checkOwner();
    const response = await apiClient.delete<Preferences>(path + 'push/' + device.id + '/');
    if (device.id === current?.id) {
      const sub = await localPush().catch(() => null);
      if (sub && await endpointHash(sub) === device.endpoint_hash) await sub.unsubscribe().catch(() => false);
    }
    await store(response.data);
  }

  return { settings, browser, current, requestVerification, setEmail, enablePush, removeDevice };
}
