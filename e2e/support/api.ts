import { APIRequestContext, expect } from '@playwright/test';

/**
 * Bezpośrednie wywołania API backendu E2E — do szybkiego przygotowania danych, które test
 * „posiada” (np. własne wydarzenie do moderacji), i do sprawdzania stanu po akcji w UI.
 * Interfejs testujemy przez przeglądarkę; API tylko ustawia scenę.
 */
export interface Credentials {
  email: string;
  password: string;
}

export interface CreatedEvent {
  id: number;
  slug: string;
  title: string;
  status: string;
}

export function uniqueSuffix(): string {
  return `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`;
}

export class BackendApi {
  private tokens = new Map<string, string>();

  constructor(readonly request: APIRequestContext) {}

  async token({ email, password }: Credentials): Promise<string> {
    const cached = this.tokens.get(email);
    if (cached) return cached;
    const response = await this.request.post('/api/auth/login/', { data: { email, password } });
    expect(response.status(), `logowanie API jako ${email}`).toBe(200);
    const access = (await response.json()).tokens.access as string;
    this.tokens.set(email, access);
    return access;
  }

  private async headers(as: Credentials) {
    return { Authorization: `Bearer ${await this.token(as)}` };
  }

  async get<T = any>(path: string, as?: Credentials): Promise<T> {
    const response = await this.request.get(path, { headers: as ? await this.headers(as) : {} });
    expect(response.ok(), `GET ${path} → ${response.status()}`).toBeTruthy();
    return response.json() as Promise<T>;
  }

  async post<T = any>(path: string, data: unknown, as?: Credentials): Promise<T> {
    const response = await this.request.post(path, { data, headers: as ? await this.headers(as) : {} });
    expect(response.ok(), `POST ${path} → ${response.status()}: ${await response.text()}`).toBeTruthy();
    return response.json() as Promise<T>;
  }

  /** Wydarzenie online należące do `as` (organizator) — status zależy od reguł moderacji backendu. */
  async createEvent(as: Credentials, overrides: Record<string, unknown> = {}): Promise<CreatedEvent> {
    const start = new Date(Date.now() + 25 * 24 * 3600 * 1000);
    start.setHours(18, 0, 0, 0);
    const end = new Date(start.getTime() + 2 * 3600 * 1000);
    const local = (date: Date) => {
      const pad = (n: number) => String(n).padStart(2, '0');
      return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
    };
    return this.post<CreatedEvent>('/api/events/', {
      title: `Wydarzenie testowe ${uniqueSuffix()}`,
      description: '<p>Opis wydarzenia przygotowanego przez test automatyczny E2E.</p>',
      start_date: local(start),
      end_date: local(end),
      location_type: 'online',
      online_link: 'https://example.com/transmisja',
      event_types: ['spotkanie'],
      event_type: 'free',
      ...overrides,
    }, as);
  }

  /** Moderacja jak w panelu admina: wydarzenie staje się publiczne. */
  async approveEvent(id: number, admin: Credentials): Promise<void> {
    await this.post(`/api/admin/pending-events/${id}/approve/`, {}, admin);
  }

  /** Wydarzenie należące do organizatora, już zatwierdzone (publiczne). */
  async createPublicEvent(owner: Credentials, admin: Credentials, overrides: Record<string, unknown> = {}): Promise<CreatedEvent> {
    const event = await this.createEvent(owner, overrides);
    await this.approveEvent(event.id, admin);
    return { ...event, status: 'public' };
  }

  async eventStatus(idOrSlug: number | string, as: Credentials): Promise<string> {
    return (await this.get<{ status: string }>(`/api/events/${idOrSlug}/`, as)).status;
  }

  /** Zakłada konto przez publiczne API (wysyła mail weryfikacyjny do skrzynki testowej). */
  async register(prefix = 'konto'): Promise<Credentials & { username: string }> {
    const suffix = uniqueSuffix();
    const account = {
      username: `${prefix}_${suffix}`,
      email: `${prefix}.${suffix}@e2e.test`,
      password: 'E2e-Haslo-2026!',
    };
    await this.post('/api/auth/register/', {
      ...account,
      password_confirm: account.password,
      first_name: 'Test',
      last_name: 'Automatyczny',
    });
    return account;
  }
}
