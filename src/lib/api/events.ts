import { get, post, patch, del, PaginatedResponse } from '@/lib/api/client';
import { readConsent } from '@/lib/consent';
import type {
  Event, EventListItem, EventFilters, CreateEventData, Category, ClassificationDimension, IkCardVariant,
} from '@/types';

const EVENTS_BASE = '/events';

// Build query string from filters
function buildQueryString(filters?: EventFilters): string {
  if (!filters) return '';
  
  const params = new URLSearchParams();
  
  Object.entries(filters).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      if (Array.isArray(value)) {
        value.forEach((v) => params.append(key, String(v)));
      } else {
        params.append(key, String(value));
      }
    }
  });
  
  const queryString = params.toString();
  return queryString ? `?${queryString}` : '';
}

export interface IkCardPreviewData {
  ik_card_variant: string;
  title?: string;
  start_date?: string;
  start_time_unknown?: boolean;
  end_date?: string | null;
  end_time_unknown?: boolean;
  is_permanent?: boolean;
  recurrence?: string;
  recurrence_weekdays?: number[];
  location_type?: string;
  location?: { address?: string; city?: string };
  categories?: number[];
  // Rodzaj wydarzenia (slugi) — to on stoi na Karcie IK.
  event_types?: string[];
  organizer?: string;
  // Edytowane wydarzenie — karta pokaże jego Organizatora.
  event?: number;
}

// Slider strony głównej — jeden Rodzaj wydarzenia; view_all to parametry API (np. event_types=rekolekcje).
export interface CategorySlider {
  field: 'event_types';
  value_id: number;
  value_slug: string;
  title: string;
  view_all: string;
  category_id: number | null;
  category_name: string;
  events: EventListItem[];
}

