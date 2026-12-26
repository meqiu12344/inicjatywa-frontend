'use client';

import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { 
  Building2, Search, Calendar, Star, Users,
  ChevronDown, ChevronLeft, ChevronRight, Grid, List,
  Crown, Medal, Award, BadgeCheck, ArrowUpDown, CalendarClock, Info
} from 'lucide-react';
import Link from 'next/link';
import Image from 'next/image';
import { apiClient } from '@/lib/api/client';
import { UpcomingDate } from './UpcomingDate';
import { EVENT_FORMS, ORGANIZER_FORMS, pluralPl } from '@/lib/utils/polish';

interface Organizer {
  id: number;
  name: string;
  slug: string | null;
  logo: string | null;
  description: string | null;
  verified: boolean;
  events_count: number;
  upcoming_count: number;
  next_upcoming_date?: string | null;
  average_rating: number | null;
  ratings_count: number;
  ranking_position: number | null;
  ranking_points: number | null;
  is_platform_account: boolean;
  created_at: string;
}

export interface OrganizersResponse {
  count: number;
  next: string | null;
  previous: string | null;
  results: Organizer[];
}

const orderings = {
  ranking: 'ranking',
  events: '-events_count',
  rating: '-average_rating',
  newest: '-created_at',
} as const;
type SortOption = keyof typeof orderings;
const activities = [
  { value: 'events', label: 'Z wydarzeniami', icon: Calendar },
  { value: 'upcoming', label: 'Nadchodzące', icon: CalendarClock },
  { value: 'all', label: 'Wszyscy', icon: Users },
] as const;
type Activity = typeof activities[number]['value'];
type Filters = { search: string; sortBy: SortOption; activity: Activity; currentPage: number };
const firstPage: Filters = { search: '', sortBy: 'ranking', activity: 'events', currentPage: 1 };
const pageSize = 12;
const ratingFormat = new Intl.NumberFormat('pl-PL', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const pointsFormat = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 2 });

function RankingRules() {
  return (
    <details data-ranking-rules="" className="group mt-2 text-sm text-gray-600">
      <summary className="inline-flex cursor-pointer items-center gap-2 min-h-10 rounded-lg font-semibold text-primary-700 hover:text-primary-800">
        <Info size={16} aria-hidden /> Jak liczymy ranking?
        <ChevronDown size={16} aria-hidden className="group-open:rotate-180 transition-transform" />
      </summary>
      <div className="mt-1 p-4 sm:p-5 rounded-2xl bg-white border border-gray-200 leading-relaxed">
        <p>Organizator może zdobyć <strong>100 pkt</strong>. Wyszukiwanie i filtry nie zmieniają jego miejsca w rankingu.</p>
        <dl className="grid gap-3 md:grid-cols-3 my-4">
          <div className="bg-gray-50 rounded-xl p-4">
            <dt className="font-semibold text-gray-900">Wydarzenia · do 40 pkt</dt>
            <dd className="mt-1">Każde widoczne wydarzenie publiczne daje 4 pkt. Liczą się też zakończone wydarzenia, jeśli nadal są publiczne.</dd>
          </div>
          <div className="bg-gray-50 rounded-xl p-4">
            <dt className="font-semibold text-gray-900">Nadchodzące terminy · do 30 pkt</dt>
            <dd className="mt-1">Dodajemy 10 pkt za każde z tych wydarzeń z nadchodzącym terminem. Cykl liczymy raz, nawet jeśli ma kilka terminów.</dd>
          </div>
          <div className="bg-gray-50 rounded-xl p-4">
            <dt className="font-semibold text-gray-900">Opinie · do 30 pkt</dt>
            <dd className="mt-1">Średnia ocen ÷ 5 × 3 × liczba opinii (do 10). Jedna ocena 5/5 daje 3 pkt. Od 10 opinii o punktach decyduje średnia.</dd>
          </div>
        </dl>
        <p>Przy remisie wyżej jest organizator z większą liczbą nadchodzących wydarzeń. Następnie porównujemy liczbę opinii i liczbę wszystkich wydarzeń. Jeśli nadal jest remis, decyduje kolejność alfabetyczna nazw.</p>
        <p className="mt-2">Poza rankingiem są profile bez publicznych wydarzeń oraz konta oznaczone jako konta portalu.</p>
      </div>
    </details>
  );
}

