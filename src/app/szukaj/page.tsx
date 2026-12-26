import SearchPageClient from './SearchPageClient';
import { getBackendUrl } from '@/lib/env';
import { warsawToday } from '@/lib/eventCalendar';
import type { PaginatedResponse } from '@/lib/api/client';
import type { ClassificationDimension, EventListItem } from '@/types';
import { searchFiltersFromParams, searchFiltersKey, type SearchParameters } from '@/lib/searchFilters';

export const revalidate = 60;

async function fetchData<T>(path: string): Promise<T | null> {
  try {
    const response = await fetch(`${getBackendUrl()}/api${path}`, { next: { revalidate } });
    return response.ok ? (await response.json() as T) : null;
  } catch {
    return null;
  }
}

export const metadata = {
  title: 'Wyszukiwarka wydarzeń katolickich',
  description: 'Wybierz miasto, zakres dat i temat. Znajdź wydarzenia w okolicy, spotkania online lub inicjatywy ogólnopolskie.',
};

export default async function SearchPage({ searchParams }: { searchParams: Promise<SearchParameters> }) {
  const parameters = await searchParams;
  const initialResultsKey = searchFiltersKey(searchFiltersFromParams(parameters));
  const [initialResults, classification] = await Promise.all([
    fetchData<PaginatedResponse<EventListItem>>(`/events/?${initialResultsKey}`),
    fetchData<{ fields: ClassificationDimension[] }>('/classification/'),
  ]);

  return <SearchPageClient today={warsawToday()} initialResults={initialResults} initialResultsKey={initialResultsKey} initialClassification={classification?.fields ?? []} />;
}
