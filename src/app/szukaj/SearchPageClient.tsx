'use client';

import { WatchableEventLink } from '@/components/initiative/WatchButtons';

import { Fragment, useState, useEffect, useMemo, useCallback, Suspense, useRef } from 'react';
import { useSearchParams, usePathname } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { format, addDays, startOfWeek, endOfMonth } from 'date-fns';
import { pl } from 'date-fns/locale';
import { 
  Search, MapPin, Calendar, X, 
  SlidersHorizontal, Grid, List,
  Wifi, Tag, Loader2, RefreshCw, MapPinned
} from 'lucide-react';
import Link from 'next/link';
import { eventsApi, categoriesApi, classificationApi } from '@/lib/api/events';
import { ClassificationPicker } from '@/components/events/ClassificationPicker';
import {
  CLASSIFICATION_FIELDS, choiceToFilters, emptyChoice, findValue, hasChoice, readChoiceFromParams,
  readLegacyCategories, writeChoiceToParams,
} from '@/lib/classification';
import type { PaginatedResponse } from '@/lib/api/client';
import { EventCard, EventCardSkeleton } from '@/components/events/EventCard';
import { EventPoster } from '@/components/events/EventPoster';
import { getLocationTypeLabel, getPlaceLabel, getRemoteLabel } from '@/lib/eventUtils';
import { formatEventWhen } from '@/lib/eventWhen';
import { useRestoreListingScroll } from '@/lib/returnContext';
import {
  PARTICIPATION_FILTERS, readParticipation, readSearchLocation, resourceSectionIndex, searchLocationFilters,
  writeSearchLocation, searchFiltersKey, searchPlaceKey,
} from '@/lib/searchFilters';
import type { ClassificationChoice, ClassificationDimension, EventListItem, EventFilters, EventType, LocationType } from '@/types';
import { EVENT_FORMS, pluralPl } from '@/lib/utils/polish';

// Date presets
const getDatePresets = () => {
  const today = new Date();
  const tomorrow = addDays(today, 1);
  const weekendStart = startOfWeek(today, { weekStartsOn: 1 });
  const saturday = addDays(weekendStart, 5);
  const sunday = addDays(weekendStart, 6);
  const monthEnd = endOfMonth(today);

  return [
    {
      label: 'Dziś',
      value: 'today',
      dateFrom: format(today, 'yyyy-MM-dd'),
      dateTo: format(today, 'yyyy-MM-dd'),
    },
    {
      label: 'Jutro',
      value: 'tomorrow',
      dateFrom: format(tomorrow, 'yyyy-MM-dd'),
      dateTo: format(tomorrow, 'yyyy-MM-dd'),
    },
    {
      label: 'Ten weekend',
      value: 'weekend',
      dateFrom: format(saturday, 'yyyy-MM-dd'),
      dateTo: format(sunday, 'yyyy-MM-dd'),
    },
    {
      label: 'Ten miesiąc',
      value: 'month',
      dateFrom: format(today, 'yyyy-MM-dd'),
      dateTo: format(monthEnd, 'yyyy-MM-dd'),
    },
  ];
};

// Sort options
const sortOptions = [
  { value: 'start_date', label: 'Data (najwcześniej)' },
  { value: '-start_date', label: 'Data (najpóźniej)' },
  { value: '-created_at', label: 'Najnowsze' },
];

// Event type options
const eventTypeOptions: { value: EventType | ''; label: string }[] = [
  { value: '', label: 'Wszystkie typy' },
  { value: 'free', label: 'Bezpłatne' },
  { value: 'platform', label: 'Bilety przez platformę' },
  { value: 'paid', label: 'Bilety zewnętrzne' },
  { value: 'voluntary', label: 'Dobrowolna wpłata' },
];

const VOIVODESHIPS = [
  'Dolnośląskie', 'Kujawsko-pomorskie', 'Lubelskie', 'Lubuskie',
  'Łódzkie', 'Małopolskie', 'Mazowieckie', 'Opolskie',
  'Podkarpackie', 'Podlaskie', 'Pomorskie', 'Śląskie',
  'Świętokrzyskie', 'Warmińsko-mazurskie', 'Wielkopolskie', 'Zachodniopomorskie',
];

interface SearchPageContentProps {
  initialResults: PaginatedResponse<EventListItem>;
  initialResultsKey: string;
  initialClassification: ClassificationDimension[];
}

