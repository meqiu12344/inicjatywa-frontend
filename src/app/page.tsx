import HomePageContent, { type HomePageData } from './HomePageContent';
import { getBackendUrl } from '@/lib/env';
import type { ClassificationDimension, EventListItem } from '@/types';

export const revalidate = 60;

const EMPTY_HOME_PAGE_DATA: HomePageData = {
  goldEvents: [],
  promotedEvents: [],
  latestEvents: [],
  top10Events: [],
  categorySliders: [],
  classification: [],
};

async function fetchPublicData<T>(path: string): Promise<T | null> {
  try {
    const response = await fetch(`${getBackendUrl()}/api${path}`, {
      next: { revalidate },
    });

    // Await obejmuje też błąd parsowania np. strony HTML zwróconej przez hosting.
    // Puste sekcje pobierze ponownie HomePageContent po załadowaniu w przeglądarce.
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
    fetchPublicData<HomePageData['categorySliders']>('/events/category-sliders/'),
    fetchPublicData<{ fields: ClassificationDimension[] }>('/classification/'),
  ]);

  return {
    goldEvents: goldEvents ?? EMPTY_HOME_PAGE_DATA.goldEvents,
    promotedEvents: promotedEvents ?? EMPTY_HOME_PAGE_DATA.promotedEvents,
    latestEvents: latestEvents ?? EMPTY_HOME_PAGE_DATA.latestEvents,
    top10Events: top10Events ?? EMPTY_HOME_PAGE_DATA.top10Events,
    categorySliders: categorySliders ?? EMPTY_HOME_PAGE_DATA.categorySliders,
    classification: classification?.fields ?? EMPTY_HOME_PAGE_DATA.classification,
  };
}

export default async function HomePage() {
  const data = await getHomePageData();

  return <HomePageContent data={data} />;
}
