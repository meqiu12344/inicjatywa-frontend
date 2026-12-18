import { readFileSync } from 'node:fs';
import path from 'node:path';
import { E2E } from './env';

/** Kształt pliku seed.json zapisywanego przez `manage.py seed_e2e` (EventService/management/commands). */
export interface SeedAccount {
  id: number;
  username: string;
  email: string;
  password: string;
  firstName: string;
  lastName: string;
}

export interface SeedEvent {
  id: number;
  slug: string;
  title: string;
  status: string;
}

export interface Seed {
  password: string;
  users: Record<'user' | 'organizer' | 'admin' | 'unverified', SeedAccount>;
  organizer: { name: string; slug: string };
  events: Record<string, SeedEvent> & Record<
    'retreat' | 'concert' | 'webinar' | 'pilgrimage' | 'past' | 'pending' | 'hidden' | 'tickets',
    SeedEvent
  >;
  /** Opłacone zamówienie użytkownika `user` na wydarzenie `events.tickets`. */
  tickets: { typeName: string; price: string; orderNumber: string; ticketCode: string };
  /** Opłacona darowizna (strona /dotacje/dziekujemy). */
  donation: { id: number; sessionId: string; amount: string };
  newsletter: {
    subscriberEmail: string;
    subscriberToken: string;
    archiveId: number;
    archiveTitle: string;
  };
}

let cached: Seed | null = null;

export function loadSeed(): Seed {
  if (!E2E.isLocal) {
    throw new Error('Dane seed są dostępne tylko na lokalnym stacku E2E (bez E2E_BASE_URL).');
  }
  if (!cached) {
    cached = JSON.parse(readFileSync(path.join(E2E.runDir, 'seed.json'), 'utf-8')) as Seed;
  }
  return cached;
}
