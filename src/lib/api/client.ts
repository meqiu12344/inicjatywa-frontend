import axios, { AxiosError, AxiosRequestConfig, AxiosResponse } from 'axios';
import { useAuthStore } from '@/stores/authStore';
import { expiredLoginHref } from '@/lib/auth/returnPath';
import { getBackendUrl, getPublicApiBaseUrl } from '@/lib/env';
import { readConsent } from '@/lib/consent';

const isServer = typeof window === 'undefined';
const API_URL = isServer
  ? getBackendUrl()
  : getPublicApiBaseUrl();

if (typeof window !== 'undefined') {
  console.log('[API] Client-side initialization. API_URL:', API_URL);
}

type SessionRequest = AxiosRequestConfig & { _retry?: boolean; _userId?: number | null };
let refreshPromise: Promise<string> | null = null;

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
    // Po odświeżeniu sesji Axios może ponowić żądanie już po wycofaniu zgody.
    // Zapis na wydarzenie nadal musi działać, ale bez rejestracji statystyki.
    if (config.headers['X-IK-Analytics'] === '1' && !readConsent()?.analytics) {
      if (method === 'POST' && /^\/api\/events\/\d+\/register\/$/.test(config.url ?? '')) {
        delete config.headers['X-IK-Analytics'];
      } else {
        throw new axios.CanceledError('Wycofano zgodę na pomiar.');
      }
    }
    if (method && ['PUT', 'PATCH', 'DELETE'].includes(method)) {
      config.headers['X-HTTP-Method-Override'] = method;
      config.method = 'post';
    }

    // Skip auth header for public endpoints (login, register, refresh)
    const isPublicEndpoint = isPublicEndpointUrl(config.url);

    // Get token from localStorage (client-side only)
    if (typeof window !== 'undefined' && !isPublicEndpoint) {
      (config as SessionRequest)._userId = useAuthStore.getState().user?.id ?? null;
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

function expireSession() {
  const destination = expiredLoginHref(window.location);
  useAuthStore.getState().logout();
  if (destination) window.location.replace(destination);
}

async function refreshAccess(): Promise<string> {
  const refresh = localStorage.getItem('refresh_token');
  if (!refresh) {
    expireSession();
    throw new Error('No refresh token');
  }

  let response;
  try {
    response = await axios.post(`${API_URL}/api/auth/token/refresh/`, { refresh });
  } catch (error) {
    // Network interruptions and temporary service errors allow a retry in place.
    const status = axios.isAxiosError(error) ? error.response?.status : undefined;
    if ((status === 400 || status === 401 || status === 403)
      && localStorage.getItem('refresh_token') === refresh) expireSession();
    throw error;
  }

  // Never restore a logged-out session or replace an account selected in another tab.
  if (localStorage.getItem('refresh_token') !== refresh) throw new Error('Session changed');
  const { access, refresh: rotated } = response.data;
  if (typeof access !== 'string' || !access) throw new Error('Invalid refresh response');
  // setTokens keeps both rotated tokens in the persisted store and localStorage.
  useAuthStore.getState().setTokens(access, rotated);
  return access;
}

apiClient.interceptors.response.use(
  response => response,
  async (error: AxiosError) => {
    const request = error.config as SessionRequest | undefined;
    if (typeof window === 'undefined' || error.response?.status !== 401 || !request ||
      request.signal?.aborted || isPublicEndpointUrl(request.url)) throw error;

    const sameAccount = () => request._userId === (useAuthStore.getState().user?.id ?? null);
    if (!sameAccount()) throw error;
    if (request._retry) {
      const current = localStorage.getItem('access_token');
      if (current && request.headers?.Authorization === `Bearer ${current}`) expireSession();
      throw error;
    }

    // One refresh per tab, even if several requests fail at the same time.
    request._retry = true;
    refreshPromise ??= refreshAccess().finally(() => { refreshPromise = null; });
    let token;
    try {
      token = await refreshPromise;
    } catch {
      throw error;
    }
    if (request.signal?.aborted || !sameAccount() || localStorage.getItem('access_token') !== token) throw error;
    if (request.headers) request.headers.Authorization = `Bearer ${token}`;
    return apiClient(request);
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
  required_document: 'Rodzaj dokumentu',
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
