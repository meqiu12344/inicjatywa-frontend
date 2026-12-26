'use client';

import { useQuery, useMutation, useQueryClient, useInfiniteQuery } from '@tanstack/react-query';
import { useAuth } from './useAuth';
import { useAuthStore } from '@/stores/authStore';
import toast from 'react-hot-toast';
import { eventsApi, categoriesApi, classificationApi, type CategorySlider } from '@/lib/api/events';
import { getErrorMessage } from '@/lib/api/client';
import type { Event, EventFilters, EventListItem, CreateEventData } from '@/types';

// Query keys
export const eventKeys = {
  all: ['events'] as const,
  lists: () => [...eventKeys.all, 'list'] as const,
  list: (filters?: EventFilters) => [...eventKeys.lists(), filters] as const,
  details: () => [...eventKeys.all, 'detail'] as const,
  detail: (id: string | number) => [...eventKeys.details(), id] as const,
  featured: () => [...eventKeys.all, 'featured'] as const,
  upcoming: () => [...eventKeys.all, 'upcoming'] as const,
  latest: () => [...eventKeys.all, 'latest'] as const,
  top10: () => [...eventKeys.all, 'top10'] as const,
  gold: () => [...eventKeys.all, 'gold'] as const,
  promoted: () => [...eventKeys.all, 'promoted'] as const,
  categorySliders: () => [...eventKeys.all, 'category-sliders'] as const,
  byCategory: (categoryId: number) => [...eventKeys.all, 'by-category', categoryId] as const,
  my: (filters?: EventFilters) => [...eventKeys.all, 'my', filters] as const,
};

export const categoryKeys = {
  all: ['categories'] as const,
  list: () => [...categoryKeys.all, 'list'] as const,
  detail: (id: number) => [...categoryKeys.all, 'detail', id] as const,
};

// Events hooks
export function useEvents(filters?: EventFilters) {
  return useQuery({
    queryKey: eventKeys.list(filters),
    queryFn: () => eventsApi.getEvents(filters),
  });
}

export function useInfiniteEvents(filters?: EventFilters) {
  return useInfiniteQuery({
    queryKey: eventKeys.list(filters),
    queryFn: ({ pageParam = 1 }) => eventsApi.getEvents({ ...filters, page: pageParam }),
    initialPageParam: 1,
    getNextPageParam: (lastPage, pages) => {
      if (lastPage.next) {
        return pages.length + 1;
      }
      return undefined;
    },
  });
}

export function useEvent(idOrSlug: string | number, initialData?: Event) {
  const user = useAuthStore(state => state.user);
  return useQuery({
    queryKey: [...eventKeys.detail(idOrSlug), user?.id ?? 'visitor'],
    queryFn: () => eventsApi.getEvent(idOrSlug),
    enabled: !!idOrSlug,
    initialData,
    // SSR ma dane publiczne; zalogowany Organizator pobiera też bieżący status i uwagi moderatora.
    staleTime: initialData && !user ? 5 * 60 * 1000 : 0,
  });
}

export function useFeaturedEvents() {
  return useQuery({
    queryKey: eventKeys.featured(),
    queryFn: eventsApi.getFeaturedEvents,
  });
}

export function useUpcomingEvents(limit?: number) {
  return useQuery({
    queryKey: eventKeys.upcoming(),
    queryFn: () => eventsApi.getUpcomingEvents(limit),
  });
}

// Nie ponawiaj świeżego odczytu serwera. Po minucie wróć po dane przy wejściu
// na stronę, odzyskaniu połączenia lub ponownym uaktywnieniu karty.
function homeSection<T>(items: T[] | null | undefined) {
  return { initialData: items ?? undefined, staleTime: 60_000, refetchOnWindowFocus: true };
}

export function useLatestEvents(limit?: number, initial?: EventListItem[] | null) {
  return useQuery({
    ...homeSection(initial),
    queryKey: [...eventKeys.latest(), limit],
    queryFn: () => eventsApi.getLatestEvents(limit),
  });
}

