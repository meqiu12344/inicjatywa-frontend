'use client';

import { HomeSearch } from '@/components/events/HomeSearch';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { ArrowRight, Clock, Map, Star, TrendingUp } from 'lucide-react';
import { CategoryGrid, EventSlider, GoldBanner } from '@/components/events';
import AdBanner from '@/components/ads/AdBanner';
import PopupAd from '@/components/ads/PopupAd';
import { HomeDiscovery } from '@/components/initiative/HomeDiscovery';
import { useCategorySliders, useGoldEvents, useLatestEvents, usePromotedEvents, useTop10Events } from '@/hooks/useEvents';
import { useQuery } from '@tanstack/react-query';
import { classificationApi, type CategorySlider } from '@/lib/api/events';
import { searchHref } from '@/lib/classification';
import type { ClassificationDimension, EventListItem } from '@/types';
import { useRestoreListingScroll } from '@/lib/returnContext';

const HeroPolandMap = dynamic(() => import('@/components/layout/HeroPolandMap'), { ssr: false });

export interface HomePageData {
  goldEvents: EventListItem[] | null;
  promotedEvents: EventListItem[] | null;
  latestEvents: EventListItem[] | null;
  top10Events: EventListItem[] | null;
  // Slidery po Rodzaju wydarzenia i siatki Rodzaj / Dla kogo (słowniki z liczbą aktualnych wydarzeń)
  categorySliders: CategorySlider[] | null;
  classification: ClassificationDimension[] | null;
}

function useHomePageData(data: HomePageData) {
  const gold = useGoldEvents(data.goldEvents);
  const promoted = usePromotedEvents(data.promotedEvents);
  const latest = useLatestEvents(15, data.latestEvents);
  const top10 = useTop10Events(data.top10Events);
  const categories = useCategorySliders(data.categorySliders);
  const classification = useQuery({
    queryKey: ['classification'],
    queryFn: classificationApi.getDimensions,
    initialData: data.classification ?? undefined,
    staleTime: 60_000,
    refetchOnWindowFocus: true,
  });

  // Po odświeżeniu renderuj odpowiedź z pamięci zapytania, także gdy lista stała się pusta.
  return {
    goldEvents: gold.data ?? [],
    promotedEvents: promoted.data ?? [],
    latestEvents: latest.data ?? [],
    top10Events: top10.data ?? [],
    categorySliders: categories.data ?? [],
    classification: classification.data ?? [],
  };
}

function HeroSection() {
  return (
    <section className="relative bg-[#050B14] text-white overflow-hidden min-h-[90vh] lg:min-h-[min(90vh,calc(100vh-80px))] 2xl:min-h-[88vh] flex items-center">
      <PopupAd />
      <div className="absolute inset-x-0 bottom-0 z-0 h-[380px] lg:h-full"><HeroPolandMap /></div>
      <Link href="/mapa" prefetch={false} className="absolute bottom-6 left-1/2 -translate-x-1/2 lg:left-auto lg:right-8 lg:bottom-8 lg:translate-x-0 z-20 bg-[#050B14]/85 backdrop-blur-md px-4 py-2 rounded-full text-sm font-medium whitespace-nowrap text-white border border-white/20 inline-flex min-h-11 items-center gap-2 shadow-xl hover:bg-primary-800">
        <Map className="size-4 text-primary-300" aria-hidden /> Otwórz pełną mapę <ArrowRight className="size-4" aria-hidden />
      </Link>
      <div className="relative w-full max-w-7xl 2xl:max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 2xl:px-12 pt-12 pb-[368px] lg:py-20 z-10 pointer-events-none">
        <div className="max-w-3xl lg:max-w-[46vw] 2xl:max-w-3xl">
          <div className="inline-block mb-6 px-4 py-2 rounded-full border border-primary-500/30 bg-primary-900/30 backdrop-blur-md">
            <span className="text-sm font-medium tracking-wide text-primary-100">Odkrywaj świat katolickich wydarzeń</span>
          </div>
          <h1 className="font-display text-4xl sm:text-5xl lg:text-[4.65vw] lg:leading-none xl:text-6xl 2xl:text-7xl font-bold tracking-tight mb-6 drop-shadow-xl">
            Odkryj wydarzenia<span className="block text-primary-300">katolickie w Polsce</span>
          </h1>
          <p className="text-lg sm:text-xl 2xl:text-2xl text-slate-300 mb-8 max-w-2xl drop-shadow-md">
            Rekolekcje, pielgrzymki, spotkania modlitewne, koncerty i wiele więcej. Znajdź wydarzenia w swojej okolicy lub online.
          </p>
          <HomeSearch />
        </div>
      </div>
    </section>
  );
}

export default function HomePageContent({ data }: { data: HomePageData }) {
  const homePageData = useHomePageData(data);
  useRestoreListingScroll(true);

  return (
    <>
      <HeroSection />
      <div className="container-page">
        {homePageData.goldEvents.length > 0 && <div className="mt-10"><GoldBanner events={homePageData.goldEvents} /></div>}
        <AdBanner id="ad-banner-1" />
        <HomeDiscovery />
        <EventSlider title="Promowane wydarzenia" events={homePageData.promotedEvents} icon={<Star className="w-6 h-6 text-amber-500" />} viewAllLink="/szukaj?promoted=true" variant="promoted" />
        <EventSlider title="Najnowsze Wydarzenia" events={homePageData.latestEvents} icon={<Clock className="w-6 h-6 text-primary-600" />} viewAllLink="/szukaj?ordering=-created_at" />
        <EventSlider title="Top 10" events={homePageData.top10Events.slice(0, 10)} icon={<TrendingUp className="w-6 h-6 text-emerald-600" />} viewAllLink="/szukaj?ordering=-views_count" />
        <AdBanner id="ad-banner-2" />
        {homePageData.categorySliders.map((slider) => <EventSlider key={slider.value_slug} title={slider.title} events={slider.events} viewAllLink={searchHref('event_types', slider.value_slug)} />)}
        {homePageData.classification.filter(dimension => dimension.field === 'event_types' || dimension.field === 'audiences').map(dimension => (
          <CategoryGrid
            key={dimension.field}
            title={dimension.field === 'event_types' ? 'Rodzaje wydarzeń' : 'Dla kogo?'}
            field={dimension.field}
            values={dimension.values}
            initialVisibleCount={10}
          />
        ))}
        <div className="h-8" />
      </div>
    </>
  );
}
