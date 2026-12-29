'use client';

import { AccountHeader, account } from '@/components/account/AccountHeader';

import { OrganizerGuide } from '@/components/organizer/OrganizerGuide';
import { Suspense, useState, useEffect, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { format, parseISO } from 'date-fns';
import { pl } from 'date-fns/locale';
import {
  Calendar, MapPin, Users, Edit, Trash2, Eye,
  Plus, Search, Star, AlertCircle, Clock,
  ChevronLeft, ChevronRight, CalendarX, Megaphone,
  FileText, FileChartColumn, EyeOff, Lock, CheckCircle, Ticket,
  ChevronDown, BarChart3, ImagePlus, Settings, ScanLine, Newspaper, Award, GraduationCap
} from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { promotionLevel, promotionLogin, promotionNames, withPromotionPlan } from '@/lib/promotionSelection';
import { eventsApi } from '@/lib/api/events';
import { apiClient, getErrorMessage } from '@/lib/api/client';
import { useAuthStore, useHydration } from '@/stores/authStore';
import toast from 'react-hot-toast';
import { getOrganizerStatus, matchesOrganizerFilter, type OrganizerFilter } from '@/lib/organizerStatus';
import { OrganizerEventStatus } from '@/components/events/OrganizerEventStatus';
import { EventPoster } from '@/components/events/EventPoster';
import { materialAccess, noMeeting } from './promocja/eligibility';
import type { EventStatus, EventListItem } from '@/types';

type TabType = OrganizerFilter;

const ITEMS_PER_PAGE = 10;
const EMPTY_EVENTS: EventListItem[] = [];

function PromotionReportLink({ event, userId }: { event: EventListItem; userId: number }) {
  const promo = event.promotion;
  const listedId = promo?.payment_status === 'paid' && (promo.status === 'active' || promo.status === 'expired')
    ? promo.promotion_id : null;

  // Kolejna próba zakupu może zasłonić zakończoną kampanię na liście wydarzeń.
  const { data } = useQuery({
    queryKey: ['event-promotion', String(event.id), userId],
    queryFn: async () => (await apiClient.get<{ report_promotion_id: number | null }>(`/events/${event.id}/promote/`)).data,
    enabled: !!promo && !listedId,
    staleTime: 60_000,
    retry: false,
  });
  const reportId = listedId ?? data?.report_promotion_id;
  if (!reportId || !Number.isSafeInteger(reportId) || reportId < 1) return null;

  return (
    <Link
      href={`/moje-wydarzenia/${event.id}/promuj?raport=${reportId}#campaign-results`}
      prefetch={false}
      className={account.primary}
    >
      <FileChartColumn className="h-4 w-4 shrink-0" aria-hidden />
      Raport promocji
    </Link>
  );
}

function MaterialAction({ event, owner }: { event: EventListItem; owner: number }) {
  const access = materialAccess(event, owner);
  if (access === 'noMeeting') return <span className="text-sm text-slate-700">{noMeeting}</span>;
  if (access !== 'available') return null;
  return <Link href={'/moje-wydarzenia/promocja?wydarzenie=' + event.id} prefetch={false}
    className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 hover:bg-sky-100 text-sky-800 px-3 py-2 text-sm font-medium transition-colors">
    <ImagePlus size={16} aria-hidden /> Materiały i QR
  </Link>;
}

export default function MyEventsPage() {
  return <Suspense fallback={null}><MyEventsContent /></Suspense>;
}

function MyEventsContent() {
  const params = useSearchParams();
  const plan = promotionLevel(params.get('plan'));
  const router = useRouter();
  const { isAuthenticated, user, isOrganizer } = useAuthStore();
  const hydrated = useHydration();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<TabType>(plan ? 'public' : 'all');
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [deleteConfirmId, setDeleteConfirmId] = useState<number | null>(null);
  const [statusMenuOpen, setStatusMenuOpen] = useState<number | null>(null);

  // Redirect if not authenticated
  useEffect(() => {
    if (hydrated && !isAuthenticated) {
      const entry = new URLSearchParams(window.location.search).get('przewodnik');
      const guide = entry === 'start' || entry === 'kroki' ? '?przewodnik=' + entry : '';
      router.push(promotionLogin(plan ? withPromotionPlan('/moje-wydarzenia', plan) : '/moje-wydarzenia' + guide));
    }
  }, [hydrated, isAuthenticated, router, plan]);

  // Reset page when tab or search changes
  useEffect(() => {
    setCurrentPage(1);
  }, [activeTab, searchQuery]);

  // Close status menu when clicking outside
  useEffect(() => {
    const handleClickOutside = () => setStatusMenuOpen(null);
    if (statusMenuOpen !== null) {
      document.addEventListener('click', handleClickOutside);
      return () => document.removeEventListener('click', handleClickOutside);
    }
  }, [statusMenuOpen]);

  // Pobierz wydarzenia użytkownika
  const { data: eventsData, isLoading, error } = useQuery({
    queryKey: ['my-events', 'all', user?.id],
    queryFn: () => eventsApi.getAllMyEvents(),
    enabled: hydrated && isAuthenticated,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
    refetchInterval: 60000,
  });

  // Mutacja usuwania
  const deleteMutation = useMutation({
    mutationFn: eventsApi.deleteEvent,
    onSuccess: () => {
      toast.success('Wydarzenie zostało usunięte');
      queryClient.invalidateQueries({ queryKey: ['my-events'] });
      queryClient.invalidateQueries({ queryKey: ['event'] });
      setDeleteConfirmId(null);
    },
    onError: (error) => {
      toast.error(getErrorMessage(error, 'Nie udało się usunąć wydarzenia'));
      setDeleteConfirmId(null);
    },
  });

  // Mutacja zmiany statusu
  const changeStatusMutation = useMutation({
    mutationFn: async ({ eventId, status }: { eventId: number; status: string }) => {
      const response = await apiClient.post(`/events/${eventId}/change-status/`, { status });
      return response.data;
    },
    onSuccess: (data) => {
      toast.success(data.message || 'Status został zmieniony');
      queryClient.invalidateQueries({ queryKey: ['my-events'] });
      queryClient.invalidateQueries({ queryKey: ['event'] });
      queryClient.invalidateQueries({ queryKey: ['events'] });
      setStatusMenuOpen(null);
    },
    onError: (error: any) => {
      toast.error(getErrorMessage(error, 'Nie udało się zmienić statusu'));
      setStatusMenuOpen(null);
    },
  });

  const allEvents = eventsData || EMPTY_EVENTS;

  const statusOptions = [
    { value: 'pending' as EventStatus, label: 'Wyślij do moderacji', icon: Clock, color: 'text-amber-800' },
    { value: 'public' as EventStatus, label: 'Opublikuj', icon: CheckCircle, color: 'text-green-800' },
    { value: 'draft' as EventStatus, label: 'Zapisz jako szkic', icon: FileText, color: 'text-slate-600' },
    { value: 'hidden' as EventStatus, label: 'Ukryj', icon: EyeOff, color: 'text-purple-800' },
    { value: 'closed' as EventStatus, label: 'Zamknij', icon: Lock, color: 'text-red-800' },
  ];

  const handleStatusChange = (eventId: number, newStatus: EventStatus) => {
    changeStatusMutation.mutate({ eventId, status: newStatus });
  };

  // Te same statusy odpowiadają za etykiety, liczniki i filtry.
  const counts = useMemo(() => {
    return {
      public: allEvents.filter(e => matchesOrganizerFilter(e, 'public')).length,
      pending: allEvents.filter(e => matchesOrganizerFilter(e, 'pending')).length,
      rejected: allEvents.filter(e => matchesOrganizerFilter(e, 'rejected')).length,
      ended: allEvents.filter(e => matchesOrganizerFilter(e, 'ended')).length,
      promoted: allEvents.filter(e => matchesOrganizerFilter(e, 'promoted')).length,
      all: allEvents.length,
    };
  }, [allEvents]);

  // Filtruj wydarzenia - używamy logiki z eventUtils
  const filteredEvents = useMemo(() => {
    return allEvents.filter(event => {
      const matchesSearch = event.title.toLowerCase().includes(searchQuery.toLowerCase());
      return matchesSearch && matchesOrganizerFilter(event, activeTab);
    });
  }, [allEvents, activeTab, searchQuery]);

  // Pagination
  const totalPages = Math.ceil(filteredEvents.length / ITEMS_PER_PAGE);
  useEffect(() => {
    setCurrentPage(page => Math.min(page, Math.max(1, totalPages)));
  }, [totalPages]);
  const paginatedEvents = filteredEvents.slice(
    (currentPage - 1) * ITEMS_PER_PAGE,
    currentPage * ITEMS_PER_PAGE
  );

  const handleDelete = (eventId: number) => {
    deleteMutation.mutate(eventId);
  };

  if (!hydrated || !isAuthenticated) {
    return null;
  }

  const tabs = [
    { id: 'all' as TabType, label: 'Wszystkie', count: counts.all, icon: FileText },
    { id: 'public' as TabType, label: 'Opublikowane', count: counts.public, icon: CheckCircle },
    { id: 'pending' as TabType, label: 'Do moderacji', count: counts.pending, icon: Clock },
    { id: 'rejected' as TabType, label: 'Do poprawy', count: counts.rejected, icon: AlertCircle },
    { id: 'ended' as TabType, label: 'Zakończone', count: counts.ended, icon: CalendarX },
    { id: 'promoted' as TabType, label: 'Promowane', count: counts.promoted, icon: Megaphone },
  ];

  return (
    <div className={account.page}>
      <div className={account.wrap}>
        <AccountHeader section="events">
          <Link data-guide="new-event" href="/wydarzenia/dodaj" className={account.primary}>
            <Plus className="w-5 h-5" /> Dodaj wydarzenie
          </Link>
          {isOrganizer() && user?.id && !isLoading && <OrganizerGuide section="events" owner={user.id} />}
        </AccountHeader>
        <nav className={account.shortcuts} aria-label="Narzędzia organizatora">
          {isOrganizer() && (
            <>
              <Link data-guide="growth" href="/moje-wydarzenia/statystyki" prefetch={false}>
                <BarChart3 className="h-5 w-5 shrink-0" aria-hidden /> Centrum Rozwoju Organizatora
              </Link>
              <Link href="/bilety/organizator/centrum" prefetch={false}>
                <Ticket size={19} aria-hidden className="shrink-0" /> Centrum sprzedaży biletów
              </Link>
              <Link href="/moje-wydarzenia/statystyki#odznaki" prefetch={false}>
                <Award size={19} aria-hidden /> Moje odznaki
              </Link>
              <Link data-guide="academy" href="/moje-wydarzenia/akademia" prefetch={false}>
                <GraduationCap size={19} aria-hidden /> Akademia organizatora
              </Link>
              <Link data-guide="press" href="/dla-mediow?pressTab=mine">
                <Newspaper className="w-5 h-5 shrink-0" aria-hidden /> Moje materiały prasowe
              </Link>
            </>
          )}
          <Link href="/spolecznosc-organizatorow">
            <Users className="w-5 h-5" /> Społeczność organizatorów
          </Link>
        </nav>

        {plan && (
          <section aria-label="Wybrana promocja" className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4">
            <div className="min-w-0 flex-1 basis-64">
              <h2 className="flex items-center gap-2 font-bold text-amber-800">
                <Megaphone size={18} aria-hidden /> Wybrany pakiet {promotionNames[plan]}
              </h2>
              <p className="mt-1 text-sm leading-6 text-slate-700">
                {isOrganizer() || user?.is_staff
                  ? 'Przy opublikowanym wydarzeniu wybierz „Płatna promocja”. Jeśli promocja już trwa, wybierz „Zmień pakiet promocji”.'
                  : 'Do promowania wydarzeń potrzebujesz zatwierdzonego konta organizatora.'}
              </p>
            </div>
            <div className="flex flex-wrap gap-3 text-sm font-semibold text-amber-800">
              {!isOrganizer() && !user?.is_staff && <Link href="/zostan-organizatorem" className="inline-flex min-h-11 items-center hover:underline">Zostań organizatorem</Link>}
              <Link href="/promocja#pakiety" className="inline-flex min-h-11 items-center hover:underline">Zmień pakiet</Link>
              <Link href="/moje-wydarzenia" onClick={() => setActiveTab('all')} className="inline-flex min-h-11 items-center hover:underline">Anuluj wybór</Link>
            </div>
          </section>
        )}

        <div className={[account.panel, 'mb-5'].join(' ')}>
          <nav aria-label="Filtruj wydarzenia" className={[account.tabs, account.eventTabs].join(' ')}>
            {tabs.map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  data-guide={tab.id === 'pending' ? 'moderation' : tab.id === 'rejected' ? 'corrections' : undefined}
                  aria-pressed={activeTab === tab.id}
                  onClick={() => setActiveTab(tab.id)}
                >
                  <Icon aria-hidden className="w-4 h-4" />
                  <span>{tab.label}</span>
                  <span className={account.count}>{tab.count}</span>
                </button>
              );
            })}
          </nav>

          <div className="border-t border-slate-100 p-3 sm:p-4">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-500" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                data-guide="find-event" aria-label="Szukaj po tytule wydarzenia" placeholder="Szukaj po tytule wydarzenia..."
                className={[account.field, account.search].join(' ')}
              />
            </div>
          </div>
        </div>

        {/* Events List */}
        {isLoading ? (
          <div className="space-y-4">
            {[...Array(3)].map((_, i) => (
              <div key={i} className="bg-white rounded-2xl border border-slate-200 p-6 animate-pulse">
                <div className="flex gap-4">
                  <div className="w-32 h-32 bg-slate-100 rounded-xl" />
                  <div className="flex-1">
                    <div className="h-5 bg-slate-100 rounded w-1/3 mb-3" />
                    <div className="h-4 bg-slate-100 rounded w-1/4 mb-2" />
                    <div className="h-4 bg-slate-100 rounded w-1/5" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="bg-red-50 border border-red-200 rounded-2xl p-8 text-center">
            <AlertCircle className="w-12 h-12 mx-auto mb-4 text-red-800" />
            <h3 className="text-lg font-medium text-red-800 mb-2">Błąd ładowania</h3>
            <p className="text-slate-600">Nie udało się załadować wydarzeń. Spróbuj ponownie później.</p>
          </div>
        ) : paginatedEvents.length > 0 ? (
          <>
            <div className="space-y-4">
              {paginatedEvents.map((event) => (
                <div
                  key={event.id}
                  className={[account.panel, 'transition-colors hover:border-sky-300'].join(' ')}
                >
                  <div className="p-4 sm:p-6">
                    <div className="flex flex-col sm:flex-row gap-4">
                      {/* Event Image */}
                      <div className={event.image
                      ? 'relative w-full sm:w-36 h-40 sm:h-48 rounded-xl overflow-hidden bg-sky-50 shrink-0'
                      : 'hidden sm:flex w-36 h-36 rounded-xl bg-sky-50 shrink-0'}>
                        {event.image ? (
                          <EventPoster src={event.image} alt={event.title} sizes="(max-width: 640px) 100vw, 144px" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-gray-600">
                            <Calendar className="w-12 h-12" />
                          </div>
                        )}
                      </div>

                      {/* Event Info */}
                      <div className="flex-1 min-w-0">
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                          <div className="flex-1">
                            {/* Title */}
                            <h3 className="text-xl font-semibold text-slate-900 leading-snug">
                              {event.title}
                            </h3>
                            <div className="mt-3">
                              <OrganizerEventStatus event={event} />
                            </div>

                            {/* Date & Location */}
                            <div className="mt-2 space-y-1">
                              <div className="flex items-center gap-2 text-sm text-slate-600">
                                <Calendar className="w-4 h-4 text-sky-700" />
                                <span>
                                  {event.is_permanent ? 'Wydarzenie stałe' : format(parseISO(event.start_date), event.start_time_unknown ? 'd MMMM yyyy' : 'd MMMM yyyy, HH:mm', { locale: pl })}
                                </span>
                              </div>
                              {event.location && (
                                <div className="flex items-center gap-2 text-sm text-slate-600">
                                  <MapPin className="w-4 h-4 text-sky-700" />
                                  <span>{event.location.address ? `${event.location.address}, ` : ''}{event.location.city}</span>
                                </div>
                              )}
                              {event.location_type === 'nationwide' && (
                                <div className="flex items-center gap-2 text-sm text-slate-600">
                                  <MapPin className="w-4 h-4 text-sky-700" />
                                  <span>Ogólnopolskie · wiele lokalizacji</span>
                                </div>
                              )}
                            </div>

                            {/* Stats */}
                            <div className="mt-3 flex flex-wrap items-center gap-4 text-sm">
                              {event.event_type === 'platform' ? (
                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sky-800">
                                  <Ticket className="h-4 w-4" aria-hidden />
                                  {event.ticket_counts ? <>
                                    <span>Kupujący {event.ticket_counts.buyers}</span>
                                    <span>Zamówienia {event.ticket_counts.orders}</span>
                                    <span>Bilety {event.ticket_counts.tickets}</span>
                                    <span>Wejścia {event.ticket_counts.entries}</span>
                                  </> : <span>Bilety IK</span>}
                                </div>
                              ) : (
                                <div className="flex items-center gap-1.5 text-slate-600">
                                  <Users className="w-4 h-4" />
                                  <span>{event.registrations_count || 0} zapisanych</span>
                                </div>
                              )}
                              <div className="flex items-center gap-1.5 text-slate-600">
                                <Eye className="w-4 h-4" />
                                <span title="Wejścia w szczegóły wydarzenia z całego okresu; jedna sesja lub konto raz na 30 minut">{event.views_count ?? 0} wejść w szczegóły (łącznie)</span>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Action Buttons */}
                    <div className={account.eventActions}>
                      <Link
                        href={`/wydarzenia/${event.slug}`}
                        className={account.secondary}
                      >
                        <Eye className="w-4 h-4" />
                        Zobacz
                      </Link>
                      <Link
                        data-guide="edit-event" href={`/moje-wydarzenia/${event.id}/edytuj`}
                        className={account.secondary}
                      >
                        <Edit className="w-4 h-4" />
                        Edytuj
                      </Link>
                      <Link
                        data-guide="registrations" href={event.event_type === 'platform'
                          ? `/bilety/organizator/zarzadzaj/${event.id}/zamowienia`
                          : `/moje-wydarzenia/${event.id}/rejestracje`}
                        className={account.secondary}
                      >
                        {event.event_type === 'platform'
                          ? <><Ticket className="w-4 h-4" />Zamówienia i bilety</>
                          : <><Users className="w-4 h-4" />Rejestracje</>}
                      </Link>
                      <Link
                        href={`/moje-wydarzenia/${event.id}/statystyki`}
                        className={account.secondary}
                      >
                        <BarChart3 className="w-4 h-4" />
                        Statystyki
                      </Link>
                      {isOrganizer() && user?.id && event.promotion && (
                        <PromotionReportLink event={event} userId={user.id} />
                      )}
                      {event.event_type === 'platform' && <Link
                        href={`/bilety/organizator/zarzadzaj/${event.id}/bramki`}
                        prefetch={false}
                        className="inline-flex min-h-11 items-center gap-1.5 px-3 py-2 text-sm font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors"
                      >
                        <ScanLine className="h-4 w-4" aria-hidden />
                        Obsługa wejść
                      </Link>}

                      {/* Status Dropdown */}
                      {getOrganizerStatus(event).allowed_transitions.some(value => value !== event.status) && (
                        <div className="relative">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setStatusMenuOpen(statusMenuOpen === event.id ? null : event.id);
                            }}
                            className={account.secondary}
                            aria-expanded={statusMenuOpen === event.id}
                            aria-controls={`event-status-options-${event.id}`}
                          >
                            <Settings className="w-4 h-4" />
                            Zmień status
                            <ChevronDown className="w-3 h-3" />
                          </button>

                          {statusMenuOpen === event.id && (
                            <div
                              id={`event-status-options-${event.id}`}
                              className="absolute right-0 bottom-full mb-2 z-50 w-56 bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden"
                              onClick={(e) => e.stopPropagation()}
                            >
                              {statusOptions.filter(option => option.value !== event.status && getOrganizerStatus(event).allowed_transitions.includes(option.value)).map((option) => {
                                const Icon = option.icon;
                                return (
                                  <button
                                    key={option.value}
                                    onClick={() => handleStatusChange(event.id, option.value)}
                                    disabled={changeStatusMutation.isPending}
                                    className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-left transition-colors text-slate-700 hover:bg-sky-100 disabled:opacity-50"
                                  >
                                    <Icon className={`w-4 h-4 ${option.color}`} />
                                    <span>{option.label}</span>
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}

                      {isOrganizer() && user?.id && <MaterialAction event={event} owner={user.id} />}
                      {/* Promote button - for public events */}
                      {getOrganizerStatus(event).code === 'public' && !event.is_promoted && (
                        <Link
                          href={withPromotionPlan(`/moje-wydarzenia/${event.id}/promuj`, plan)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg transition-colors"
                        >
                          <Megaphone className="w-4 h-4" />
                          Płatna promocja
                        </Link>
                      )}
                      {event.status === 'public' && event.is_promoted && (
                        <Link
                          href={withPromotionPlan(`/moje-wydarzenia/${event.id}/promuj`, plan)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-yellow-800 bg-yellow-50 hover:bg-yellow-100 border border-yellow-200 rounded-lg transition-colors"
                        >
                          <Star className="w-4 h-4" />
                          Zmień pakiet promocji
                        </Link>
                      )}

                      {/* Delete button */}
                      {deleteConfirmId === event.id ? (
                        <div className="flex flex-wrap items-center gap-2 ml-auto col-span-full">
                          <span className="text-sm text-red-800">Na pewno?</span>
                          <button
                            onClick={() => handleDelete(event.id)}
                            disabled={deleteMutation.isPending}
                            className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors disabled:opacity-50"
                          >
                            {deleteMutation.isPending ? 'Usuwanie...' : 'Tak, usuń'}
                          </button>
                          <button
                            onClick={() => setDeleteConfirmId(null)}
                            className={account.secondary}
                          >
                            Anuluj
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => setDeleteConfirmId(event.id)}
                          className={[account.danger, 'ml-auto'].join(' ')}
                        >
                          <Trash2 className="w-4 h-4" />
                          Usuń
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="mt-8 flex flex-wrap items-center justify-center gap-1 sm:gap-2">
                <button
                  onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                  disabled={currentPage === 1}
                  className="inline-flex items-center justify-center w-10 h-10 rounded-lg bg-white border border-slate-200 text-slate-600 hover:text-sky-800 hover:border-sky-400 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>

                {Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => {
                  // Show first page, last page, current page, and pages around current
                  const showPage = page === 1 || page === totalPages ||
                    (page >= currentPage - 1 && page <= currentPage + 1);
                  const showEllipsis = page === currentPage - 2 || page === currentPage + 2;

                  if (showEllipsis && totalPages > 5) {
                    return (
                      <span key={page} className="px-2 text-slate-500">...</span>
                    );
                  }

                  if (!showPage && totalPages > 5) return null;

                  return (
                    <button
                      key={page}
                      onClick={() => setCurrentPage(page)}
                      className={`inline-flex items-center justify-center w-10 h-10 rounded-lg font-medium transition-colors ${
                        currentPage === page
                          ? 'bg-sky-700 text-white'
                          : 'bg-white border border-slate-200 text-slate-600 hover:text-sky-800 hover:border-sky-400'
                      }`}
                    >
                      {page}
                    </button>
                  );
                })}

                <button
                  onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                  disabled={currentPage === totalPages}
                  className="inline-flex items-center justify-center w-10 h-10 rounded-lg bg-white border border-slate-200 text-slate-600 hover:text-sky-800 hover:border-sky-400 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </div>
            )}
          </>
        ) : (
          /* Empty State */
          <div className={[account.panel, account.empty].join(' ')}>
            <div>
              <CalendarX className="w-8 h-8" />
            </div>
            <h3>
              {searchQuery ? 'Brak wyników' : 'Brak wydarzeń'}
            </h3>
            <p className="text-slate-600 mb-6 max-w-md mx-auto">
              {searchQuery
                ? 'Nie znaleziono wydarzeń pasujących do wyszukiwania. Spróbuj zmienić kryteria.'
                : activeTab === 'all'
                  ? 'Nie masz jeszcze żadnych wydarzeń. Zacznij od dodania pierwszego!'
                  : 'Nie masz wydarzeń o wybranym statusie. Wybierz „Wszystkie”, aby zobaczyć całą listę.'
              }
            </p>
            {!searchQuery && activeTab === 'all' && (
              <Link
                href="/wydarzenia/dodaj"
                className={account.primary}
              >
                <Plus className="w-5 h-5" />
                Dodaj pierwsze wydarzenie
              </Link>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