function EventCounts({ organizer }: { organizer: Organizer }) {
  return (
    <div className="flex items-center flex-wrap gap-2 text-sm text-gray-600">
      <span className="inline-flex items-center gap-1">
        <Calendar size={15} aria-hidden />
        <span className="font-semibold">{organizer.events_count}</span> {pluralPl(organizer.events_count, EVENT_FORMS)}
      </span>
      <span data-upcoming-count={organizer.upcoming_count}
        className={`text-xs rounded-lg px-2 py-1 ${organizer.upcoming_count ? 'text-emerald-800 bg-emerald-50' : 'bg-gray-50 text-gray-600'}`}>
        Nadchodzące <strong>{organizer.upcoming_count}</strong>
      </span>
      {organizer.next_upcoming_date && <UpcomingDate day={organizer.next_upcoming_date} />}
    </div>
  );
}

export default function OrganizersListPage({ initialData }: { initialData?: OrganizersResponse }) {
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  // Only the original default view can use the server snapshot. Returning
  // to page one after navigating must not restore a previous ranking.
  const [filters, setFilters] = useState<Filters | null>(null);
  const { currentPage, search, sortBy, activity } = filters ?? firstPage;
  const trimmed = searchQuery.trim();
  const waitingForSearch = search !== trimmed;

  useEffect(() => {
    if (!waitingForSearch) return;
    const timeout = window.setTimeout(() => {
      setFilters({ search: trimmed, sortBy, activity, currentPage: 1 });
    }, 300);
    return () => window.clearTimeout(timeout);
  }, [waitingForSearch, trimmed, sortBy, activity]);

  const { data, isPending, isFetching, isFetchedAfterMount, isError, refetch } = useQuery<OrganizersResponse>({
    queryKey: ['organizers', search, sortBy, activity, currentPage],
    enabled: !waitingForSearch,
    queryFn: async ({ signal }) => {
      const params = {
        ordering: orderings[sortBy],
        activity,
        page_size: pageSize,
        page: currentPage,
        search: search || undefined,
      };
      return (await apiClient.get<OrganizersResponse>('/organizers/', { params, signal })).data;
    },
    initialData: filters === null ? initialData : undefined,
    // Avoid a second request immediately after SSR. Returning from a review
    // or to a previously cached visit should refresh the ranking.
    refetchOnMount: query => query.state.isInvalidated || query.state.data !== initialData,
    refetchOnWindowFocus: true,
    staleTime: 0,
    retry: false,
  });

  const isLoading = waitingForSearch || isPending || (isFetching && (!isFetchedAfterMount || isError));
  const organizers = data?.results ?? [];
  const totalCount = data?.count ?? 0;
  const totalPages = Math.ceil(totalCount / pageSize);
  const goToPage = (page: number) => setFilters({ search, sortBy, activity, currentPage: page });
  const changeActivity = (next: Activity) => setFilters({ search, sortBy, activity: next, currentPage: 1 });

  const hasValidSlug = (slug: string | null) => {
    return typeof slug === 'string' && slug.trim().length > 0;
  };

  const getRankingBadge = (organizer: Organizer) => {
    if (sortBy !== 'ranking') return null;
    const { ranking_position: position, ranking_points: points, is_platform_account: platform } = organizer;
    if (platform || position == null || !Number.isInteger(position) || position < 1) {
      return (
        <span data-ranking-status={platform ? 'platform' : 'unranked'}
          className="inline-flex px-2 py-1 rounded-lg bg-gray-100 text-gray-600 text-xs font-medium">
          {platform ? 'Konto portalu' : 'Poza rankingiem'}
        </span>
      );
    }
    const Icon = position === 1 ? Crown : position === 2 ? Medal : position === 3 ? Award : null;
    const colors = position === 1 ? 'bg-amber-300 text-amber-950'
      : position === 2 ? 'bg-gray-300 text-gray-800'
      : position === 3 ? 'bg-amber-700 text-white'
      : 'bg-gray-100 text-gray-600';

    return (
      <span className="inline-flex flex-wrap items-center gap-2 text-xs font-semibold">
        <span data-ranking-position={position} title={`Miejsce w rankingu: ${position}`}
          className={`inline-flex shrink-0 items-center gap-1 px-2 py-1 rounded-full font-bold ${colors}`}>
          {Icon && <Icon aria-hidden className="w-3.5 h-3.5" />}
          #{position}
        </span>
        {points != null && Number.isFinite(points) && (
          <span data-ranking-points={points} className="text-primary-700">{pointsFormat.format(points)} pkt</span>
        )}
      </span>
    );
  };

  const renderStars = (rating: number | null, count: number) => {
    if (!count || rating == null || !Number.isFinite(rating)) {
      return <span className="text-sm text-gray-500">Brak opinii</span>;
    }
    return (
      <div className="flex flex-wrap items-center gap-1.5 text-sm text-gray-600">
        <div className="flex items-center" aria-hidden>
          {[0, 1, 2, 3, 4].map(i => (
            <span className="relative" key={i}>
              <Star className="w-4 h-4 text-gray-300" />
              <span className="absolute inset-y-0 left-0 overflow-hidden"
                style={{ width: Math.min(1, Math.max(0, rating - i)) * 100 + '%' }}>
                <Star className="w-4 h-4 max-w-none text-amber-400 fill-amber-400" />
              </span>
            </span>
          ))}
        </div>
        <span className="font-semibold">{ratingFormat.format(rating)}</span>
        <span className="sr-only">na 5</span>
        <span aria-hidden>·</span>
        <span>{count} {pluralPl(count, ['opinia', 'opinie', 'opinii'])}</span>
      </div>
    );
  };

  // Truncate description
  const truncateDescription = (text: string | null, maxLength: number = 100) => {
    if (!text) return 'Brak opisu';
    if (text.length <= maxLength) return text;
    return text.slice(0, maxLength).trim() + '...';
  };

  const handleSortChange = (next: SortOption) => {
    setFilters({ sortBy: next, search, activity, currentPage: 1 });
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-gray-50 to-white py-8">
      <div className="container mx-auto px-4 max-w-7xl">
        {/* Header */}
        <div className="mb-5">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 shrink-0 bg-primary-100 rounded-xl flex items-center justify-center">
              <Users className="w-5 h-5 text-primary-600" aria-hidden />
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold text-gray-900">Organizatorzy wydarzeń</h1>
          </div>
          <p className="text-gray-600">
            Poznaj organizatorów katolickich wydarzeń. Sprawdź ich oceny i nadchodzące terminy.
          </p>
          <RankingRules />
        </div>

        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-3 sm:p-4 mb-6">
          <div className="flex flex-col md:flex-row gap-3">
            <div className="flex-1 min-w-0 relative">
              <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Szukaj po nazwie lub opisie"
                placeholder="Szukaj po nazwie lub opisie"
                className="w-full pl-10 pr-2 py-3 bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
              />
            </div>
            <div className="relative max-w-full">
              <ArrowUpDown aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <select
                aria-label="Sortuj organizatorów"
                value={sortBy}
                onChange={(e) => handleSortChange(e.target.value as SortOption)}
                className="w-full pl-9 pr-8 py-3 bg-gray-50 border border-gray-200 rounded-xl appearance-none focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent cursor-pointer"
              >
                <option value="ranking">Według miejsca w rankingu</option>
                <option value="events">Według liczby wydarzeń</option>
                <option value="rating">Według oceny</option>
                <option value="newest">Najnowsi</option>
              </select>
              <ChevronDown aria-hidden className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            </div>
          </div>

          <div className="flex flex-col lg:flex-row lg:items-center gap-3 lg:gap-6 mt-3">
            <div role="group" aria-label="Aktywność organizatorów"
              className="flex flex-wrap items-stretch gap-0.5 p-1 bg-gray-100 rounded-xl">
              {activities.map(({ value, label, icon: Icon }) => (
                <button key={value} type="button" aria-pressed={activity === value} data-activity={value}
                  onClick={() => changeActivity(value)}
                  className={`inline-flex flex-auto items-center justify-center gap-1.5 rounded-lg px-0.5 sm:px-4 min-h-10 text-xs sm:text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-primary-600 ${
                    activity === value ? 'bg-primary-600 text-white shadow-sm' : 'text-gray-600 hover:bg-white hover:text-primary-700'
                  }`}>
                  <Icon aria-hidden size={16} className="hidden sm:block" />{label}
                </button>
              ))}
            </div>
            <div className="flex flex-1 items-center justify-between lg:justify-end gap-3 lg:gap-5">
              <div role="status" className="text-sm text-gray-600">
                {!isLoading && !isError && (
                  <p>Znaleziono <span className="font-semibold text-gray-800">{totalCount}</span> {pluralPl(totalCount, ORGANIZER_FORMS)}</p>
                )}
              </div>
              <div className="flex shrink-0 bg-gray-50 border border-gray-200 rounded-xl overflow-hidden">
                <button type="button"
                  onClick={() => setViewMode('grid')}
                  className={`p-2.5 transition-colors ${viewMode === 'grid' ? 'bg-primary-600 text-white' : 'text-gray-500 hover:bg-gray-100'}`}
                  title="Widok siatki"
                  aria-pressed={viewMode === 'grid'}
                >
                  <Grid className="w-5 h-5" />
                </button>
                <button type="button"
                  onClick={() => setViewMode('list')}
                  className={`p-2.5 transition-colors ${viewMode === 'list' ? 'bg-primary-600 text-white' : 'text-gray-500 hover:bg-gray-100'}`}
                  title="Widok listy"
                  aria-pressed={viewMode === 'list'}
                >
                  <List className="w-5 h-5" />
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Loading State */}
        {isLoading ? (
          <div role="status" className={viewMode === 'grid'
            ? 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6'
            : 'space-y-4'
          }>
            <p className="col-span-full text-sm text-gray-600">Wczytuję organizatorów…</p>
            {[...Array(6)].map((_, i) => (
              <div key={i} className="bg-white rounded-2xl border border-gray-100 p-6 animate-pulse">
                <div className="flex items-start gap-4">
                  <div className="w-20 h-20 bg-gray-200 rounded-xl flex-shrink-0" />
                  <div className="flex-1">
                    <div className="h-5 bg-gray-200 rounded w-3/4 mb-3" />
                    <div className="h-4 bg-gray-200 rounded w-1/2 mb-2" />
                    <div className="h-4 bg-gray-200 rounded w-2/3" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : isError ? (
          <div role="alert" className="bg-white rounded-2xl border border-red-100 p-12 text-center">
            <div className="w-16 h-16 bg-red-50 rounded-full flex items-center justify-center mx-auto mb-4">
              <Building2 className="w-8 h-8 text-red-400" />
            </div>
            <h3 className="text-lg font-semibold text-gray-900 mb-2">Wystąpił błąd</h3>
            <p className="text-gray-500">Nie udało się pobrać listy organizatorów.</p>
            <button type="button" onClick={() => void refetch()}
              className="mt-4 px-6 py-2 bg-primary-50 text-primary-600 rounded-xl font-medium hover:bg-primary-100">
              Spróbuj ponownie
            </button>
          </div>
        ) : organizers.length > 0 ? (
          <>
            {/* Grid View */}
            {viewMode === 'grid' ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {organizers.map(organizer => {
                  return (
                    <div
                      key={organizer.id}
                      data-organizer-id={organizer.id}
                      className="bg-white rounded-2xl border border-gray-100 shadow-sm hover:shadow-lg hover:border-primary-200 transition-all duration-300 overflow-hidden group"
                    >
                      <div className="flex flex-col h-full p-4 sm:p-6">
                        {/* Header with Logo and Ranking */}
                        <div className="flex items-start gap-4 mb-4">
                          {/* Logo */}
                          <div className="relative w-16 h-16 sm:w-20 sm:h-20 rounded-xl overflow-hidden bg-gradient-to-br from-gray-100 to-gray-50 flex-shrink-0 border border-gray-100">
                            {organizer.logo ? (
                              <Image
                                src={organizer.logo}
                                alt={organizer.name}
                                fill
                                className="object-cover"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center">
                                <Building2 className="w-10 h-10 text-gray-300" />
                              </div>
                            )}
                          </div>

                          <div className="flex flex-col items-start gap-1.5 flex-1 min-w-0">
                            <h3 className="font-bold text-gray-900 group-hover:text-primary-600 transition-colors line-clamp-2 leading-tight [overflow-wrap:anywhere]">
                              {organizer.name}
                            </h3>
                            {organizer.verified && (
                              <div className="flex items-center gap-1 text-blue-600">
                                <BadgeCheck className="w-4 h-4" />
                                <span className="text-xs font-medium">Zweryfikowany</span>
                              </div>
                            )}
                            {getRankingBadge(organizer)}
                          </div>
                        </div>

                        <div className="space-y-2 mb-3">
                          {renderStars(organizer.average_rating, organizer.ratings_count)}
                          <EventCounts organizer={organizer} />
                        </div>

                        {/* Description */}
                        <p className="text-sm text-gray-500 line-clamp-2 mb-4 [overflow-wrap:anywhere]">
                          {truncateDescription(organizer.description, 80)}
                        </p>

                        {/* Action Button */}
                        {hasValidSlug(organizer.slug) ? (
                          <Link
                            href={`/organizatorzy/${organizer.slug}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-auto block w-full py-2.5 px-4 bg-gradient-to-r from-primary-600 to-primary-700 hover:from-primary-700 hover:to-primary-800 text-white text-center rounded-xl font-medium transition-all duration-200 shadow-sm hover:shadow-md"
                          >
                            Zobacz profil
                          </Link>
                        ) : (
                          <span
                            className="mt-auto block w-full py-2.5 px-4 bg-gray-200 text-gray-500 text-center rounded-xl font-medium cursor-not-allowed"
                            title="Profil niedostępny"
                          >
                            Profil niedostępny
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              /* List View */
              <div className="space-y-4">
                {organizers.map(organizer => {
                  return (
                    <div
                      key={organizer.id}
                      data-organizer-id={organizer.id}
                      className="bg-white rounded-2xl border border-gray-100 shadow-sm hover:shadow-lg hover:border-primary-200 transition-all duration-300 p-6 group"
                    >
                      <div className="flex flex-col md:flex-row md:items-center gap-4">
                        {/* Logo */}
                        <div className="relative w-24 h-24 rounded-xl overflow-hidden bg-gradient-to-br from-gray-100 to-gray-50 flex-shrink-0 border border-gray-100">
                          {organizer.logo ? (
                            <Image
                              src={organizer.logo}
                              alt={organizer.name}
                              fill
                              className="object-cover"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center">
                              <Building2 className="w-12 h-12 text-gray-300" />
                            </div>
                          )}
                        </div>

                        {/* Info */}
                        <div className="flex-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2 mb-2">
                            <h3 className="text-lg font-bold text-gray-900 group-hover:text-primary-600 transition-colors [overflow-wrap:anywhere]">
                              {organizer.name}
                            </h3>
                            {organizer.verified && (
                              <div className="flex items-center gap-1 text-blue-600">
                                <BadgeCheck className="w-4 h-4" />
                                <span className="text-xs font-medium">Zweryfikowany</span>
                              </div>
                            )}
                            {getRankingBadge(organizer)}
                          </div>

                          <div className="flex flex-wrap items-center gap-4 mb-2">
                            {renderStars(organizer.average_rating, organizer.ratings_count)}
                            <EventCounts organizer={organizer} />
                          </div>

                          <p className="text-sm text-gray-500 line-clamp-2 [overflow-wrap:anywhere]">
                            {truncateDescription(organizer.description, 150)}
                          </p>
                        </div>

                        {/* Action */}
                        <div className="flex-shrink-0">
                          {hasValidSlug(organizer.slug) ? (
                            <Link
                              href={`/organizatorzy/${organizer.slug}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center justify-center py-2.5 px-6 bg-gradient-to-r from-primary-600 to-primary-700 hover:from-primary-700 hover:to-primary-800 text-white rounded-xl font-medium transition-all duration-200 shadow-sm hover:shadow-md whitespace-nowrap"
                            >
                              Zobacz profil
                            </Link>
                          ) : (
                            <span
                              className="inline-flex items-center justify-center py-2.5 px-6 bg-gray-200 text-gray-500 rounded-xl font-medium cursor-not-allowed whitespace-nowrap"
                              title="Profil niedostępny"
                            >
                              Profil niedostępny
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="mt-8 flex flex-col sm:flex-row items-center justify-between gap-4">
                <p className="text-sm text-gray-500">
                  Strona {currentPage} z {totalPages}
                </p>
                <div className="flex items-center gap-1 sm:gap-2">
                  <button
                    aria-label="Poprzednia"
                    onClick={() => goToPage(currentPage - 1)}
                    disabled={currentPage === 1}
                    className="flex items-center gap-1 px-2 sm:px-4 py-2 bg-white border border-gray-200 rounded-xl text-gray-700 hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    <span className="hidden sm:inline">Poprzednia</span>
                  </button>
                  
                  <div className="flex items-center gap-1">
                    {[...Array(Math.min(5, totalPages))].map((_, i) => {
                      let pageNum: number;
                      if (totalPages <= 5) {
                        pageNum = i + 1;
                      } else if (currentPage <= 3) {
                        pageNum = i + 1;
                      } else if (currentPage >= totalPages - 2) {
                        pageNum = totalPages - 4 + i;
                      } else {
                        pageNum = currentPage - 2 + i;
                      }
                      
                      return (
                        <button
                          key={pageNum}
                          aria-current={currentPage === pageNum ? 'page' : undefined}
                          onClick={() => goToPage(pageNum)}
                          className={`w-8 sm:w-10 h-10 rounded-xl font-medium transition-all ${
                            currentPage === pageNum
                              ? 'bg-primary-600 text-white shadow-md'
                              : 'bg-white border border-gray-200 text-gray-700 hover:bg-gray-50'
                          }`}
                        >
                          {pageNum}
                        </button>
                      );
                    })}
                  </div>

                  <button
                    aria-label="Następna"
                    onClick={() => goToPage(currentPage + 1)}
                    disabled={currentPage === totalPages}
                    className="flex items-center gap-1 px-2 sm:px-4 py-2 bg-white border border-gray-200 rounded-xl text-gray-700 hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
                  >
                    <span className="hidden sm:inline">Następna</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </>
        ) : (
          <div className="bg-white rounded-2xl border border-gray-100 p-6 sm:p-12 text-center">
            <div className="w-16 h-16 bg-gray-50 rounded-full flex items-center justify-center mx-auto mb-4">
              <Building2 className="w-8 h-8 text-gray-300" aria-hidden />
            </div>
            <h3 className="text-xl font-semibold text-gray-900 mb-2">Brak wyników</h3>
            <p className="text-gray-600 max-w-md mx-auto [overflow-wrap:anywhere]">
              {search ? `Nie znaleziono organizatorów dla frazy „${search}”.` : 'Brak organizatorów w tym widoku.'}
              {activity === 'upcoming' && ' Sprawdź też organizatorów bez nadchodzących terminów.'}
              {activity === 'events' && ' Sprawdź też profile bez publicznych wydarzeń.'}
            </p>
            <div className="flex justify-center flex-wrap gap-2 mt-4">
              {activity !== 'all' && (
                <button type="button" onClick={() => changeActivity('all')}
                  className="px-4 py-2 bg-primary-600 text-white rounded-xl font-medium hover:bg-primary-700">
                  Pokaż wszystkich
                </button>
              )}
              {search && (
                <button type="button" onClick={() => setSearchQuery('')}
                  className="px-4 py-2 bg-primary-50 text-primary-700 rounded-xl font-medium hover:bg-primary-100">
                  Wyczyść wyszukiwanie
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