function SearchPageContent({ initialResults, initialResultsKey, initialClassification }: SearchPageContentProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const initialLocation = readSearchLocation(searchParams);
  // Initialize state from URL params
  const [query, setQuery] = useState(searchParams.get('q') || '');
  const [debouncedQuery, setDebouncedQuery] = useState(query);
  const [selectedCity, setSelectedCity] = useState(initialLocation.city);
  // Rodzaj / Dla kogo / Tematyka / Zasoby — w adresie: ?rodzaj=rekolekcje&dla_kogo=mlodziez
  const [classification, setClassification] = useState<ClassificationChoice>(() => readChoiceFromParams(searchParams));
  // Stare linki (?categories=ID z Google, newslettera) — backend tłumaczy je na nowe pola.
  const [legacyCategories, setLegacyCategories] = useState<number[]>(() => readLegacyCategories(searchParams));
  const [dateFrom, setDateFrom] = useState(searchParams.get('date_from') || '');
  const [dateTo, setDateTo] = useState(searchParams.get('date_to') || '');
  const [datePreset, setDatePreset] = useState(searchParams.get('preset') || '');
  const [eventType, setEventType] = useState<EventType | ''>(
    (searchParams.get('event_type') as EventType) || ''
  );
  const [onlineOnly, setOnlineOnly] = useState(initialLocation.onlineOnly);
  const [promotedOnly, setPromotedOnly] = useState(searchParams.get('promoted')?.toLowerCase() === 'true');
  // Forma uczestnictwa jest niezależna od kategorii (charakteru) wydarzenia.
  const [participation, setParticipation] = useState<LocationType[]>(
    readParticipation(searchParams.get('participation'))
  );
  const [ordering, setOrdering] = useState(searchParams.get('ordering') || 'start_date');
  const [showFilters, setShowFilters] = useState(false);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>(searchParams.get('view') === 'list' ? 'list' : 'grid');
  const [page, setPage] = useState(parseInt(searchParams.get('page') || '1'));
  const [citySearch, setCitySearch] = useState('');
  const [debouncedCitySearch, setDebouncedCitySearch] = useState('');
  const [showCityDropdown, setShowCityDropdown] = useState(false);
  const [selectedRegion, setSelectedRegion] = useState(initialLocation.region);
  const [useRadius, setUseRadius] = useState(initialLocation.useRadius);
  const [radiusKm, setRadiusKm] = useState(initialLocation.radiusKm);
  const [radiusCity, setRadiusCity] = useState(initialLocation.radiusCity);
  const [includeNationwide, setIncludeNationwide] = useState(initialLocation.includeNationwide);
  const [nationwideOnly, setNationwideOnly] = useState(initialLocation.nationwideOnly);
  const [confirmCity, setConfirmCity] = useState(false);
  const cityInput = useRef<HTMLInputElement>(null);
  const cityTerm = citySearch.trim();
  const editingCity = Boolean(cityTerm) && !useRadius;
  const filtersStart = useRef<HTMLDivElement>(null);
  const toggleButton = useRef<HTMLButtonElement>(null);
  const hasPlaceFilter = !nationwideOnly && Boolean((!useRadius && selectedCity) || selectedRegion || useRadius);
  const locationFilters = useMemo(() => ({
    city: selectedCity, region: selectedRegion, useRadius, radiusKm, radiusCity,
    includeNationwide, nationwideOnly, onlineOnly,
  }), [selectedCity, selectedRegion, useRadius, radiusKm, radiusCity, includeNationwide, nationwideOnly, onlineOnly]);

  const datePresets = useMemo(() => getDatePresets(), []);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedCitySearch(cityTerm), 300);
    return () => clearTimeout(t);
  }, [cityTerm]);

  // Debounce search query to prevent flickering results
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(query), 300);
    return () => clearTimeout(timer);
  }, [query]);

  const { data: citiesData, isError: citiesError, isFetching: fetchingCities, refetch: retryCities } = useQuery({
    queryKey: ['event-cities', debouncedCitySearch],
    queryFn: () => eventsApi.getCities(debouncedCitySearch || undefined),
    staleTime: 1000 * 60 * 2,
    enabled: showCityDropdown && debouncedCitySearch === cityTerm,
    retry: false,
  });

  // Słowniki nowego podziału z liczbą aktualnych wydarzeń
  const {
    data: dimensions,
    isFetching: dimensionsLoading,
    isError: dimensionsError,
    refetch: refetchDimensions,
  } = useQuery({
    queryKey: ['classification'],
    queryFn: classificationApi.getDimensions,
    staleTime: 1000 * 60 * 5,
    initialData: initialClassification.length > 0 ? initialClassification : undefined,
    refetchOnMount: query => query.state.data?.length ? true : 'always',
  });

  // Nazwy starych kategorii potrzebne tylko do opisu filtra ze starego linku.
  const { data: legacyCategoryList } = useQuery({
    queryKey: ['categories'],
    queryFn: categoriesApi.getCategories,
    staleTime: 1000 * 60 * 30,
    enabled: legacyCategories.length > 0,
  });

  // Build filters object
  const filters: EventFilters = useMemo(() => ({
    search: debouncedQuery || undefined,
    promoted: promotedOnly || undefined,
    ...searchLocationFilters(locationFilters),
    ...choiceToFilters(classification),
    categories: legacyCategories.length > 0 ? legacyCategories : undefined,
    participation: participation.length > 0 ? participation : undefined,
    date_from: dateFrom || undefined,
    date_to: dateTo || undefined,
    event_type: eventType || undefined,
    ordering: ordering,
    page: page,
    page_size: 12,
  }), [debouncedQuery, promotedOnly, locationFilters, classification, legacyCategories, participation, dateFrom, dateTo, eventType, ordering, page]);

  // Search events
  const { data: searchResults, isLoading, isFetching, refetch } = useQuery({
    queryKey: ['search', filters],
    enabled: !editingCity,
    queryFn: () => eventsApi.getEvents(filters),
    // Po zmianie miejsca pokaż ładowanie zamiast wydarzeń z poprzedniego regionu.
    placeholderData: (previousData, previousQuery) => {
      const previousFilters = previousQuery?.queryKey[1] as EventFilters | undefined;
      return previousFilters && previousFilters.promoted === filters.promoted &&
        searchPlaceKey(previousFilters) === searchPlaceKey(filters) ? previousData : undefined;
    },
    // Wyników dla poprzedniego województwa nie traktujemy jako świeżych danych nowego filtra.
    initialData: searchFiltersKey(filters) === initialResultsKey ? initialResults : undefined,
  });

  // Deduplicate events by ID
  const events = useMemo(() => {
    const results = searchResults?.results || [];
    const seen = new Set<number>();
    return results.filter(event => {
      if (seen.has(event.id)) return false;
      seen.add(event.id);
      return true;
    });
  }, [searchResults]);

  const totalCount = searchResults?.count || 0;
  // Po powrocie z wydarzenia lista wraca do miejsca, z którego je otwarto.
  useRestoreListingScroll(events.length > 0);

  // Aktualne wydarzenia są pierwsze; aplikacje, media i wydarzenia stałe — w osobnej sekcji za nimi.
  const resourceIndex = resourceSectionIndex(events, ordering);
  const totalPages = Math.ceil(totalCount / 12);

  // Update URL when filters change
  useEffect(() => {
    const params = new URLSearchParams();
    if (query) params.set('q', query);
    if (promotedOnly) params.set('promoted', 'true');
    writeSearchLocation(params, locationFilters);
    writeChoiceToParams(params, classification);
    if (legacyCategories.length > 0) params.set('categories', legacyCategories.join(','));
    if (participation.length > 0) params.set('participation', participation.join(','));
    if (dateFrom) params.set('date_from', dateFrom);
    if (dateTo) params.set('date_to', dateTo);
    if (datePreset) params.set('preset', datePreset);
    if (eventType) params.set('event_type', eventType);
    if (ordering !== 'start_date') params.set('ordering', ordering);
    if (page > 1) params.set('page', page.toString());
    if (viewMode === 'list') params.set('view', 'list');

    const newUrl = params.toString() ? `${pathname}?${params.toString()}` : pathname;
    // Wyniki pobiera już React Query. Zapis filtra nie powinien uruchamiać
    // kolejnej nawigacji, która może zakończyć się po zmianie miasta.
    if (window.location.pathname === pathname && window.location.pathname + window.location.search !== newUrl) {
      window.history.replaceState(null, '', newUrl + window.location.hash);
    }
  }, [query, promotedOnly, locationFilters, classification, legacyCategories, participation, dateFrom, dateTo, datePreset, eventType, ordering, page, viewMode, pathname]);

  const toggleNationwideOnly = () => {
    setNationwideOnly(!nationwideOnly);
    setIncludeNationwide(false);
    setOnlineOnly(false);
    setSelectedCity('');
    setCitySearch('');
    setConfirmCity(false);
    setShowCityDropdown(false);
    setSelectedRegion('');
    setUseRadius(false);
    setRadiusCity('');
    setPage(1);
  };

  // Apply date preset
  const applyDatePreset = useCallback((preset: typeof datePresets[0]) => {
    setDatePreset(preset.value);
    setDateFrom(preset.dateFrom);
    setDateTo(preset.dateTo);
    setPage(1);
  }, []);

  // Clear date preset
  const clearDatePreset = useCallback(() => {
    setDatePreset('');
    setDateFrom('');
    setDateTo('');
    setPage(1);
  }, []);

  const updateClassification = useCallback((next: ClassificationChoice) => {
    setClassification(next);
    setPage(1);
  }, []);

  const removeClassificationValue = useCallback((field: keyof ClassificationChoice, slug: string) => {
    setClassification(prev => ({ ...prev, [field]: prev[field].filter(item => item !== slug) }));
    setPage(1);
  }, []);

  const toggleParticipation = useCallback((form: LocationType) => {
    setParticipation(prev => prev.includes(form) ? prev.filter(value => value !== form) : [...prev, form]);
    setPage(1);
  }, []);

  // Clear all filters
  const clearFilters = useCallback(() => {
    setQuery('');
    setDebouncedQuery('');
    setSelectedCity('');
    setCitySearch('');
    setShowCityDropdown(false);
    setConfirmCity(false);
    setSelectedRegion('');
    setUseRadius(false);
    setRadiusKm(25);
    setRadiusCity('');
    setIncludeNationwide(false);
    setNationwideOnly(false);
    setClassification(emptyChoice());
    setLegacyCategories([]);
    setParticipation([]);
    setDateFrom('');
    setDateTo('');
    setDatePreset('');
    setEventType('');
    setOnlineOnly(false);
    setPromotedOnly(false);
    setOrdering('start_date');
    setPage(1);
  }, []);

  const activeFilterCount = [
    query, !useRadius && selectedCity, selectedRegion, useRadius,
    hasChoice(classification) || legacyCategories.length > 0, participation.length > 0,
    dateFrom || dateTo, eventType, onlineOnly, nationwideOnly, promotedOnly, hasPlaceFilter && includeNationwide && !onlineOnly,
  ].filter(Boolean).length;
  const hasActiveFilters = activeFilterCount > 0;
  const citiesPending = cityTerm !== debouncedCitySearch || fetchingCities;
  // Wydarzenia bez przypisanego miasta mogą dodać null do listy podpowiedzi.
  const filteredCities = useMemo(() => {
    if (!showCityDropdown || citiesPending || citiesError || !Array.isArray(citiesData)) return [];
    return Array.from(new Set(citiesData
      .filter((city): city is string => typeof city === 'string' && city.trim().length > 0)
      .map(city => city.trim())));
  }, [showCityDropdown, citiesPending, citiesError, citiesData]);
  const normalizedTerm = cityTerm.toLocaleLowerCase('pl');
  const matchingCity = filteredCities.find(city => city.toLocaleLowerCase('pl') === normalizedTerm)
    ?? (filteredCities.length === 1 ? filteredCities[0] : undefined);

  const chooseCity = useCallback((city: string) => {
    setSelectedCity(city);
    if (city) setNationwideOnly(false);
    setIncludeNationwide(false);
    setCitySearch('');
    setShowCityDropdown(false);
    setConfirmCity(false);
    setPage(1);
  }, []);

  // Enter i lupa czekają na odpowiedź dla aktualnego tekstu. Edycja anuluje wybór.
  useEffect(() => {
    if (confirmCity && editingCity && showCityDropdown && matchingCity) chooseCity(matchingCity);
  }, [confirmCity, editingCity, showCityDropdown, matchingCity, chooseCity]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setDebouncedQuery(query);
    setPage(1);
    if (editingCity) {
      cityInput.current?.focus();
      setDebouncedCitySearch(cityTerm);
      setShowCityDropdown(true);
      setConfirmCity(true);
      if (cityTerm === debouncedCitySearch && citiesError) void retryCities();
      return;
    }
    setShowCityDropdown(false);
    if (page === 1 && query === debouncedQuery) void refetch();
  };

  const toggleFilters = () => {
    setShowFilters(!showFilters);
    // Pasek może być już przyklejony kilkanaście kart poniżej początku panelu.
    filtersStart.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
    if (showFilters && editingCity) cityInput.current?.focus();
    else if (showFilters) toggleButton.current?.focus({ preventScroll: true });
  };

  const legacyCategoryName = (id: number) => {
    const category = legacyCategoryList?.find(item => item.id === id);
    return category ? `${category.display_name || category.name} (dawny link)` : 'Kategoria z dawnego linku';
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 to-white">
      {/* Hero Search Section */}
      <div className="bg-gradient-to-r from-primary-600 to-primary-700 py-7 md:py-12">
        <div className="container mx-auto px-4">
          <div className="max-w-4xl mx-auto text-center mb-5 md:mb-8">
            <h1 className="text-3xl md:text-4xl font-bold text-white mb-3">
              Znajdź wydarzenia katolickie
            </h1>
            <p className="text-primary-100 text-lg">
              Odkryj rekolekcje, pielgrzymki, koncerty i spotkania w Twojej okolicy
            </p>
          </div>

          {/* Main Search Bar */}
          <form onSubmit={handleSearch} className="max-w-4xl mx-auto">
            <div className="bg-white rounded-2xl shadow-xl p-2 md:p-3">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[minmax(0,1fr)_minmax(200px,30%)_auto] gap-2 md:gap-3">
                {/* Text search */}
                <div className="col-span-2 md:col-span-1 relative">
                  <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400 pointer-events-none" />
                  <input
                    type="text"
                    aria-label="Szukaj wydarzeń, rekolekcji, pielgrzymek..."
                    value={query}
                    onChange={(e) => { setQuery(e.target.value); setPage(1); }}
                    placeholder="Szukaj wydarzeń"
                    className="w-full pl-12 pr-4 py-3.5 text-lg border-0 focus:ring-2 focus:ring-primary-500 rounded-xl bg-slate-50 focus:bg-white transition-colors"
                  />
                </div>

                {/* City dropdown */}
                <div
                  className="relative min-w-0"
                  onBlur={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget)) {
                      setShowCityDropdown(false);
                      setConfirmCity(false);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      cityInput.current?.focus();
                      setShowCityDropdown(false);
                      setConfirmCity(false);
                    }
                  }}
                >
                  <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400 pointer-events-none" />
                  <input
                    ref={cityInput}
                    type="text"
                    aria-label={useRadius ? "Wyszukiwanie w promieniu" : "Miasto"}
                    autoComplete="off"
                    aria-controls={showCityDropdown ? 'city-choices' : undefined}
                    value={useRadius ? `${radiusKm} km${radiusCity ? ' od ' + radiusCity : ' od miasta'}` : citySearch || selectedCity}
                    onChange={(e) => {
                      setCitySearch(e.target.value);
                      setSelectedCity('');
                      setConfirmCity(false);
                      setNationwideOnly(false);
                      setIncludeNationwide(false);
                      setShowCityDropdown(true);
                      setPage(1);
                    }}
                    onFocus={() => setShowCityDropdown(true)}
                    onClick={() => setShowCityDropdown(true)}
                    placeholder={useRadius ? 'W promieniu' : 'Miasto'}
                    disabled={useRadius}
                    className="w-full pl-10 pr-10 py-3.5 text-lg border-0 focus:ring-2 focus:ring-primary-500 rounded-xl bg-slate-50 focus:bg-white transition-colors disabled:opacity-60"
                  />
                  {!useRadius && (selectedCity || citySearch) && (
                    <button type="button" onMouseDown={(e) => e.preventDefault()} aria-label="Wyczyść miasto" onClick={() => chooseCity('')}
                      className="absolute right-0 top-1/2 -translate-y-1/2 p-3 text-slate-500 hover:text-slate-800">
                      <X className="w-4 h-4" />
                    </button>
                  )}
                  {showCityDropdown && (
                    <div id="city-choices" role="group" aria-label="Podpowiedzi miast"
                      onMouseDown={(e) => e.preventDefault()}
                      className="absolute top-full left-0 right-0 mt-1 bg-white rounded-xl shadow-lg border border-slate-200 max-h-60 overflow-y-auto z-40">
                      <div role="status" className="text-sm text-slate-600">
                        {citiesPending ? <p className="p-3">Szukam miast…</p>
                          : citiesError ? <p className="p-3">Nie udało się pobrać miast.</p>
                          : editingCity && !filteredCities.length ? <p className="p-3">Nie znaleziono miasta. Sprawdź pisownię.</p>
                          : confirmCity && !matchingCity ? <p className="p-3">Wybierz miasto z listy.</p> : null}
                      </div>
                      {!citiesPending && citiesError && (
                        <button type="button" onClick={() => void retryCities()}
                          className="w-full px-4 py-2.5 text-left text-primary-700 hover:bg-primary-50">Spróbuj ponownie</button>
                      )}
                      {filteredCities.map(city => (
                        <button key={city} type="button" onClick={() => chooseCity(city)}
                          className="w-full px-4 py-2.5 text-left hover:bg-slate-50 focus:bg-primary-50">
                          {city}
                        </button>
                      ))}
                      <button type="button" onClick={() => chooseCity('')}
                        className="w-full px-4 py-2.5 text-left text-slate-600 border-t hover:bg-slate-50">
                        Wszystkie miasta
                      </button>
                    </div>
                  )}
                </div>

                {/* Search button */}
                <button
                  type="submit" aria-label="Szukaj"
                  className="flex items-center justify-center gap-2 px-4 md:px-8 py-3.5 bg-primary-600 hover:bg-primary-700 text-white font-semibold rounded-xl transition-colors"
                >
                  <Search className="w-5 h-5" />
                  <span className="hidden md:inline">Szukaj</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>

      <div ref={filtersStart} className="scroll-mt-[calc(var(--ik-nav-height)+1px)]" />
      <div className="sticky top-[calc(var(--ik-nav-height)+1px)] z-30 bg-white border-b border-slate-200 shadow-sm">
        <div className="container mx-auto flex flex-wrap items-center gap-1.5 px-3 py-2 sm:gap-2 sm:px-4 md:py-3">
          <button
            ref={toggleButton}
            onClick={toggleFilters}
            aria-expanded={showFilters}
            aria-controls={showFilters ? 'event-filters' : undefined}
            className={`flex items-center gap-1.5 px-3 py-2.5 rounded-full text-sm font-medium transition-colors ${
              showFilters ? 'bg-primary-700 text-white' : 'bg-primary-50 text-primary-800 hover:bg-primary-100'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4" />
            <span className="hidden sm:inline">{showFilters ? 'Zwiń filtry' : 'Więcej filtrów'}</span>
            <span className="sm:hidden">{showFilters ? 'Zwiń' : 'Filtry'}</span>
            {hasActiveFilters && (
              <span className="min-w-5 rounded-full bg-primary-600 px-1 text-xs leading-5 text-white">
                {activeFilterCount}
              </span>
            )}
          </button>

          <button
            onClick={() => { setOnlineOnly(!onlineOnly); setNationwideOnly(false); setIncludeNationwide(false); setPage(1); }}
            aria-pressed={onlineOnly}
            title="Wydarzenia, w których można uczestniczyć zdalnie: online, hybrydowe i transmisje"
            className={`flex items-center gap-1.5 px-2.5 py-2.5 rounded-full text-sm font-medium transition-colors ${
              onlineOnly ? 'bg-emerald-100 text-emerald-800 ring-1 ring-emerald-200' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Wifi className="hidden sm:inline w-4 h-4" /> Online
          </button>

          {(hasActiveFilters || editingCity) && (
            <button
              onClick={clearFilters}
              aria-label="Wyczyść filtry"
              className="ml-auto flex items-center gap-1 px-2 py-2.5 rounded-full text-sm font-medium text-red-700 hover:bg-red-50 xl:order-last"
            >
              <X className="hidden sm:inline w-4 h-4" />
              Wyczyść<span className="hidden sm:inline">filtry</span>
            </button>
          )}

          <div className="flex w-full items-center gap-1 md:w-auto md:gap-2">
            {datePresets.map(preset => (
              <button
                key={preset.value}
                aria-label={preset.label}
                aria-pressed={datePreset === preset.value}
                onClick={() => datePreset === preset.value ? clearDatePreset() : applyDatePreset(preset)}
                className={`flex-1 px-1.5 sm:px-3 py-2.5 rounded-full text-xs sm:text-sm font-medium whitespace-nowrap transition-colors ${
                  datePreset === preset.value
                    ? 'bg-primary-100 text-primary-700 ring-1 ring-primary-200'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                <span className="hidden sm:inline">{preset.label}</span>
                <span className="sm:hidden">{preset.value === 'month' ? 'Miesiąc' : preset.value === 'weekend' ? 'Weekend' : preset.label}</span>
              </button>
            ))}
          </div>
          <div className={`${showFilters ? 'flex' : 'hidden xl:flex'} flex-wrap items-center gap-1 sm:gap-2`}>
            <button
              onClick={toggleNationwideOnly}
              aria-pressed={nationwideOnly}
              title="Tylko wydarzenia ogólnopolskie / w wielu lokalizacjach, bez jednego województwa"
              className={`flex items-center gap-1 px-2.5 py-2 rounded-full text-xs sm:text-sm font-medium whitespace-nowrap transition-colors ${nationwideOnly ? 'bg-primary-100 text-primary-700 ring-1 ring-primary-200' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
            >
              <MapPinned className="hidden sm:inline w-4 h-4" aria-hidden="true" />
              Tylko ogólnopolskie
            </button>

            {/* Dołączenie ogólnopolskich do wybranego miejsca wymaga świadomego włączenia. */}
            {hasPlaceFilter && !onlineOnly && (
              <button
                onClick={() => { setIncludeNationwide(!includeNationwide); setPage(1); }}
                aria-pressed={includeNationwide}
                title="Wydarzenia bez jednego adresu, np. zbiórki we wszystkich parafiach"
                className={`flex items-center gap-1 px-2.5 py-2 rounded-full text-xs sm:text-sm font-medium whitespace-nowrap transition-colors ${
                  includeNationwide
                    ? 'bg-primary-100 text-primary-700 ring-1 ring-primary-200'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                <MapPinned className="hidden sm:inline w-4 h-4" />
                Dołącz ogólnopolskie
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Extended Filters Panel */}
      {showFilters && (
        <div id="event-filters" className="bg-slate-50 border-b border-slate-200">
          <div className="container mx-auto px-4 py-6">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
              {/* Rodzaj / Dla kogo / Tematyka / Zasoby — każde pole w osobnej kolumnie siatki */}
              <ClassificationPicker
                dimensions={dimensions}
                loading={dimensionsLoading}
                error={dimensionsError}
                onRetry={() => void refetchDimensions()}
                value={classification}
                onChange={updateClassification}
                fields={CLASSIFICATION_FIELDS}
                mode="filter"
                showCounts
                scrollable
                className="contents"
              />

              {/* Forma uczestnictwa — osobno od kategorii */}
              <div>
                <span id="search-participation" className="block text-sm font-semibold text-slate-700 mb-3">
                  <Wifi className="w-4 h-4 inline mr-2" />
                  Forma uczestnictwa
                </span>
                <div role="group" aria-labelledby="search-participation" className="flex flex-wrap gap-2">
                  {PARTICIPATION_FILTERS.map(form => (
                    <button
                      key={form}
                      onClick={() => toggleParticipation(form)}
                      aria-pressed={participation.includes(form)}
                      className={`px-3 py-1.5 rounded-full text-sm font-medium transition-colors ${
                        participation.includes(form)
                          ? 'bg-primary-100 text-primary-700 ring-1 ring-primary-200'
                          : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
                      }`}
                    >
                      {getLocationTypeLabel(form)}
                    </button>
                  ))}
                </div>
                <p className="mt-2 text-xs text-slate-500">Ogólnopolskie wybierzesz przełącznikiem nad wynikami.</p>
              </div>

              {/* Event Type */}
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-3">
                  Typ wydarzenia
                </label>
                <div className="space-y-2">
                  {eventTypeOptions.map(option => (
                    <label
                      key={option.value}
                      className="flex items-center gap-3 cursor-pointer"
                    >
                      <input
                        type="radio"
                        name="eventType"
                        checked={eventType === option.value}
                        onChange={() => { setEventType(option.value); setPage(1); }}
                        className="w-4 h-4 text-primary-600 focus:ring-primary-500"
                      />
                      <span className="text-sm text-slate-600">{option.label}</span>
                    </label>
                  ))}
                </div>
                <label className="mt-3 flex min-h-11 cursor-pointer items-center gap-3 border-t border-slate-200 pt-2 text-sm text-slate-700">
                  <input type="checkbox" checked={promotedOnly}
                    onChange={event => { setPromotedOnly(event.target.checked); setPage(1); }}
                    className="size-4 rounded accent-primary-700" />
                  Tylko promowane
                </label>
              </div>

              {/* Date Range */}
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-3">
                  <Calendar className="w-4 h-4 inline mr-2" />
                  Zakres dat
                </label>
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs text-slate-500 mb-1">Od</label>
                    <input
                      type="date"
                      value={dateFrom}
                      onChange={(e) => { setDateFrom(e.target.value); setDatePreset(''); setPage(1); }}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 focus:ring-2 focus:ring-primary-500 focus:border-transparent text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-500 mb-1">Do</label>
                    <input
                      type="date"
                      value={dateTo}
                      onChange={(e) => { setDateTo(e.target.value); setDatePreset(''); setPage(1); }}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 focus:ring-2 focus:ring-primary-500 focus:border-transparent text-sm"
                    />
                  </div>
                </div>
              </div>

              {/* Voivodeship */}
              <div>
                <label htmlFor="search-region" className="block text-sm font-semibold text-slate-700 mb-3">
                  <MapPin className="w-4 h-4 inline mr-2" />
                  Województwo
                </label>
                <select
                  id="search-region"
                  value={selectedRegion}
                  onChange={(e) => { setSelectedRegion(e.target.value); setNationwideOnly(false); setIncludeNationwide(false); setPage(1); }}
                  aria-describedby="search-region-hint"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 focus:ring-2 focus:ring-primary-500 focus:border-transparent text-sm"
                >
                  <option value="">Wszystkie województwa</option>
                  {selectedRegion && !VOIVODESHIPS.includes(selectedRegion) && <option value={selectedRegion}>{selectedRegion}</option>}
                  {VOIVODESHIPS.map(v => (
                    <option key={v} value={v}>{v}</option>
                  ))}
                </select>
                <p id="search-region-hint" className="mt-2 text-xs text-slate-500">Wybrane województwo pokazuje tylko wydarzenia z tego regionu. Ogólnopolskie możesz dołączyć osobno.</p>
              </div>

              {/* Radius Search */}
              <div>
                <label className="flex items-center gap-2 text-sm font-semibold text-slate-700 mb-3">
                  <input
                    type="checkbox"
                    checked={useRadius}
                    onChange={(e) => {
                      setUseRadius(e.target.checked);
                      if (e.target.checked && !radiusCity) setRadiusCity(selectedCity);
                      setCitySearch('');
                      setConfirmCity(false);
                      setShowCityDropdown(false);
                      setNationwideOnly(false);
                      setIncludeNationwide(false);
                      setPage(1);
                    }}
                    className="w-4 h-4 rounded border-slate-300 text-primary-600 focus:ring-primary-500"
                  />
                  <MapPin className="w-4 h-4" />
                  Szukaj w promieniu
                </label>
                {useRadius && (
                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs text-slate-500 mb-2" htmlFor="radius-city">Miasto bazowe</label>
                      <input
                        type="text"
                        id="radius-city" value={radiusCity}
                        onChange={(e) => {
                          setRadiusCity(e.target.value);
                          setPage(1);
                        }}
                        placeholder="np. Warszawa"
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 focus:ring-2 focus:ring-primary-500 focus:border-transparent text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-500 mb-2" htmlFor="radius-km">Promień: {radiusKm} km</label>
                      <input
                        id="radius-km" type="range" aria-valuetext={`${radiusKm} km`}
                        min="5"
                        max="100"
                        step="5"
                        value={radiusKm}
                        onChange={(e) => {
                          setRadiusKm(parseFloat(e.target.value));
                          setPage(1);
                        }}
                        className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-primary-600"
                      />
                      <div className="flex justify-between text-xs text-slate-400 mt-1">
                        <span>5 km</span>
                        <span>100 km</span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
            <div className="mt-6 flex justify-end border-t border-slate-200 pt-4">
              <button type="button" onClick={toggleFilters}
                className="w-full sm:w-auto rounded-xl bg-primary-600 px-5 py-3 text-sm font-semibold text-white hover:bg-primary-700">
                {editingCity ? 'Wybierz miasto' : isFetching ? 'Pokaż wyniki' : `Pokaż wyniki (${totalCount})`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Results Section */}
      {editingCity && (
        <p role="status" className="container mx-auto px-4 py-8 text-center text-slate-700">
          <button className="font-medium text-primary-700 underline" onClick={() => cityInput.current?.focus()}>
            Wybierz miasto
          </button> lub wyczyść pole, aby zobaczyć wyniki.
        </p>
      )}
      <div hidden={editingCity} className="container mx-auto px-4 py-8" aria-busy={isFetching}>
        <p className="mb-4 text-sm text-slate-600">
          {nationwideOnly ? 'Tylko wydarzenia ogólnopolskie / w wielu lokalizacjach. Nie są przypisane do jednego województwa.'
            : hasPlaceFilter ? includeNationwide && !onlineOnly
              ? 'Wyniki obejmują wybrane miejsce oraz wydarzenia ogólnopolskie — włączono opcję „Dołącz ogólnopolskie”.'
              : 'Wyniki obejmują wybrane miejsce. Wydarzenia ogólnopolskie są pomijane.'
              : 'Wyniki ze wszystkich lokalizacji. Wybierz województwo albo osobną opcję wydarzeń ogólnopolskich.'}
        </p>
        {/* Results Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div className="flex items-center gap-3">
            <h2 className="text-xl font-semibold text-slate-900">
              {isLoading ? (
                <span className="flex items-center gap-2">
                  <Loader2 className="w-5 h-5 animate-spin" />
                  Szukam...
                </span>
              ) : (
                <>
                  Znaleziono <span className="text-primary-600">{totalCount}</span> {pluralPl(totalCount, EVENT_FORMS)}
                </>
              )}
            </h2>
            {isFetching && !isLoading && (
              <RefreshCw className="w-4 h-4 animate-spin text-slate-400" />
            )}
          </div>

          <div className="flex min-w-0 items-center gap-3">
            <select
              aria-label="Sortowanie"
              value={ordering}
              onChange={(e) => { setOrdering(e.target.value); setPage(1); }}
              className="min-w-0 px-3 py-2 rounded-lg border border-slate-200 text-sm"
            >
              {sortOptions.map(option => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>

            {/* View mode toggle */}
            <div className="flex shrink-0 border border-slate-200 rounded-lg overflow-hidden">
              <button
                onClick={() => setViewMode('grid')}
                className={`p-2.5 transition-colors ${
                  viewMode === 'grid' 
                    ? 'bg-primary-50 text-primary-600' 
                    : 'text-slate-400 hover:bg-slate-50 hover:text-slate-600'
                }`}
                aria-label="Widok siatki" aria-pressed={viewMode === 'grid'} title="Widok siatki"
              >
                <Grid className="w-5 h-5" />
              </button>
              <button
                onClick={() => setViewMode('list')}
                className={`p-2.5 transition-colors ${
                  viewMode === 'list' 
                    ? 'bg-primary-50 text-primary-600' 
                    : 'text-slate-400 hover:bg-slate-50 hover:text-slate-600'
                }`}
                aria-label="Widok listy" aria-pressed={viewMode === 'list'} title="Widok listy"
              >
                <List className="w-5 h-5" />
              </button>
            </div>
          </div>
        </div>

        {/* Active Filters Tags */}
        {hasActiveFilters && (
          <div className="flex flex-wrap gap-2 mb-6">
            {promotedOnly && (
              <button type="button" onClick={() => { setPromotedOnly(false); setPage(1); }}
                aria-label="Usuń filtr Tylko promowane"
                className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1.5 text-sm font-medium text-amber-900 hover:bg-amber-100 focus-visible:outline-2 focus-visible:outline-amber-700">
                Tylko promowane <X className="size-4" aria-hidden />
              </button>
            )}
            {nationwideOnly && <span className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-primary-50 text-primary-700 rounded-full text-sm font-medium">
              Ogólnopolskie / wiele lokalizacji
              <button onClick={toggleNationwideOnly} aria-label="Usuń filtr ogólnopolskie"><X className="w-4 h-4" /></button>
            </span>}
            {query && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-primary-50 text-primary-700 rounded-full text-sm font-medium">
                <Search className="w-3.5 h-3.5" />
                &quot;{query}&quot;
                <button aria-label="Wyczyść wyszukiwaną frazę" onClick={() => { setQuery(''); setPage(1); }} className="hover:text-primary-900">
                  <X className="w-4 h-4" />
                </button>
              </span>
            )}
            {selectedCity && !useRadius && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-primary-50 text-primary-700 rounded-full text-sm font-medium">
                <MapPin className="w-3.5 h-3.5" />
                {selectedCity}
                <button aria-label="Usuń filtr miasta" onClick={() => chooseCity('')} className="hover:text-primary-900">
                  <X className="w-4 h-4" />
                </button>
              </span>
            )}
            {useRadius && radiusCity && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-orange-50 text-orange-700 rounded-full text-sm font-medium">
                <MapPin className="w-3.5 h-3.5" />
                {radiusKm}km od {radiusCity}
                <button aria-label="Usuń filtr odległości" onClick={() => { setUseRadius(false); setPage(1); }} className="hover:text-orange-900">
                  <X className="w-4 h-4" />
                </button>
              </span>
            )}
            {selectedRegion && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-primary-50 text-primary-700 rounded-full text-sm font-medium">
                <MapPin className="w-3.5 h-3.5" />
                woj. {selectedRegion}
                <button aria-label="Usuń filtr województwa" onClick={() => { setSelectedRegion(''); setPage(1); }} className="hover:text-primary-900">
                  <X className="w-4 h-4" />
                </button>
              </span>
            )}
            {CLASSIFICATION_FIELDS.flatMap(field => classification[field].map(slug => (
              <span
                key={`${field}-${slug}`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-primary-50 text-primary-700 rounded-full text-sm font-medium"
              >
                <Tag className="w-3.5 h-3.5" />
                {findValue(dimensions, field, slug)?.name || slug}
                <button onClick={() => removeClassificationValue(field, slug)} className="hover:text-primary-900" aria-label={`Usuń filtr ${findValue(dimensions, field, slug)?.name || slug}`}>
                  <X className="w-4 h-4" />
                </button>
              </span>
            )))}
            {legacyCategories.map(categoryId => (
              <span
                key={`legacy-${categoryId}`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-primary-50 text-primary-700 rounded-full text-sm font-medium"
              >
                <Tag className="w-3.5 h-3.5" />
                {legacyCategoryName(categoryId)}
                <button
                  onClick={() => { setLegacyCategories(prev => prev.filter(id => id !== categoryId)); setPage(1); }}
                  className="hover:text-primary-900"
                  aria-label={`Usuń filtr ${legacyCategoryName(categoryId)}`}
                >
                  <X className="w-4 h-4" />
                </button>
              </span>
            ))}
            {participation.map(form => (
              <span
                key={form}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 text-emerald-700 rounded-full text-sm font-medium"
              >
                <Wifi className="w-3.5 h-3.5" />
                {getLocationTypeLabel(form)}
                <button onClick={() => toggleParticipation(form)} className="hover:text-emerald-900" aria-label={`Usuń filtr ${getLocationTypeLabel(form)}`}>
                  <X className="w-4 h-4" />
                </button>
              </span>
            ))}
            {datePreset && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-primary-50 text-primary-700 rounded-full text-sm font-medium">
                <Calendar className="w-3.5 h-3.5" />
                {datePresets.find(p => p.value === datePreset)?.label}
                <button aria-label="Usuń filtr terminu" onClick={clearDatePreset} className="hover:text-primary-900">
                  <X className="w-4 h-4" />
                </button>
              </span>
            )}
            {!datePreset && (dateFrom || dateTo) && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-primary-50 text-primary-700 rounded-full text-sm font-medium">
                <Calendar className="w-3.5 h-3.5" />
                {dateFrom && `od ${format(new Date(dateFrom), 'd MMM', { locale: pl })}`}
                {dateFrom && dateTo && ' – '}
                {dateTo && `do ${format(new Date(dateTo), 'd MMM', { locale: pl })}`}
                <button aria-label="Usuń zakres dat" onClick={() => { setDateFrom(''); setDateTo(''); setPage(1); }} className="hover:text-primary-900">
                  <X className="w-4 h-4" />
                </button>
              </span>
            )}
            {eventType && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-primary-50 text-primary-700 rounded-full text-sm font-medium">
                {eventTypeOptions.find(o => o.value === eventType)?.label}
                <button aria-label="Usuń filtr ceny" onClick={() => { setEventType(''); setPage(1); }} className="hover:text-primary-900">
                  <X className="w-4 h-4" />
                </button>
              </span>
            )}
            {onlineOnly && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 text-emerald-700 rounded-full text-sm font-medium">
                <Wifi className="w-3.5 h-3.5" />
                Online, hybrydowe i transmisje
                <button aria-label="Usuń filtr online" onClick={() => { setOnlineOnly(false); setPage(1); }} className="hover:text-emerald-900">
                  <X className="w-4 h-4" />
                </button>
              </span>
            )}
          </div>
        )}

        {/* Results Grid/List */}
        {isLoading ? (
          <div className={viewMode === 'grid' 
            ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6'
            : 'space-y-4'
          }>
            {[...Array(8)].map((_, i) => (
              <EventCardSkeleton key={i} />
            ))}
          </div>
        ) : events.length > 0 ? (
          <>
            {viewMode === 'grid' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                {events.map((event: EventListItem, index) => (
                  <Fragment key={event.id}>
                    {index === resourceIndex && <ResourceSectionHeader className="col-span-full" />}
                    <EventCard event={event} />
                  </Fragment>
                ))}
              </div>
            ) : (
              <div className="space-y-4">
                {events.map((event: EventListItem, index) => (
                  <Fragment key={event.id}>
                    {index === resourceIndex && <ResourceSectionHeader />}
                    <EventListItemCard event={event} />
                  </Fragment>
                ))}
              </div>
            )}

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="mt-12 flex justify-center">
                <nav aria-label="Strony wyników" className="flex max-w-full items-center gap-1 text-sm sm:text-base">
                  <button
                    onClick={() => setPage(Math.max(1, page - 1))}
                    disabled={page === 1}
                    className="shrink-0 px-2 sm:px-4 py-2 min-h-11 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Poprzednia
                  </button>
                  <select
                    aria-label="Strona wyników"
                    value={page}
                    onChange={e => setPage(Number(e.target.value))}
                    className="sm:hidden min-w-0 min-h-11 rounded-lg border border-primary-200 bg-primary-50 px-2 font-medium text-primary-800"
                  >
                    {Array.from({ length: totalPages }, (_, i) => (
                      <option key={i + 1} value={i + 1}>{i + 1} / {totalPages}</option>
                    ))}
                  </select>

                  {/* Page numbers */}
                  {Array.from({ length: totalPages }, (_, i) => i + 1)
                    .filter(p => p === 1 || p === totalPages || Math.abs(p - page) <= 1)
                    .map((p, idx, arr) => (
                      <span key={p} className="hidden sm:flex items-center">
                        {idx > 0 && arr[idx - 1] !== p - 1 && (
                          <span className="px-2 text-slate-400">...</span>
                        )}
                        <button
                          onClick={() => setPage(p)}
                          className={`w-10 h-10 rounded-lg font-medium transition-colors ${
                            p === page
                              ? 'bg-primary-600 text-white'
                              : 'text-slate-600 hover:bg-slate-100'
                          }`}
                        >
                          {p}
                        </button>
                      </span>
                    ))
                  }
                  <button
                    onClick={() => setPage(Math.min(totalPages, page + 1))}
                    disabled={page === totalPages}
                    className="shrink-0 px-2 sm:px-4 py-2 min-h-11 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Następna
                  </button>
                </nav>
              </div>
            )}
          </>
        ) : (
          <div className="bg-white rounded-2xl shadow-sm p-12 text-center">
            <div className="w-20 h-20 mx-auto mb-6 rounded-full bg-slate-100 flex items-center justify-center">
              <Search className="w-10 h-10 text-slate-300" />
            </div>
            <h3 className="text-xl font-semibold text-slate-900 mb-3">
              Brak wyników
            </h3>
            <p className="text-slate-500 mb-6 max-w-md mx-auto">
              Nie znaleziono wydarzeń spełniających podane kryteria. 
              Spróbuj zmienić filtry lub wyszukaj coś innego.
            </p>
            {hasActiveFilters && (
              <button 
                onClick={clearFilters} 
                className="inline-flex items-center gap-2 px-6 py-3 bg-primary-600 hover:bg-primary-700 text-white font-semibold rounded-xl transition-colors"
              >
                <RefreshCw className="w-4 h-4" />
                Wyczyść filtry i szukaj ponownie
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function ResourceSectionHeader({ className = '' }: { className?: string }) {
  return (
    <div className={`border-t border-slate-200 pt-6 ${className}`}>
      <h3 className="text-lg font-semibold text-slate-900">Materiały i zasoby bez terminu</h3>
      <p className="mt-1 text-sm text-slate-500">
        Aplikacje, media i wydarzenia trwające cały czas — bez konkretnego terminu.
      </p>
    </div>
  );
}

// List view event card
function EventListItemCard({ event }: { event: EventListItem }) {
  const formattedDate = formatEventWhen(event);
  const promotionBadges = {
    gold: { label: 'Wyróżnione', className: 'bg-gradient-to-r from-amber-400 to-yellow-500 text-amber-900' },
    silver: { label: 'Promowane', className: 'bg-gradient-to-r from-slate-300 to-slate-400 text-slate-800' },
    bronze: { label: 'Promowane', className: 'bg-gradient-to-r from-orange-300 to-orange-400 text-orange-900' },
  };

  return (
    <WatchableEventLink event={event}
      href={`/wydarzenia/${event.slug}`}
      className="block bg-white rounded-xl shadow-sm border border-slate-100 overflow-hidden hover:shadow-md hover:border-slate-200 transition-all group"
    >
      <div className="flex flex-col sm:flex-row">
        {/* Image */}
        <div className="relative sm:w-48 md:w-56 h-40 sm:h-auto flex-shrink-0 bg-slate-100 overflow-hidden">
          {event.image_thumbnail ? (
            <EventPoster
              src={event.image_thumbnail}
              alt={event.title}
              sizes="(max-width: 640px) 100vw, 224px"
            />
          ) : (
            <div className="absolute inset-0 bg-gradient-to-br from-primary-100 to-primary-200 flex items-center justify-center">
              <Calendar className="w-10 h-10 text-primary-400" />
            </div>
          )}
        </div>

        {/* Content */}
        <div className="flex-1 p-4 sm:p-5 pr-14 sm:pr-16 flex flex-col justify-between">
          <div>
            {/* Plakietki i kategorie — obok plakatu, żeby nie zasłaniały jego treści */}
            <div className="flex flex-wrap gap-1.5 mb-2">
              {event.promotion_level && (
                <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${promotionBadges[event.promotion_level].className}`}>
                  {promotionBadges[event.promotion_level].label}
                </span>
              )}
              {getRemoteLabel(event) && (
                <span className="px-2 py-0.5 bg-emerald-500 text-white rounded-full text-xs font-semibold flex items-center gap-1">
                  <Wifi className="w-3 h-3" />
                  {getRemoteLabel(event)}
                </span>
              )}
              {(event.event_types?.length ? event.event_types : event.resource_types || []).slice(0, 3).map(value => (
                <span
                  key={value.slug}
                  className="px-2 py-0.5 bg-slate-100 text-slate-600 rounded text-xs font-medium"
                >
                  {value.name}
                </span>
              ))}
            </div>
            {/* Title */}
            <h3 className="font-semibold text-lg text-slate-900 group-hover:text-primary-600 transition-colors line-clamp-2 mb-2">
              {event.title}
            </h3>
          </div>

          {/* Meta */}
          <div className="flex flex-wrap items-center gap-4 text-sm text-slate-500">
            <span className="flex items-center gap-1.5">
              <Calendar className="w-4 h-4" />
              {formattedDate}
            </span>
            {getPlaceLabel(event, true) && (
              <span className="flex items-center gap-1.5">
                <MapPin className="w-4 h-4" />
                {getPlaceLabel(event, true)}
              </span>
            )}
            {event.event_type === 'free' && (
              <span className="px-2 py-0.5 bg-green-100 text-green-700 rounded-full text-xs font-medium">
                Bezpłatne
              </span>
            )}
            {event.event_type === 'voluntary' && (
              <span className="px-2 py-0.5 bg-blue-100 text-blue-700 rounded-full text-xs font-medium">
                Dobrowolna wpłata
              </span>
            )}
            {event.event_type === 'ask_organizer' && (
              <span className="px-2 py-0.5 bg-amber-100 text-amber-700 rounded-full text-xs font-medium">
                Cena: zapytaj Organizatora
              </span>
            )}
          </div>
        </div>
      </div>
    </WatchableEventLink>
  );
}

// Main export with Suspense boundary
export default function SearchPage({ initialResults, initialResultsKey, initialClassification }: SearchPageContentProps) {
  return (
    <Suspense fallback={
      <div className="min-h-screen bg-gradient-to-b from-slate-50 to-white">
        <div className="bg-gradient-to-r from-primary-600 to-primary-700 py-12">
          <div className="container mx-auto px-4">
            <div className="max-w-4xl mx-auto text-center mb-8">
              <div className="h-10 w-64 mx-auto bg-white/20 rounded-lg animate-pulse mb-3" />
              <div className="h-6 w-96 max-w-full mx-auto bg-white/10 rounded-lg animate-pulse" />
            </div>
            <div className="max-w-4xl mx-auto">
              <div className="bg-white rounded-2xl shadow-xl p-6 h-20 animate-pulse" />
            </div>
          </div>
        </div>
        <div className="container mx-auto px-4 py-8">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {[...Array(8)].map((_, i) => (
              <EventCardSkeleton key={i} />
            ))}
          </div>
        </div>
      </div>
    }>
      <SearchPageContent initialResults={initialResults} initialResultsKey={initialResultsKey} initialClassification={initialClassification} />
    </Suspense>
  );
}
