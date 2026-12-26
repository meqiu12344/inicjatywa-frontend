import HomePageContent, { type HomePageData } from './HomePageContent';
import { getBackendUrl } from '@/lib/env';
import type { ClassificationDimension, EventListItem } from '@/types';

export const revalidate = 60;

export const metadata = {
  title: 'Wydarzenia katolickie w Polsce',
  description: 'Znajdź rekolekcje, pielgrzymki i koncerty. Zobacz, co dzieje się w Twojej okolicy i w całej Polsce.',
  alternates: { canonical: '/' },
};

async function fetchPublicData<T>(path: string): Promise<T | null> {
  try {
    const response = await fetch(`${getBackendUrl()}/api${path}`, {
      next: { revalidate },
    });

    return response.ok ? (await response.json() as T) : null;
  } catch {
    return null;
  }
}

async function getHomePageData(): Promise<HomePageData> {
  const [goldEvents, promotedEvents, latestEvents, top10Events, categorySliders, classification] = await Promise.all([
    fetchPublicData<EventListItem[]>('/events/gold/'),
    fetchPublicData<EventListItem[]>('/events/promoted/'),
    fetchPublicData<EventListItem[]>('/events/latest/?limit=15'),
    fetchPublicData<EventListItem[]>('/events/top10/'),
    fetchPublicData<NonNullable<HomePageData['categorySliders']>>('/events/category-sliders/'),
    fetchPublicData<{ fields: ClassificationDimension[] }>('/classification/'),
  ]);

  return {
    // [] oznacza poprawną, pustą sekcję. Tylko brak odpowiedzi wymaga pobrania po hydracji.
    goldEvents: Array.isArray(goldEvents) ? goldEvents : null,
    promotedEvents: Array.isArray(promotedEvents) ? promotedEvents : null,
    latestEvents: Array.isArray(latestEvents) ? latestEvents : null,
    top10Events: Array.isArray(top10Events) ? top10Events : null,
    categorySliders: Array.isArray(categorySliders) ? categorySliders : null,
    classification: Array.isArray(classification?.fields) ? classification.fields : null,
  };
}

export default async function HomePage() {
  const data = await getHomePageData();

  return <HomePageContent data={data} />;
}
