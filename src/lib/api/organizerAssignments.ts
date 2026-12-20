import { get, post } from './client';

export type AssignmentFilter = 'unassigned' | 'suggested' | 'assigned' | 'all';

export type AssignmentProfile = {
  id: number;
  name: string;
  slug: string | null;
  website: string;
  verified: boolean;
  active: boolean;
};

export type AssignmentEvent = {
  id: number;
  title: string;
  slug: string;
  start_date: string | null;
  status: string;
  organizer: string;
  organizer_website: string;
  city: string;
  owner_profile: AssignmentProfile | null;
  assigned: AssignmentProfile | null;
  revision: number;
  suggestions: (AssignmentProfile & { reasons: string[] })[];
  history?: { from_name: string; to_name: string; at: string }[];
};

export type AssignmentFilters = {
  status: AssignmentFilter;
  search: string;
  page: number;
  event_id?: number;
};

type Page<T> = { count: number; pages: number; page: number; results: T[] };
const root = '/admin/organizer-assignments/';

export const organizerAssignments = {
  events: (params: AssignmentFilters, signal: AbortSignal) =>
    get<Page<AssignmentEvent>>(root, { params, signal }),
  profiles: (search: string, page: number, signal: AbortSignal) =>
    get<Page<AssignmentProfile>>(root + 'profiles/', { params: { search, page }, signal }),
  save: ({ id, revision, organizerId }: { id: number; revision: number; organizerId: number | null }) =>
    post<AssignmentEvent>(root + id + '/', { organizer_id: organizerId, revision }),
};
