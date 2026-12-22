'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { ArrowRight, Clock, Map, MapPin, Search, Star, TrendingUp } from 'lucide-react';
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
  goldEvents: EventListItem[];
  promotedEvents: EventListItem[];
  latestEvents: EventListItem[];
  top10Events: EventListItem[];
  // Slidery po Rodzaju wydarzenia i siatki Rodzaj / Dla kogo (słowniki z liczbą aktualnych wydarzeń)
  categorySliders: CategorySlider[];
  classification: ClassificationDimension[];
}

function useHomePageData(data: HomePageData): HomePageData {
  const goldEvents = useGoldEvents();
  const promotedEvents = usePromotedEvents();
  const latestEvents = useLatestEvents(15);
  const top10Events = useTop10Events();
  const categorySliders = useCategorySliders();
  const classification = useQuery({ queryKey: ['classification'], queryFn: classificationApi.getDimensions, initialData: data.classification.length ? data.classification : undefined });

  useEffect(() => {
    if (data.goldEvents.length === 0) goldEvents.refetch();
    if (data.promotedEvents.length === 0) promotedEvents.refetch();
    if (data.latestEvents.length === 0) latestEvents.refetch();
    if (data.top10Events.length === 0) top10Events.refetch();
    if (data.categorySliders.length === 0) categorySliders.refetch();
    if (data.classification.length === 0) classification.refetch();
  }, []);

  return {
    goldEvents: data.goldEvents.length ? data.goldEvents : goldEvents.data || [],
    promotedEvents: data.promotedEvents.length ? data.promotedEvents : promotedEvents.data || [],
    latestEvents: data.latestEvents.length ? data.latestEvents : latestEvents.data || [],
    top10Events: data.top10Events.length ? data.top10Events : top10Events.data || [],
    categorySliders: data.categorySliders.length ? data.categorySliders : categorySliders.data || [],
    classification: data.classification.length ? data.classification : classification.data || [],
  };
}

function HeroSection() {
  const [cityInput, setCityInput] = useState('');
  const router = useRouter();

  const handleSearch = (event: React.FormEvent) => {
    event.preventDefault();
    router.push(cityInput.trim() ? `/szukaj?q=${encodeURIComponent(cityInput.trim())}` : '/szukaj');
  };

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
          <form onSubmit={handleSearch} className="pointer-events-auto flex flex-col sm:flex-row gap-3 max-w-xl">
            <div className="relative flex-1">
              <Search className="w-5 h-5 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input value={cityInput} onChange={(event) => setCityInput(event.target.value)} placeholder="Szukaj wydarzeń..." className="w-full pl-12 pr-4 py-3 bg-white/10 border border-white/20 text-white placeholder-slate-400 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-400 backdrop-blur-md shadow-2xl" />
            </div>
            <button type="submit" className="flex items-center justify-center gap-2 px-6 py-3 bg-primary-500 text-white font-semibold rounded-xl hover:bg-primary-600 transition-colors shadow-xl">
              Szukaj <ArrowRight className="w-5 h-5" />
            </button>
          </form>
          <a href="#okolica" className="pointer-events-auto mt-4 inline-flex items-center gap-2 min-h-11 rounded-lg text-sm font-semibold text-primary-100 hover:text-white hover:underline underline-offset-4">
            <MapPin className="h-4 w-4" aria-hidden /> Wydarzenia w okolicy
          </a>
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