// Events API
export const eventsApi = {
  // List events (paginated)
  getEvents: async (filters?: EventFilters): Promise<PaginatedResponse<EventListItem>> => {
    return get<PaginatedResponse<EventListItem>>(`${EVENTS_BASE}/${buildQueryString(filters)}`);
  },
  
  // Get single event
  getEvent: async (idOrSlug: string | number): Promise<Event> => {
    return get<Event>(`${EVENTS_BASE}/${idOrSlug}/`);
  },
  
  // Get featured/promoted events
  getFeaturedEvents: async (): Promise<EventListItem[]> => {
    return get<EventListItem[]>(`${EVENTS_BASE}/featured/`);
  },
  
  // Get upcoming events
  getUpcomingEvents: async (limit = 10): Promise<EventListItem[]> => {
    return get<EventListItem[]>(`${EVENTS_BASE}/upcoming/?limit=${limit}`);
  },

  // Get latest events
  getLatestEvents: async (limit = 10): Promise<EventListItem[]> => {
    return get<EventListItem[]>(`${EVENTS_BASE}/latest/?limit=${limit}`);
  },

  // Get top 10 popular events
  getTop10Events: async (): Promise<EventListItem[]> => {
    return get<EventListItem[]>(`${EVENTS_BASE}/top10/`);
  },

  // Get gold promoted events
  getGoldEvents: async (): Promise<EventListItem[]> => {
    return get<EventListItem[]>(`${EVENTS_BASE}/gold/`);
  },

  // Get promoted events (all levels)
  getPromotedEvents: async (): Promise<EventListItem[]> => {
    return get<EventListItem[]>(`${EVENTS_BASE}/promoted/`);
  },

  // Get recommended events (personalized based on user interests)
  getRecommendedEvents: async (): Promise<{ events: EventListItem[]; has_preferences: boolean; categories?: string[]; message?: string }> => {
    return get<{ events: EventListItem[]; has_preferences: boolean; categories?: string[]; message?: string }>(`${EVENTS_BASE}/recommended/`);
  },

  getCities: async (q?: string): Promise<string[]> => {
    const qs = q ? `?q=${encodeURIComponent(q)}` : '';
    return get<string[]>(`${EVENTS_BASE}/cities/${qs}`);
  },

  getCityCoords: async (city: string): Promise<{ city: string; lat: number; lng: number }> => {
    return get<{ city: string; lat: number; lng: number }>(
      `${EVENTS_BASE}/city-coords/?city=${encodeURIComponent(city)}`
    );
  },

  // Get events by category (uses the list endpoint's category filter;
  // backend has no dedicated /by-category/ route, so we filter + slice client-side)
  getEventsByCategory: async (categoryId: number, limit = 10): Promise<EventListItem[]> => {
    const response = await get<PaginatedResponse<EventListItem>>(
      `${EVENTS_BASE}/?category=${categoryId}`
    );
    return response.results.slice(0, limit);
  },

  // Get category sliders data (categories with their events)
  getCategorySliders: async (): Promise<CategorySlider[]> => {
    return get<CategorySlider[]>(`${EVENTS_BASE}/category-sliders/`);
  },
  
  // Get user's events
  getMyEvents: async (filters?: EventFilters): Promise<PaginatedResponse<EventListItem>> => {
    return get<PaginatedResponse<EventListItem>>(`${EVENTS_BASE}/my/${buildQueryString(filters)}`);
  },

  // Panel filtruje i stronicuje lokalnie, więc musi otrzymać całą listę Organizatora.
  getAllMyEvents: async (): Promise<EventListItem[]> => {
    const events: EventListItem[] = [];
    let page = 1;
    let hasNext = true;
    while (hasNext) {
      const response = await eventsApi.getMyEvents({ page, page_size: 100 });
      events.push(...response.results);
      hasNext = Boolean(response.next);
      page += 1;
    }
    return events;
  },
  
  // Create event
  createEvent: async (data: CreateEventData): Promise<Event> => {
    return post<Event>(`${EVENTS_BASE}/`, data);
  },
  
  // Update event (partial)
  updateEvent: async (id: number, data: Partial<CreateEventData>, image?: File): Promise<Event> => {
    if (image) {
      const formData = new FormData();
      formData.append('event_data', JSON.stringify(data));
      formData.append('image', image);
      return patch<Event>(`${EVENTS_BASE}/${id}/`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
    }
    return patch<Event>(`${EVENTS_BASE}/${id}/`, data);
  },
  
  // Delete event
  deleteEvent: async (id: number): Promise<void> => {
    return del<void>(`${EVENTS_BASE}/${id}/`);
  },
  
  // Biblioteka gotowych Kart IK (wybór po ID)
  getIkCards: async (): Promise<{ default: string; variants: IkCardVariant[] }> => {
    return get<{ default: string; variants: IkCardVariant[] }>(`${EVENTS_BASE}/ik-cards/`);
  },

  // Podgląd Karty IK z danych formularza (PNG z tego samego renderera, który zapisze kartę)
  previewIkCard: async (data: IkCardPreviewData): Promise<Blob> => {
    return post<Blob>(`${EVENTS_BASE}/ik-card-preview/`, data, { responseType: 'blob' });
  },

  // Upload event image
  uploadImage: async (id: number, file: File): Promise<{ image: string }> => {
    const formData = new FormData();
    formData.append('image', file);
    
    return post<{ image: string }>(`${EVENTS_BASE}/${id}/upload-image/`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
  },
  
  // Register for event
  registerForEvent: async (eventId: number): Promise<{ message: string }> => {
    const config = readConsent()?.analytics ? { headers: { 'X-IK-Analytics': '1' } } : undefined;
    return post<{ message: string }>(`${EVENTS_BASE}/${eventId}/register/`, undefined, config);
  },
  
  // Cancel registration
  cancelRegistration: async (eventId: number): Promise<{ message: string }> => {
    return del<{ message: string }>(`${EVENTS_BASE}/${eventId}/register/`);
  },
  
  // Get registrations for an event (organizer only)
  getEventRegistrations: async (eventId: number): Promise<PaginatedResponse<unknown>> => {
    return get<PaginatedResponse<unknown>>(`${EVENTS_BASE}/${eventId}/registrations/`);
  },

  // Change event status
  changeStatus: async (eventId: number, status: string): Promise<{ message: string; old_status: string; new_status: string }> => {
    return post<{ message: string; old_status: string; new_status: string }>(`${EVENTS_BASE}/${eventId}/change-status/`, { status });
  },

  // Report an error in event
  reportError: async (eventId: number, data: { error_type: string; description: string; reporter_email?: string }): Promise<{ message: string }> => {
    return post<{ message: string }>(`${EVENTS_BASE}/${eventId}/report-error/`, data);
  },

  // Get promotion plans
  getPromotionPlans: async (eventId: number): Promise<unknown> => {
    return get(`${EVENTS_BASE}/${eventId}/promote/`);
  },

  // Create promotion checkout
  createPromotion: async (eventId: number, level: string): Promise<{ checkout_url: string; promotion_id: number }> => {
    return post<{ checkout_url: string; promotion_id: number }>(`${EVENTS_BASE}/${eventId}/promote/`, { level });
  },

  // Get promotion stats
  getPromotionStats: async (eventId: number): Promise<unknown> => {
    return get(`${EVENTS_BASE}/${eventId}/promotion-stats/`);
  },

  // Record impressions for promoted events (fire-and-forget)
  recordImpressions: (promotionIds: number[]): void => {
    if (!promotionIds.length || !readConsent()?.analytics) return;
    post(`${EVENTS_BASE}/record-impression/`, { promotion_ids: promotionIds }, {
      headers: { 'X-IK-Analytics': '1' },
    }).catch(() => {});
  },

  // Record a click on a promoted event (fire-and-forget)
  recordClick: (promotionId: number): void => {
    if (!readConsent()?.analytics) return;
    post(`${EVENTS_BASE}/record-click/`, { promotion_id: promotionId }, {
      headers: { 'X-IK-Analytics': '1' },
    }).catch(() => {});
  },

  // Update registration (attendance/status)
  updateRegistration: async (eventId: number, registrationId: number, data: { attended?: boolean; status?: string }): Promise<unknown> => {
    return post(`${EVENTS_BASE}/${eventId}/registrations/${registrationId}/`, data, { method: 'PATCH' } as any);
  },

  // Delete registration
  deleteRegistration: async (eventId: number, registrationId: number): Promise<void> => {
    return del<void>(`${EVENTS_BASE}/${eventId}/registrations/${registrationId}/`);
  },
};

// Słowniki nowego podziału: Rodzaj / Dla kogo / Tematyka / Zasoby katolickie
export const classificationApi = {
  getDimensions: async (): Promise<ClassificationDimension[]> => {
    const data = await get<{ fields: ClassificationDimension[] }>('/classification/');
    return data.fields;
  },
};

// Stare kategorie (archiwum — nowe ekrany używają classificationApi)
export const categoriesApi = {
  getCategories: async (): Promise<Category[]> => {
    return get<Category[]>('/categories/');
  },
  
  getCategory: async (id: number): Promise<Category> => {
    return get<Category>(`/categories/${id}/`);
  },
};