export function useTop10Events(initial?: EventListItem[] | null) {
  return useQuery({
    ...homeSection(initial),
    queryKey: eventKeys.top10(),
    queryFn: eventsApi.getTop10Events,
  });
}

export function useGoldEvents(initial?: EventListItem[] | null) {
  return useQuery({
    ...homeSection(initial),
    queryKey: eventKeys.gold(),
    queryFn: eventsApi.getGoldEvents,
  });
}

export function usePromotedEvents(initial?: EventListItem[] | null) {
  return useQuery({
    ...homeSection(initial),
    queryKey: eventKeys.promoted(),
    queryFn: eventsApi.getPromotedEvents,
  });
}

export function useRecommendedEvents() {
  const { isAuthenticated } = useAuth();

  // Check localStorage directly so the query starts immediately without
  // waiting for the Zustand store to rehydrate from localStorage.
  const hasToken =
    typeof window !== 'undefined' ? !!localStorage.getItem('access_token') : false;

  return useQuery({
    queryKey: [...eventKeys.all, 'recommended'] as const,
    queryFn: eventsApi.getRecommendedEvents,
    enabled: !!isAuthenticated || hasToken,
  });
}

export function useCategorySliders(initial?: CategorySlider[] | null) {
  return useQuery({
    ...homeSection(initial),
    queryKey: eventKeys.categorySliders(),
    queryFn: eventsApi.getCategorySliders,
  });
}

export function useEventsByCategory(categoryId: number, limit?: number) {
  return useQuery({
    queryKey: eventKeys.byCategory(categoryId),
    queryFn: () => eventsApi.getEventsByCategory(categoryId, limit),
    enabled: !!categoryId,
  });
}

export function useMyEvents(filters?: EventFilters) {
  return useQuery({
    queryKey: eventKeys.my(filters),
    queryFn: () => eventsApi.getMyEvents(filters),
  });
}

export function useCreateEvent() {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: (data: CreateEventData) => eventsApi.createEvent(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: eventKeys.all });
      toast.success('Wydarzenie zostało utworzone!');
    },
    onError: (error) => {
      toast.error(getErrorMessage(error));
    },
  });
}

export function useUpdateEvent() {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: ({ id, data }: { id: number; data: Partial<CreateEventData> }) =>
      eventsApi.updateEvent(id, data),
    onSuccess: (_, { id }) => {
      queryClient.invalidateQueries({ queryKey: eventKeys.detail(id) });
      queryClient.invalidateQueries({ queryKey: eventKeys.lists() });
      toast.success('Wydarzenie zostało zaktualizowane!');
    },
    onError: (error) => {
      toast.error(getErrorMessage(error));
    },
  });
}

export function useDeleteEvent() {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: (id: number) => eventsApi.deleteEvent(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: eventKeys.all });
      toast.success('Wydarzenie zostało usunięte');
    },
    onError: (error) => {
      toast.error(getErrorMessage(error));
    },
  });
}

export function useRegisterForEvent() {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: (eventId: number) => eventsApi.registerForEvent(eventId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: eventKeys.details() });
      toast.success('Zarejestrowano na wydarzenie!');
    },
    onError: (error) => {
      toast.error(getErrorMessage(error));
    },
  });
}

export function useCancelRegistration() {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: (eventId: number) => eventsApi.cancelRegistration(eventId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: eventKeys.details() });
      toast.success('Rejestracja anulowana');
    },
    onError: (error) => {
      toast.error(getErrorMessage(error));
    },
  });
}

// Słowniki nowego podziału (Rodzaj / Dla kogo / Tematyka / Zasoby)
export function useClassification() {
  return useQuery({
    queryKey: ['classification'],
    queryFn: classificationApi.getDimensions,
    staleTime: 5 * 60 * 1000,
  });
}

// Categories hooks
export function useCategories() {
  return useQuery({
    queryKey: categoryKeys.list(),
    queryFn: categoriesApi.getCategories,
    staleTime: 5 * 60 * 1000, // Categories don't change often
  });
}
