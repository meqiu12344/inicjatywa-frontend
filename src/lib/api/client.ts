import axios, { AxiosError, AxiosRequestConfig, AxiosResponse } from 'axios';
import { useAuthStore } from '@/stores/authStore';
import { getBackendUrl, getPublicApiBaseUrl } from '@/lib/env';

const isServer = typeof window === 'undefined';
const API_URL = isServer
  ? getBackendUrl()
  : getPublicApiBaseUrl();

if (typeof window !== 'undefined') {
  console.log('[API] Client-side initialization. API_URL:', API_URL);
}

// Flag to track if token refresh is in progress (prevents refresh spam)
let isRefreshing = false;
let refreshPromise: Promise<string> | null = null;
let refreshSubscribers: Array<{ resolve: (token: string) => void; reject: (error: any) => void }> = [];

const subscribeTokenRefresh = (resolve: (token: string) => void, reject: (error: any) => void) => {
  refreshSubscribers.push({ resolve, reject });
};

const onTokenRefreshed = (token: string) => {
  refreshSubscribers.forEach(({ resolve }) => resolve(token));
  refreshSubscribers = [];
};

const onTokenRefreshFailed = (error: any) => {
  refreshSubscribers.forEach(({ reject }) => reject(error));
  refreshSubscribers = [];
};

// Create axios instance
export const apiClient = axios.create({
  baseURL: API_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  withCredentials: true,
});

// Endpoints that don't need authorization header
const PUBLIC_ENDPOINTS = ['/auth/login/', '/auth/register/', '/auth/token/refresh/', '/tickets/gate/'];

const isPublicEndpointUrl = (url?: string) =>
  !!url && PUBLIC_ENDPOINTS.some((endpoint) => url.includes(endpoint));

const isTokenValid = (token: string) => {
  try {
    const payload = JSON.parse(atob(token.split('.')[1] || '')) as { exp?: number };
    if (!payload?.exp) return false;
    const now = Math.floor(Date.now() / 1000);
    return payload.exp > now + 10; // 10s buffer
  } catch {
    return false;
  }
};

// Request interceptor - add auth token & HTTP method override for Apache compatibility
apiClient.interceptors.request.use(
  (config) => {
    // Ensure URL starts with /api for local proxying if it's a relative path
    if (config.url && !config.url.startsWith('/api') && !config.url.startsWith('http')) {
      config.url = `/api${config.url.startsWith('/') ? '' : '/'}${config.url}`;
    }

    // Apache on shared hosting blocks PUT/PATCH/DELETE - tunnel via POST + header
    const method = config.method?.toUpperCase();
    if (method && ['PUT', 'PATCH', 'DELETE'].includes(method)) {
      config.headers['X-HTTP-Method-Override'] = method;
      config.method = 'post';
    }

    // Skip auth header for public endpoints (login, register, refresh)
    const isPublicEndpoint = isPublicEndpointUrl(config.url);

    // Get token from localStorage (client-side only)
    if (typeof window !== 'undefined' && !isPublicEndpoint) {
      const token = localStorage.getItem('access_token');
      if (token && isTokenValid(token)) {
        config.headers.Authorization = `Bearer ${token}`;
      } else if (token && !isTokenValid(token)) {
        localStorage.removeItem('access_token');
      }
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Response interceptor - handle errors
apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as AxiosRequestConfig & { _retry?: boolean };

    // Handle 401 - try to refresh token
    const isPublicEndpoint = isPublicEndpointUrl(originalRequest.url);
    if (error.response?.status === 401 && !originalRequest._retry && !isPublicEndpoint) {
      originalRequest._retry = true;

      // If a refresh is already in progress, wait for it instead of starting another
      if (isRefreshing && refreshPromise) {
        try {
          const token = await refreshPromise;
          if (originalRequest.headers) {
            originalRequest.headers.Authorization = `Bearer ${token}`;
          }
          return apiClient(originalRequest);
        } catch {
          return Promise.reject(error);
        }
      }

      isRefreshing = true;

      // Create a single refresh promise that all concurrent 401s will share
      refreshPromise = new Promise<string>(async (resolveRefresh, rejectRefresh) => {
        try {
          const refreshToken = localStorage.getItem('refresh_token');
          if (!refreshToken) {
            throw new Error('No refresh token');
          }
          const response = await axios.post(`${API_URL}/api/auth/token/refresh/`, {
            refresh: refreshToken,
          });

          // ROTATE_REFRESH_TOKENS is enabled on the backend, so the response also
          // returns a NEW refresh token and blacklists the old one. Persist both
          // tokens — and sync the auth store so a later reload's rehydration can't
          // overwrite them with the stale originals — otherwise the *second*
          // refresh would reuse a blacklisted token and force an unexpected logout.
          const { access, refresh: rotatedRefresh } = response.data;
          localStorage.setItem('access_token', access);
          if (rotatedRefresh) {
            localStorage.setItem('refresh_token', rotatedRefresh);
          }
          useAuthStore.getState().setTokens(access, rotatedRefresh);

          // Notify all queued requests with new token
          onTokenRefreshed(access);
          resolveRefresh(access);
        } catch (refreshError) {
          // Refresh failed - logout user and clear all auth state
          onTokenRefreshFailed(refreshError);
          useAuthStore.getState().logout();
          // Only redirect if we're not already on the login page
          if (typeof window !== 'undefined' && !window.location.pathname.includes('/logowanie')) {
            window.location.href = '/logowanie';
          }
          rejectRefresh(refreshError);
        } finally {
          isRefreshing = false;
          refreshPromise = null;
        }
      });

      try {
        const token = await refreshPromise;
        // Retry original request
        if (originalRequest.headers) {
          originalRequest.headers.Authorization = `Bearer ${token}`;
        }
        return apiClient(originalRequest);
      } catch {
        return Promise.reject(error);
      }
    }

    return Promise.reject(error);
  }
);

// Generic API response type
export interface ApiResponse<T> {
  data: T;
  message?: string;
}

// Paginated response type
export interface PaginatedResponse<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

// Error response type
export interface ApiError {
  message: string;
  errors?: Record<string, string[]>;
}

// Helper functions
export async function get<T>(url: string, config?: AxiosRequestConfig): Promise<T> {
  const response: AxiosResponse<T> = await apiClient.get(url, config);
  return response.data;
}

export async function post<T, D = unknown>(url: string, data?: D, config?: AxiosRequestConfig): Promise<T> {
  const response: AxiosResponse<T> = await apiClient.post(url, data, config);
  return response.data;
}

export async function put<T, D = unknown>(url: string, data?: D, config?: AxiosRequestConfig): Promise<T> {
  const response: AxiosResponse<T> = await apiClient.put(url, data, config);
  return response.data;
}

export async function patch<T, D = unknown>(url: string, data?: D, config?: AxiosRequestConfig): Promise<T> {
  const response: AxiosResponse<T> = await apiClient.patch(url, data, config);
  return response.data;
}

export async function del<T>(url: string, config?: AxiosRequestConfig): Promise<T> {
  const response: AxiosResponse<T> = await apiClient.delete(url, config);
  return response.data;
}

// Names of API fields → labels the user knows from the forms. A DRF field error like
// "To pole jest wymagane." means nothing without saying which field it is about.
const FIELD_LABELS: Record<string, string> = {
  title: 'Tytuł',
  description: 'Opis',
  short_description: 'Krótki opis',
  start_date: 'Data rozpoczęcia',
  end_date: 'Data zakończenia',
  location: 'Lokalizacja',
  city: 'Miejscowość',
  address: 'Adres',
  postal_code: 'Kod pocztowy',
  online_link: 'Link do transmisji',
  ticket_url: 'Link do biletów',
  ticket_price: 'Cena biletu',
  ticket_types: 'Bilety',
  participant_limit: 'Limit uczestników',
  max_participants: 'Limit uczestników',
  available_from: 'Sprzedaż biletów od',
  available_to: 'Sprzedaż biletów do',
  image: 'Plakat',
  tags: 'Tagi',
  categories: 'Kategorie',
  event_types: 'Rodzaj wydarzenia',
  audiences: 'Dla kogo',
  topics: 'Tematyka',
  resource_types: 'Zasoby',
  recurrence: 'Powtarzanie',
  recurrence_weekdays: 'Dni tygodnia',
  organizer_website: 'Strona organizatora',
  email: 'E-mail',
  password: 'Hasło',
  password_confirm: 'Powtórzone hasło',
  new_password: 'Nowe hasło',
  username: 'Nazwa użytkownika',
  first_name: 'Imię',
  last_name: 'Nazwisko',
  phone: 'Telefon',
  phone_number: 'Telefon',
  contact_phone: 'Telefon kontaktowy',
  organization_name: 'Nazwa organizacji',
  website: 'Strona internetowa',
  motivation: 'Motywacja',
  logo: 'Logo',
};

const NO_CONNECTION = 'Brak połączenia z serwerem. Sprawdź internet i spróbuj ponownie.';
const TOO_MANY_REQUESTS = 'Za dużo prób w krótkim czasie. Odczekaj chwilę i spróbuj ponownie.';
const SERVER_UNAVAILABLE = 'Serwer chwilowo nie odpowiada. Spróbuj ponownie za kilka minut.';

/** Collect DRF field errors (also nested: location.city, ticket_types[0].name) as readable sentences. */
function collectFieldMessages(value: unknown, label?: string): string[] {
  if (typeof value === 'string') {
    // Prefix with the field label unless the message already names the field.
    return [label && !value.toLowerCase().includes(label.toLowerCase()) ? `${label}: ${value}` : value];
  }
  if (Array.isArray(value)) return value.flatMap((item) => collectFieldMessages(item, label));
  if (value && typeof value === 'object') {
    return Object.entries(value).flatMap(([key, item]) =>
      collectFieldMessages(item, key === 'non_field_errors' ? label : FIELD_LABELS[key] ?? label));
  }
  return [];
}

// Error helper — turns any API/axios error into a sentence an ordinary user understands.
export function getErrorMessage(error: unknown, fallback?: string): string {
  if (axios.isAxiosError(error)) {
    if (error.code === 'ERR_CANCELED') return fallback ?? 'Przerwano.';
    const response = error.response;
    if (!response) return NO_CONNECTION; // offline, timeout, blocked request
    const { status, data } = response;
    if (data && typeof data === 'object' && !Array.isArray(data)) {
      // The API's own messages win — also on 5xx (e.g. 503 when the IK card cannot be rendered).
      for (const key of ['error', 'detail', 'message'] as const) {
        if (typeof data[key] === 'string' && data[key].trim()) return data[key];
      }
      const fieldMessages = collectFieldMessages(data);
      if (fieldMessages.length) return fieldMessages.join(' ');
    }
    // A plain-text or HTML body (Cloudflare, proxy, Django error page) is never shown to the user.
    if (status === 429) return TOO_MANY_REQUESTS;
    if (status >= 500) return SERVER_UNAVAILABLE;
    if (status === 401) return 'Zaloguj się, aby kontynuować.';
    if (status === 403) return 'Nie masz uprawnień do tej operacji.';
    if (status === 404) return 'Nie znaleziono — strona lub dane mogły zostać usunięte.';
  }
  return fallback ?? 'Coś poszło nie tak. Spróbuj ponownie.';
}
