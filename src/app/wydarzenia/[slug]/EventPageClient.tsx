'use client';
import { checkoutBlock, TICKET_SALES_ENABLED, ticketLimit } from '@/lib/ticketSales';
import { useTicketCatalog } from '@/app/bilety/useTicketCatalog';

import { FIELD_LABELS, searchHref } from '@/lib/classification';
import { use, useEffect, useState, type MouseEvent } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { notFound, useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';
import {
  Calendar,
  Clock,
  MapPin,
  User,
  Share2,
  Ticket,
  ExternalLink,
  Wifi,
  ArrowLeft,
  Tag,
  AlertTriangle,
  CheckCircle,
  Settings,
  Edit,
  TrendingUp,
  Users,
  Mail,
  Facebook,
  Twitter,
  MessageCircle,
  Crown,
  Award,
  Medal,
  Globe,
  MapPinned
} from 'lucide-react';
import { format } from 'date-fns';
import { pl } from 'date-fns/locale';
import { warsawClock, warsawDate } from '@/lib/ticketTime';
import { clsx } from 'clsx';
import { useEvent, useRegisterForEvent, useCancelRegistration } from '@/hooks/useEvents';
import { useAuth } from '@/hooks/useAuth';
import { useQuery } from '@tanstack/react-query';
import { apiClient } from '@/lib/api/client';
import { getBackendUrl, getPublicApiBaseUrl } from '@/lib/env';
import toast from 'react-hot-toast';
import { OrganizerEventStatus } from '@/components/events/OrganizerEventStatus';
import { WatchButton } from '@/components/initiative/WatchButtons';
import { useEventViewTracking } from '@/hooks/useEventViewTracking';
import { trackEventInteraction } from '@/lib/event-tracking';
import {
  isEventExpired,
  isEventOngoing,
  isEventUpcoming,
  canRegister as canRegisterCheck,
  canPromote as canPromoteCheck,
  areTicketsAvailable,
  getEffectiveStatus,
  getLocationType,
  needsOnlineLink,
  needsVenue
} from '@/lib/eventUtils';
import { StatusBadgeLight, EventStateBadge } from '@/components/StatusBadge';
import { signupLink, registrationUrl } from '@/lib/eventRegistration';
import { linkifyHtml } from '@/lib/utils/linkify';
import { formatPln } from '@/lib/utils/polish';
import { markScrollRestore, returnLabel, takeReturnContext, type ReturnContext } from '@/lib/returnContext';
import type { Event, EventType, LocationType } from '@/types';

const LeafletMap = dynamic(() => import('@/components/maps/LeafletMap'), { ssr: false });

// Formy uczestnictwa, w których można dołączyć zdalnie (hybrydowe pokazuje też adres).
const REMOTE_PARTICIPATION: Partial<Record<LocationType, { title: string; description: string; cta: string }>> = {
  online: { title: 'Wydarzenie online', description: 'To wydarzenie odbywa się w internecie', cta: 'Przejdź do wydarzenia online' },
  hybrid: { title: 'Na miejscu i online', description: 'Możesz przyjść na miejsce albo dołączyć przez internet', cta: 'Dołącz online' },
  broadcast: { title: 'Transmisja', description: 'Wydarzenie można oglądać na żywo w internecie', cta: 'Oglądaj transmisję' },
};

interface EventPageProps {
  params: Promise<{ slug: string }>;
  initialEvent: Event;
}

// Promotion badge component
function PromotionBadge({ level }: { level?: 'gold' | 'silver' | 'bronze' }) {
  if (!level) return null;

  const config = {
    gold: {
      icon: Crown,
      label: 'Złoty',
      className: 'bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-500 text-amber-900 shadow-lg shadow-amber-200/50 border border-amber-300',
    },
    silver: {
      icon: Award,
      label: 'Srebrny',
      className: 'bg-gradient-to-r from-slate-300 via-gray-200 to-slate-400 text-slate-800 shadow-md shadow-slate-200/50 border border-slate-300',
    },
    bronze: {
      icon: Medal,
      label: 'Brązowy',
      className: 'bg-gradient-to-r from-orange-400 via-amber-300 to-orange-500 text-orange-900 shadow-md shadow-orange-200/50 border border-orange-300',
    },
  };

  const { icon: Icon, label, className } = config[level];

  return (
    <span className={clsx('inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-semibold', className)}>
      <Icon className="w-4 h-4" />
      {label}
    </span>
  );
}

export default function EventPage({ params, initialEvent }: EventPageProps) {
  const resolvedParams = use(params);
  const slug = resolvedParams.slug;
  const router = useRouter();

  const { data: event, isLoading } = useEvent(slug, initialEvent);
  // A sales window can open or close while the visitor stays on the page.
  const [saleClock, setSaleClock] = useState(() => Date.now());
  useEffect(() => {
    if (event?.event_type !== 'paid') return;
    setSaleClock(Date.now());
    const timer = window.setInterval(() => setSaleClock(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, [event?.event_type, event?.id]);
  useEventViewTracking(event);
  const { isAuthenticated, user, profile, isOrganizer } = useAuth();
  const registerMutation = useRegisterForEvent();
  const cancelMutation = useCancelRegistration();
  const [mapCoords, setMapCoords] = useState<{ lat: number; lon: number } | null>(null);
  const [mapStatus, setMapStatus] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  const [shareUrl, setShareUrl] = useState('');
  const API_BASE = (typeof window !== 'undefined') ? getPublicApiBaseUrl() : getBackendUrl();

  const { data: catalog, isError: catalogFailed } = useTicketCatalog(event?.id, event?.event_type === 'platform');

  const { data: ticketSummary, isError: summaryFailed } = useQuery({
    queryKey: ['my-tickets', user?.id, event?.id, 'summary'],
    queryFn: async ({ signal }) => {
      const { data } = await apiClient.get<{ active: number; blocked: number }>(
        `/tickets/my/event/${event?.id}/summary/`, { signal },
      );
      return data;
    },
    enabled: isAuthenticated && !!user && !!event?.id && event.event_type === 'platform',
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    refetchInterval: query => query.state.data?.blocked ? 15000 : false,
  });

  const availableTickets = catalog?.ticket_types.filter(tt => ticketLimit(tt) > 0) ?? [];
  const minTicketPrice = Math.min(...availableTickets.map(tt => Number(tt.price)));
  const blocked = catalogFailed ? 'Nie udało się sprawdzić dostępności biletów.'
    : catalog && checkoutBlock(catalog, !isAuthenticated || profile?.email_verified === true);
  const ticketNotice = !TICKET_SALES_ENABLED ? 'Zakup biletów przez platformę jest chwilowo wyłączony.'
    : blocked || (!catalog ? 'Sprawdzamy dostępność biletów.'
      : isAuthenticated ? 'Rejestracja odbywa się przez zakup biletu.'
        : 'Zakup wymaga zalogowania i potwierdzonego adresu e-mail.');
  const ticketAction = (compact = false) => catalog && availableTickets.length > 0 && (
    blocked ? (
      <div className="btn cursor-not-allowed bg-slate-300 text-slate-700" aria-disabled="true">
        <Ticket className="w-5 h-5" />
        Zakup chwilowo wyłączony{!compact && ` - od ${formatPln(minTicketPrice)}`}
      </div>
    ) : (
      <Link href={`/bilety/zakup/${catalog.event.id}`} className="btn btn-primary">
        <Ticket className="w-5 h-5" />
        Kup bilety od {formatPln(minTicketPrice)}
      </Link>
    )
  );


  useEffect(() => {
    setShareUrl(window.location.href);
  }, []);

  useEffect(() => {
    let cancelled = false;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;

    const resolveCoords = async () => {
      if (!event || !event.location) {
        if (!cancelled) setMapStatus('unavailable');
        return;
      }

      // 1) Prefer coordinates already stored on the event's location.
      const storedLat = Number(event.location.latitude);
      const storedLon = Number(event.location.longitude);
      if (
        event.location.latitude != null && event.location.longitude != null &&
        Number.isFinite(storedLat) && Number.isFinite(storedLon)
      ) {
        if (!cancelled) {
          setMapCoords({ lat: storedLat, lon: storedLon });
          setMapStatus('ready');
        }
        return;
      }

      // 2) Fall back to text geocoding via the Nominatim proxy.
      const query = `${event.location.address || ''} ${event.location.city || ''}`.trim();
      if (!query) {
        if (!cancelled) setMapStatus('unavailable');
        return;
      }
      try {
        const controller = new AbortController();
        timeoutId = setTimeout(() => controller.abort(), 8000);
        const response = await fetch(`${API_BASE}/nominatim/?q=${encodeURIComponent(query)}`, {
          signal: controller.signal,
        });
        if (timeoutId) {
          clearTimeout(timeoutId);
          timeoutId = null;
        }
        const data = await response.json();
        if (cancelled) return;
        if (Array.isArray(data) && data[0]?.lat && data[0]?.lon) {
          setMapCoords({ lat: Number(data[0].lat), lon: Number(data[0].lon) });
          setMapStatus('ready');
        } else {
          setMapStatus('unavailable');
        }
      } catch {
        if (!cancelled) setMapStatus('unavailable');
      }
    };

    setMapStatus('loading');
    setMapCoords(null);
    resolveCoords();

    return () => {
      cancelled = true;
      if (timeoutId) {
        clearTimeout(timeoutId);
      }
    };
  }, [event?.location, API_BASE]);

  // Powrót do listy, z której otwarto wydarzenie — z jej filtrami i miejscem przewinięcia.
  const [returnTo, setReturnTo] = useState<{ context: ReturnContext; fromList: boolean } | null>(null);
  const eventId = event?.id;
  useEffect(() => {
    if (eventId) setReturnTo(takeReturnContext(eventId));
  }, [eventId]);

  if (isLoading) {
    return <EventPageSkeleton />;
  }

  if (!event) {
    notFound();
  }

  const startDate = new Date(event.start_date);
  const endDate = event.end_date ? new Date(event.end_date) : null;
  const portalTickets = event.event_type === 'platform';
  const eventDate = (date: Date) => portalTickets ? warsawDate(date) : format(date, 'd MMMM yyyy', { locale: pl });
  const eventClock = (date: Date) => portalTickets ? warsawClock(date) : format(date, 'HH:mm');
  const zoneLabel = portalTickets ? ' (czas polski)' : '';
  const dateRange = endDate && eventDate(startDate) !== eventDate(endDate);
  const externalSale = event.event_type === 'paid' ? areTicketsAvailable(event, new Date(saleClock)) : null;

  // Używamy logiki z eventUtils
  const effectiveStatus = getEffectiveStatus(event);
  const isClosed = effectiveStatus === 'closed';
  const isOngoing = isEventOngoing(event);
  const isPast = isEventExpired(event);
  const isUpcoming = isEventUpcoming(event);
  const isOwner = user && (user.is_staff || user.id === event.user.id);
  const locationType = getLocationType(event);

  const goBack = (click: MouseEvent<HTMLAnchorElement>) => {
    if (!returnTo) return;
    markScrollRestore(returnTo.context);
    // Wejście prosto z listy w tej karcie: cofnięcie w historii zachowuje też stan przeglądarki.
    if (returnTo.fromList && window.history.length > 1) {
      click.preventDefault();
      router.back();
    }
  };
  const remote = needsOnlineLink(locationType) ? REMOTE_PARTICIPATION[locationType] : undefined;

  // Sprawdzenie możliwości promocji używając eventUtils
  const promoteCheck = canPromoteCheck(event);
  const canPromote = promoteCheck.canPromote;

  const handleRegister = () => {
    if (!isAuthenticated) {
      router.push(`/logowanie?redirect=/wydarzenia/${event.slug}`);
      return;
    }
    void trackEventInteraction(event, 'registration_view');
    registerMutation.mutate(event.id);
  };

  const handleCancelRegistration = () => {
    if (!isAuthenticated) {
      toast.error('Musisz być zalogowany, aby anulować rejestrację');
      return;
    }
    cancelMutation.mutate(event.id);
  };

  // Format date for display
  const formatEventDate = () => {
    if (event.is_permanent) {
      return 'Wydarzenie trwa cały czas';
    }

    const dateStr = eventDate(startDate);
    const timeStr = eventClock(startDate);

    // Cykliczne: reguła i godziny każdego spotkania zamiast daty pierwszego terminu.
    if (event.recurrence && event.recurrence_label) {
      const hours = event.start_time_unknown ? ''
        : `, godz. ${timeStr}${endDate && !event.end_time_unknown ? ` - ${eventClock(endDate)}` : ''}${zoneLabel}`;
      return `${event.recurrence_label}${hours} (do ${eventDate(endDate ?? startDate)})`;
    }

    if (event.start_time_unknown) {
      return endDate && dateRange ? `${dateStr} - ${eventDate(endDate)}` : dateStr;
    }

    if (endDate && dateRange) {
      return `${dateStr}, godz. ${timeStr} – ${eventDate(endDate)}${event.end_time_unknown ? '' : `, godz. ${eventClock(endDate)}`}${zoneLabel}`;
    }
    // Bez podanej godziny zakończenia pokazujemy sam początek, a nie „19:00–??”.
    if (endDate && !event.end_time_unknown) {
      return `${dateStr}, godz. ${timeStr} - ${eventClock(endDate)}${zoneLabel}`;
    }

    return `${dateStr}, godz. ${timeStr}${zoneLabel}`;
  };

  // Share handlers
  const encodedUrl = encodeURIComponent(shareUrl);
  const encodedTitle = encodeURIComponent(event.title);
  const shareLinks = {
    facebook: `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`,
    twitter: `https://twitter.com/intent/tweet?url=${encodedUrl}&text=${encodedTitle}`,
    email: `mailto:?subject=${encodedTitle}&body=${encodeURIComponent(`Sprawdź to wydarzenie: ${shareUrl}`)}`,
    whatsapp: `https://wa.me/?text=${encodeURIComponent(`${event.title} - ${shareUrl}`)}`,
  };

  const organizerProfile = event.organizer_profile;
  const organizerHref = organizerProfile?.slug ? `/organizatorzy/${organizerProfile.slug}` : null;
  // Wydarzenie dodane przez redakcję — nie jesteśmy jego organizatorem.
  const isPlatformEvent = Boolean(organizerProfile?.is_platform);
  const organizerWebsite = organizerProfile?.assigned ? null : event.organizer_website;
  const organizerSiteHref = organizerWebsite || (isPlatformEvent ? null : organizerHref);

  const known = (value?: string | null) => value && !/^nieznan[aye]$/i.test(value.trim()) ? value.trim() : '';
  const city = known(event.location?.city);
  const address = known(event.location?.address);
  const region = known(event.location?.region);
  const localPlace = needsVenue(locationType) ? [city, address].filter(Boolean).join(', ') : '';
  const place = locationType === 'nationwide' ? 'Wiele lokalizacji w Polsce'
    : [localPlace || (needsVenue(locationType) && region), remote?.title].filter(Boolean).join(' · ');
  const open = !isClosed && !isPast && !event.is_fully_booked;
  const signup = open && !portalTickets && (!externalSale || (externalSale.available && !event.ticket_url))
    ? signupLink(event.description || '') : '';
  const online = open && !signup && !portalTickets && !externalSale && remote && registrationUrl(event.online_link);
  const canJoin = !signup && event.can_register && !event.is_registered && open && !externalSale && !portalTickets
    && !(isOngoing && !event.is_permanent);
  const priceLabels: Record<EventType, string> = {
    free: 'Bezpłatne',
    voluntary: 'Dobrowolna opłata',
    platform: 'Bilety przez platformę',
    paid: 'Płatne',
    ask_organizer: 'Zapytaj Organizatora',
    unknown: 'Brak informacji o cenie',
  };

  const price = portalTickets && Number.isFinite(minTicketPrice) ? 'Od ' + formatPln(minTicketPrice)
    : event.event_type === 'paid' && Number(event.ticket_price) > 0 ? formatPln(event.ticket_price!)
    : event.event_type === 'free' ? 'Wstęp bezpłatny' : priceLabels[event.event_type] || 'Brak informacji o cenie';

  return (
    <div className="min-h-screen bg-slate-50" onClickCapture={click => {
      if (!(click.target instanceof Element)) return;
      const href = click.target.closest('a')?.getAttribute('href');
      if (!href) return;
      const kind = Object.values(shareLinks).includes(href) ? 'share'
        : /^(mailto:|tel:)/i.test(href) ? 'contact_click'
          : href === event.ticket_url ? 'cta_click'
            : /^https?:/i.test(href) ? 'website_click' : null;
      if (kind) void trackEventInteraction(event, kind);
    }}>
      {/* Back button - outside hero */}
      <div className="bg-white border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex flex-wrap items-center justify-between gap-3">
          <Link
            href={returnTo?.context.href ?? '/'}
            onClick={goBack}
            className="inline-flex items-center gap-2 text-slate-600 hover:text-slate-900 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{returnTo ? returnLabel(returnTo.context.href) : 'Powrót do wydarzeń'}</span>
          </Link>
          {event.status === 'public' && event.visible && !isPast && (
            <WatchButton kind="event" id={event.id} slug={event.slug} />
          )}
        </div>
      </div>

      {/* Header Section */}
      <div className="bg-white border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          {/* Date */}
          <div className="flex items-center gap-2 text-primary-600 font-medium mb-3">
            <Calendar className="w-5 h-5" />
            <span>{formatEventDate()}</span>
          </div>

          {/* Title with promotion badge */}
          <div className="flex flex-wrap items-start gap-4 mb-4">
            <h1 className="font-display text-2xl sm:text-3xl lg:text-4xl font-bold text-slate-900">
              {event.title}
            </h1>
            {event.is_promoted && (
              <PromotionBadge level={event.promotion_level} />
            )}
          </div>

          <section aria-label="Udział w wydarzeniu" className="mb-5 rounded-2xl border border-primary-100 bg-primary-50/60 p-4 sm:px-5">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm font-medium text-slate-800 sm:text-base">
              {place && (
                <span className="inline-flex min-w-0 items-center gap-2 [overflow-wrap:anywhere]">
                  <MapPin className="size-5 shrink-0 text-primary-700" aria-hidden />{place}
                </span>
              )}
              <span className="inline-flex items-center gap-2 font-semibold text-primary-900">
                <Ticket className="size-5 shrink-0 text-primary-700" aria-hidden />{price}
              </span>
            </div>
            <div className="[&>div:not(:empty)]:mt-3">
              <div className="flex flex-wrap items-center gap-3 empty:hidden">
                {/* Platform tickets */}
                {event.event_type === 'platform' && !isClosed && ticketAction()}

                {/* External tickets */}
                {event.ticket_url && externalSale?.available && open && (
                  <a
                    href={event.ticket_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-primary flex items-center gap-2"
                  >
                    <ExternalLink className="w-5 h-5" />
                    Kup bilet zewnętrzny{event.ticket_price ? ` - ${formatPln(event.ticket_price)}` : ''}
                  </a>
                )}

                {signup && (
                  <a href={signup} target="_blank" rel="noopener noreferrer"
                    className="btn btn-primary gap-2">
                    Zapisy u organizatora <ExternalLink size={17} aria-hidden />
                  </a>
                )}
                {online && remote && (
                  <a href={online} target="_blank" rel="noopener noreferrer" className="btn btn-primary gap-2">
                    {remote.cta} <ExternalLink size={17} aria-hidden />
                  </a>
                )}
                {open && !signup && !canJoin && !online && !event.is_registered && !portalTickets &&
                  (!externalSale || (externalSale.available && !event.ticket_url)) && (
                  organizerSiteHref && (event.event_type === 'ask_organizer' || !event.description)
                    ? <a href={organizerSiteHref} className="btn btn-outline">Informacje u organizatora</a>
                    : event.description && <a className="btn btn-outline" href="#opis-wydarzenia">Szczegóły udziału</a>
                )}
                {canJoin && (
                  <button
                    onClick={handleRegister}
                    disabled={registerMutation.isPending}
                    className="btn btn-primary flex items-center gap-2"
                  >
                    <CheckCircle className="w-5 h-5" />
                    {registerMutation.isPending ? 'Rejestrowanie...' : 'Zarejestruj się'}
                  </button>
                )}

                {(event.event_type === 'platform' || (externalSale && !event.is_fully_booked && (event.ticket_url || externalSale.reason))) && !isClosed && (
                  <div className="flex items-start gap-2 px-4 py-2 rounded-lg bg-amber-50 text-amber-800 text-sm border border-amber-200">
                    <AlertTriangle className="w-4 h-4 mt-0.5" />
                    <span aria-live={event.event_type === 'platform' ? 'polite' : undefined}>
                      {event.event_type === 'platform'
                        ? ticketNotice
                        : externalSale?.reason ?? 'Rejestracja odbywa się przez zakup biletu.'}
                    </span>
                  </div>
                )}

                {event.is_registered && !isClosed && !['paid', 'platform'].includes(event.event_type) && (
                  <button
                    onClick={handleCancelRegistration}
                    disabled={cancelMutation.isPending}
                    className="btn btn-outline flex items-center gap-2 border-red-300 text-red-600 hover:bg-red-50"
                  >
                    {cancelMutation.isPending ? 'Anulowanie...' : 'Anuluj rejestrację'}
                  </button>
                )}

                {/* Full event warning */}
                {event.is_fully_booked && !isClosed && (
                  <div className="flex items-center gap-2 px-4 py-2 rounded-lg bg-red-100 text-red-700 font-medium">
                    <AlertTriangle className="w-5 h-5" />
                    Brak dostępnych miejsc
                  </div>
                )}
              </div>
              {isAuthenticated && portalTickets && !summaryFailed && ticketSummary && ticketSummary.active + ticketSummary.blocked > 0 && (
                <div className="mt-6 border-t border-slate-200 pt-5">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-700 mb-3">
                    <Ticket className="w-4 h-4" />
                    Twoje bilety na to wydarzenie
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-100 p-3 text-sm">
                    <div className="space-y-1">
                      {ticketSummary.active > 0 && <p>Ważne bilety · <strong>{ticketSummary.active}</strong></p>}
                      {ticketSummary.blocked > 0 && <p className="text-amber-800">Zablokowane podczas zwrotu · {ticketSummary.blocked}</p>}
                    </div>
                    <Link href="/moje-bilety" prefetch={false} className="font-medium text-indigo-600 hover:underline">
                      Otwórz moje bilety
                    </Link>
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Rodzaj / Zasoby — główne etykiety; Dla kogo i Tematyka niżej */}
          <div className="flex flex-wrap gap-2">
            {(['event_types', 'resource_types'] as const).flatMap(field => (event[field] || []).map(value => (
              <Link
                key={`${field}-${value.slug}`}
                href={searchHref(field, value.slug)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-primary-100 text-primary-700 text-sm font-medium hover:bg-primary-200 transition-colors"
              >
                <Tag className="w-3.5 h-3.5" />
                {value.name}
              </Link>
            )))}
            {remote && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-100 text-emerald-700 text-sm font-medium">
                <Globe className="w-3.5 h-3.5" />
                {remote.title}
              </span>
            )}
            {locationType === 'nationwide' && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-primary-100 text-primary-700 text-sm font-medium">
                <MapPinned className="w-3.5 h-3.5" />
                Wydarzenie ogólnopolskie
              </span>
            )}
          </div>

          {(['audiences', 'topics'] as const).some(field => event[field]?.length) && (
            <dl className="mt-3 space-y-1 text-sm">
              {(['audiences', 'topics'] as const).filter(field => event[field]?.length).map(field => (
                <div key={field} className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                  <dt className="text-slate-500">{FIELD_LABELS[field]}</dt>
                  <dd className="flex flex-wrap gap-1.5">
                    {(event[field] || []).map(value => (
                      <Link
                        key={value.slug}
                        href={searchHref(field, value.slug)}
                        className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 hover:bg-slate-200 transition-colors"
                      >
                        {value.name}
                      </Link>
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      </div>

      {/* Main Content */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {isOwner && <div className="mb-6"><OrganizerEventStatus event={event} /></div>}
        {user?.is_staff && (organizerProfile?.assigned || ['public', 'closed', 'pending', 'ai_draft'].includes(event.status)) && (
          <Link href={`/admin/wydarzenia?tab=przypisania&event=${event.id}`} prefetch={false}
            className="mb-5 inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-primary-700 hover:underline">
            <Users size={16} aria-hidden /> {organizerProfile?.assigned ? 'Zmień przypisanie organizatora' : 'Przypisz organizatora'}
          </Link>
        )}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Main column */}
          <div className="lg:col-span-2 space-y-8">
            {/* Status Warnings */}
            <div className="space-y-3">
              {user?.is_staff && event.needs_poster && !event.image && (
                <div className="flex items-start gap-3 p-4 rounded-lg bg-amber-50 border border-amber-200">
                  <AlertTriangle className="w-5 h-5 text-amber-600 mt-0.5" />
                  <div>
                    <div className="font-medium text-amber-800">Wydarzenie oczekuje na plakat</div>
                    <p className="text-sm text-amber-700 mt-1">
                      To wydarzenie wymaga dodania plakatu promocyjnego.
                    </p>
                  </div>
                </div>
              )}

              {isOngoing && !event.is_permanent && (
                <div className="flex items-start gap-3 p-4 rounded-lg bg-blue-50 border border-blue-200">
                  <Clock className="w-5 h-5 text-blue-600 mt-0.5 animate-pulse" />
                  <div>
                    <div className="font-medium text-blue-800">To wydarzenie jest w trakcie trwania</div>
                    <p className="text-sm text-blue-700 mt-1">
                      Wydarzenie właśnie się odbywa!
                    </p>
                  </div>
                </div>
              )}

              {isClosed && !isOngoing && (
                <div className="flex items-start gap-3 p-4 rounded-lg bg-red-50 border border-red-200">
                  <AlertTriangle className="w-5 h-5 text-red-600 mt-0.5" />
                  <div>
                    <div className="font-medium text-red-800">To wydarzenie zostało zakończone</div>
                    <p className="text-sm text-red-700 mt-1">
                      Wydarzenie nie przyjmuje już rejestracji ani biletów.
                    </p>
                  </div>
                </div>
              )}

              {isPast && !isClosed && !isOngoing && (
                <div className="flex items-start gap-3 p-4 rounded-lg bg-slate-100 border border-slate-200">
                  <Calendar className="w-5 h-5 text-slate-500 mt-0.5" />
                  <div>
                    <div className="font-medium text-slate-700">Wydarzenie już się zakończyło</div>
                  </div>
                </div>
              )}
            </div>

            {/* About Section */}
            <div className="card p-6">
              <h3 className="text-lg font-semibold text-black mb-4">O wydarzeniu</h3>

              {/* Event Image */}
              {event.image && (
                <figure className="mb-6">
                  {/* Cały plakat w oryginalnych proporcjach; bardzo wysoki ograniczamy do ekranu, a boki wypełnia rozmyte tło. */}
                  <div className="relative w-full rounded-xl overflow-hidden bg-slate-100">
                    <Image
                      src={event.image}
                      alt=""
                      aria-hidden
                      fill
                      sizes="64px"
                      className="object-cover scale-125 blur-xl brightness-90"
                    />
                    <Image
                      src={event.image}
                      alt={event.graphic_type === 'ik_card' ? `Karta Informacyjna IK: ${event.title}` : event.title}
                      width={800}
                      height={450}
                      sizes="(max-width: 640px) 100vw, (max-width: 1024px) 90vw, 700px"
                      priority
                      className="relative mx-auto w-auto max-w-full h-auto max-h-[80vh] object-contain"
                    />
                  </div>
                  {/* Karta IK to grafika portalu — nie może uchodzić za oficjalny plakat Organizatora. */}
                  {event.graphic_type === 'ik_card' && (
                    <figcaption className="mt-2 text-xs text-slate-500">
                      Karta Informacyjna IK — grafika przygotowana przez InicjatywaKatolicka.pl na podstawie danych
                      wydarzenia, nie plakat Organizatora.
                    </figcaption>
                  )}
                </figure>
              )}

              {/* Description with HTML support */}
              <div
                id="opis-wydarzenia" className="scroll-mt-32 prose prose-slate max-w-none prose-headings:font-display prose-a:text-primary-600 prose-a:no-underline hover:prose-a:underline"
                dangerouslySetInnerHTML={{ __html: linkifyHtml(event.description) }}
              />
            </div>

            {/* Organizer Info */}
            {isPlatformEvent ? (
              <>
                <div className="card p-6 mt-6">
                  <h3 className="text-lg font-semibold text-slate-900 mb-4">Organizator</h3>
                  <div className="flex items-start gap-4">
                    <div className="w-16 h-16 bg-slate-100 rounded-xl flex items-center justify-center flex-shrink-0">
                      <User className="w-8 h-8 text-slate-400" />
                    </div>
                    <div className="flex-1 min-w-0">
                      {event.organizer && (
                        <span className="font-semibold text-slate-900 text-lg block">
                          {event.organizer}
                        </span>
                      )}
                      {organizerSiteHref && (
                        event.organizer_website ? (
                          <a
                            href={event.organizer_website}
                            target="_blank"
                            rel="noopener noreferrer nofollow"
                            className="inline-flex items-center gap-2 mt-1 font-medium text-primary-600 hover:underline"
                          >
                            <ExternalLink className="w-4 h-4" />
                            Zobacz stronę organizatora
                          </a>
                        ) : (
                          <Link
                            href={organizerSiteHref}
                            className="inline-flex items-center gap-2 mt-1 font-medium text-primary-600 hover:underline"
                          >
                            <ExternalLink className="w-4 h-4" />
                            Zobacz stronę organizatora
                          </Link>
                        )
                      )}
                      <p className="text-sm text-slate-500 mt-2">
                        Wydarzenie dodane przez zespół InicjatywaKatolicka.pl
                      </p>
                    </div>
                  </div>
                </div>

                <div className="card p-6 mt-6 border-amber-200 bg-amber-50">
                  <h3 className="text-lg font-semibold text-slate-900 mb-3">
                    Jesteś Organizatorem tego wydarzenia?
                  </h3>
                  <div className="space-y-3 text-slate-700">
                    <p>
                      To wydarzenie zostało dodane przez zespół{' '}
                      <strong>InicjatywaKatolicka.pl</strong>, aby pomóc dotrzeć z informacją
                      o nim do większej liczby osób.
                    </p>
                    <p className="font-semibold text-slate-900">
                      Nie jesteśmy Organizatorem tego wydarzenia.
                    </p>
                    <p>
                      Jeśli to Twoje wydarzenie, dołącz do nas! Zarejestruj się{' '}
                      <strong>bezpłatnie</strong> i samodzielnie dodawaj kolejne wydarzenia
                      na InicjatywaKatolicka.pl.
                    </p>
                    <p className="font-semibold text-slate-900">
                      Ty organizujesz. My pomagamy innym Cię odnaleźć.
                    </p>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-3 mt-5">
                    <Link
                      href="/rejestracja"
                      className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-primary-600 hover:bg-primary-700 text-white font-semibold transition-colors"
                    >
                      <Users className="w-4 h-4" />
                      Załóż bezpłatne konto
                    </Link>
                    <Link
                      href={`/wydarzenia/${event.slug}/zglos-blad`}
                      className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold transition-colors"
                    >
                      <AlertTriangle className="w-4 h-4" />
                      Zgłoś zmianę w tym wydarzeniu
                    </Link>
                  </div>
                </div>
              </>
            ) : (organizerProfile || event.organizer) && (
              organizerHref ? (
                <Link href={organizerHref}>
                  <div className="card p-6 mt-6">
                    <h3 className="text-lg font-semibold text-slate-900 mb-4">Organizator</h3>
                    <div className="flex items-start gap-4">
                      <div className="w-16 h-16 bg-slate-100 rounded-xl flex items-center justify-center overflow-hidden flex-shrink-0">
                        {organizerProfile?.logo ? (
                          <Image
                            src={organizerProfile.logo}
                            alt={organizerProfile.name}
                            width={64}
                            height={64}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <User className="w-8 h-8 text-slate-400" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold text-slate-900 text-lg">
                            {organizerProfile?.name || event.organizer}
                          </span>
                          {organizerProfile?.verified && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-xs font-medium">
                              <CheckCircle className="w-3 h-3" />
                              Zweryfikowany
                            </span>
                          )}
                        </div>
                        {organizerProfile?.description && (
                          <p className="text-slate-600 mt-2 line-clamp-2">
                            {organizerProfile.description}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                </Link>
              ) : (
                <div className="card p-6">
                  <h3 className="text-lg font-semibold text-slate-900 mb-4">Organizator</h3>
                  <div className="flex items-start gap-4">
                    <div className="w-16 h-16 bg-slate-100 rounded-xl flex items-center justify-center overflow-hidden flex-shrink-0">
                      <User className="w-8 h-8 text-slate-400" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-slate-900 text-lg">
                          {event.organizer}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              )
            )}

            {/* Najbliższe terminy wydarzenia cyklicznego */}
            {event.recurrence && (event.occurrences?.length ?? 0) > 0 && (
              <div className="card p-6">
                <h3 className="text-lg font-semibold text-slate-900 mb-1">Najbliższe terminy</h3>
                <p className="text-sm text-slate-500 mb-4">{event.recurrence_label}</p>
                <ul className="divide-y divide-slate-100">
                  {event.occurrences!.map((term) => (
                    <li key={term.start} className="flex items-center justify-between gap-4 py-2 text-sm">
                      <span className="font-medium text-slate-900 capitalize">
                        {portalTickets ? warsawDate(new Date(term.start), 'weekday') : format(new Date(term.start), 'EEEE, d MMMM yyyy', { locale: pl })}
                      </span>
                      {!event.start_time_unknown && (
                        <span className="text-slate-500 whitespace-nowrap">
                          {eventClock(new Date(term.start))}
                          {!event.end_time_unknown && ` - ${eventClock(new Date(term.end))}`}{zoneLabel}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Location Section */}
            {(event.location || locationType !== 'onsite') && (
              <div className="card p-6 space-y-6">
                <h3 className="text-lg font-semibold text-slate-900">Lokalizacja</h3>

                {locationType === 'nationwide' && (
                  <div className="flex items-start gap-3 p-4 rounded-lg bg-primary-50 border border-primary-200">
                    <MapPinned className="w-5 h-5 text-primary-600 mt-0.5" />
                    <div>
                      <div className="font-medium text-primary-800">Wydarzenie ogólnopolskie</div>
                      <p className="text-sm text-primary-700 mt-1">
                        Odbywa się w wielu miejscach w Polsce — szczegóły u organizatora
                      </p>
                    </div>
                  </div>
                )}

                {remote && (
                  <div className="space-y-4">
                    <div className="flex items-start gap-3 p-4 rounded-lg bg-emerald-50 border border-emerald-200">
                      <Wifi className="w-5 h-5 text-emerald-600 mt-0.5" />
                      <div>
                        <div className="font-medium text-emerald-800">{remote.title}</div>
                        <p className="text-sm text-emerald-700 mt-1">
                          {remote.description}
                        </p>
                      </div>
                    </div>

                    {!online && event.online_link && (
                      <a
                        href={event.online_link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 btn btn-primary"
                      >
                        <ExternalLink className="w-5 h-5" />
                        {remote.cta}
                      </a>
                    )}
                  </div>
                )}

                {needsVenue(locationType) && event.location && (city || address || region) && (
                  <div className="space-y-4">
                    <div className="flex items-start gap-3">
                      <MapPin className="w-5 h-5 text-primary-600 mt-0.5" />
                      <div>
                        <div className="font-medium text-slate-900">
                          {address && (
                            <span>{address}{city && ', '}</span>
                          )}
                          {city}
                        </div>
                        {region && (
                          <div className="text-sm text-slate-500">
                            {region}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Map */}
                    <div className="rounded-xl overflow-hidden">
                      {mapStatus === 'ready' && mapCoords ? (
                        <LeafletMap
                          lat={mapCoords.lat}
                          lon={mapCoords.lon}
                          label={`${address || ''} ${city}`.trim()}
                          height={300}
                        />
                      ) : (
                        <div className="h-[300px] bg-slate-100 flex items-center justify-center">
                          <div className="text-slate-500">
                            {mapStatus === 'loading' ? '\u0141adowanie mapy...' : 'Mapa niedost\u0119pna dla tej lokalizacji'}
                          </div>
                        </div>
                      )}
                    </div>

                    <a
                      href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                        `${address || ''} ${city}`
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 text-primary-600 hover:text-primary-700 font-medium"
                    >
                      <ExternalLink className="w-4 h-4" />
                      Przejdź do Google Maps
                    </a>
                  </div>
                )}
              </div>
            )}

          </div>

          {/* Sidebar */}
          <div className="space-y-6 sticky">
            {/* Quick Info Card */}
            <div className="card p-6 top-4">
              <h3 className="font-semibold text-slate-900 mb-4">Informacje</h3>

              <div className="space-y-4">
                {/* Date & Time */}
                <div className="flex items-start gap-3">
                  <Calendar className="w-5 h-5 text-primary-600 mt-0.5" />
                  <div>
                    <div className="text-sm text-slate-500">Data</div>
                    {event.is_permanent ? (
                      <div className="font-medium text-slate-900">Wydarzenie trwa cały czas</div>
                    ) : event.recurrence ? (
                      <>
                        <div className="font-medium text-slate-900">{event.recurrence_label}</div>
                        {event.next_occurrence && (
                          <div className="text-sm text-slate-500">
                            najbliżej {portalTickets ? warsawDate(new Date(event.next_occurrence.start), 'dayMonth') : format(new Date(event.next_occurrence.start), 'EEEE, d MMMM', { locale: pl })}
                          </div>
                        )}
                        {endDate && (
                          <div className="text-sm text-slate-500">
                            ostatni termin {eventDate(endDate)}
                          </div>
                        )}
                      </>
                    ) : (
                      <>
                        <div className="font-medium text-slate-900">
                          {eventDate(startDate)}
                        </div>
                        {endDate && dateRange && (
                          <div className="text-sm text-slate-500">
                            do {eventDate(endDate)}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>

                {!event.is_permanent && !event.start_time_unknown && (
                  <div className="flex items-start gap-3">
                    <Clock className="w-5 h-5 text-primary-600 mt-0.5" />
                    <div>
                      <div className="text-sm text-slate-500">Godzina</div>
                      <div className="font-medium text-slate-900">
                        {eventClock(startDate)}
                        {endDate && !event.end_time_unknown && ` - ${eventClock(endDate)}`}{zoneLabel}
                      </div>
                    </div>
                  </div>
                )}

                {/* Location */}
                {event.location && (city || address) && needsVenue(locationType) && (
                  <div className="flex items-start gap-3">
                    <MapPin className="w-5 h-5 text-primary-600 mt-0.5" />
                    <div>
                      <div className="text-sm text-slate-500">Lokalizacja</div>
                      <div className="font-medium text-slate-900">
                        {city}
                      </div>
                      {address && (
                        <div className="text-sm text-slate-500">{address}</div>
                      )}
                    </div>
                  </div>
                )}

                {remote && (
                  <div className="flex items-start gap-3">
                    <Wifi className="w-5 h-5 text-emerald-600 mt-0.5" />
                    <div>
                      <div className="text-sm text-slate-500">Forma uczestnictwa</div>
                      <div className="font-medium text-emerald-700">{remote.title}</div>
                    </div>
                  </div>
                )}

                {locationType === 'nationwide' && (
                  <div className="flex items-start gap-3">
                    <MapPinned className="w-5 h-5 text-primary-600 mt-0.5" />
                    <div>
                      <div className="text-sm text-slate-500">Lokalizacja</div>
                      <div className="font-medium text-slate-900">Ogólnopolskie</div>
                      <div className="text-sm text-slate-500">Wiele lokalizacji</div>
                    </div>
                  </div>
                )}

                {/* Event Type */}
                <div className="flex items-start gap-3">
                  <Ticket className="w-5 h-5 text-primary-600 mt-0.5" />
                  <div>
                    <div className="text-sm text-slate-500">Cena</div>
                    <div className="font-medium text-slate-900">
                      {priceLabels[event.event_type] ?? event.event_type}
                    </div>
                    {event.ticket_price && event.event_type === 'paid' && (
                      <div className="text-lg font-bold text-primary-600 mt-1">
                        {formatPln(event.ticket_price)}
                      </div>
                    )}
                    {event.event_type === 'ask_organizer' && organizerSiteHref && (
                      <a
                        href={organizerSiteHref}
                        target={organizerWebsite ? '_blank' : undefined}
                        rel={organizerWebsite ? 'noopener noreferrer' : undefined}
                        className="text-sm text-primary-600 hover:text-primary-700 hover:underline"
                      >
                        Kontakt z organizatorem
                      </a>
                    )}
                  </div>
                </div>

                {/* Participant limit */}
                {event.participant_limit && (
                  <div className="flex items-start gap-3">
                    <Users className="w-5 h-5 text-primary-600 mt-0.5" />
                    <div>
                      <div className="text-sm text-slate-500">Limit miejsc</div>
                      <div className="font-medium text-slate-900">
                        {event.participant_limit} uczestników
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Quick action buttons */}
              <div className="mt-6 pt-6 border-t border-slate-200 space-y-3">
                {event.event_type === 'platform' && !isClosed && ticketAction(true)}

                {canJoin && (
                  <button
                    onClick={handleRegister}
                    disabled={registerMutation.isPending}
                    className="btn btn-primary w-full"
                  >
                    {registerMutation.isPending ? 'Rejestrowanie...' : 'Zarejestruj się'}
                  </button>
                )}

                {event.is_registered && !isClosed && !['paid', 'platform'].includes(event.event_type) && (
                  <div className="text-center text-sm text-emerald-700 font-medium bg-emerald-50 px-4 py-2 rounded-lg">
                    ✓ Jesteś zarejestrowany
                  </div>
                )}

                {/* Report error link */}
                <Link
                  href={`/wydarzenia/${slug}/zglos-blad`}
                  className="text-center text-sm text-slate-500 hover:text-slate-700 transition-colors block mt-4"
                >
                  <AlertTriangle className="w-4 h-4 inline-block mr-1" />
                  Zgłoś błąd w wydarzeniu
                </Link>
              </div>
            </div>

            {/* Owner Tools */}
            {isOwner && (
              <div className="card p-6 bg-slate-50 border-2 border-slate-200">
                <div className="flex items-center gap-2 mb-4">
                  <Settings className="w-5 h-5 text-slate-600" />
                  <h3 className="text-lg font-semibold text-slate-900">Narzędzia organizatora</h3>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-1 gap-3">
                  <Link
                    href={event.event_type === 'platform'
                      ? `/bilety/organizator/zarzadzaj/${event.id}/zamowienia`
                      : `/moje-wydarzenia/${event.id}/rejestracje`}
                    className="flex items-center justify-start gap-2 px-4 py-3 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 hover:border-slate-300 transition-colors font-medium"
                  >
                    {event.event_type !== 'platform' && typeof event.registrations_count === 'number' && (
                      <span className="px-1 py-0.2 rounded-full bg-primary-100 text-primary-700 text-sm">
                        {event.registrations_count}
                      </span>
                    )}
                    {event.event_type === 'platform' ? 'Zamówienia i bilety' : 'Zarządzaj rejestracjami'}
                  </Link>

                  <Link
                    href={`/moje-wydarzenia/${event.id}/edytuj`}
                    className="flex items-center justify-start gap-2 px-4 py-3 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 hover:border-slate-300 transition-colors font-medium"
                  >
                    <Edit className="w-5 h-5" />
                    Edytuj wydarzenie
                  </Link>

                  {event.event_type === 'platform' && (
                    <Link
                      href={`/bilety/organizator/zarzadzaj/${event.id}`}
                      className="flex items-center justify-start gap-2 px-4 py-3 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 hover:border-slate-300 transition-colors font-medium"
                    >
                      <Ticket className="w-5 h-5" />
                      Zarządzaj biletami
                    </Link>
                  )}

                  {canPromote && isOrganizer ? (
                    <Link
                      href={`/wydarzenia/${event.slug}/promuj`}
                      className="flex items-center justify-start gap-2 px-4 py-3 rounded-lg bg-gradient-to-r from-amber-400 to-yellow-500 text-amber-900 hover:from-amber-500 hover:to-yellow-600 transition-colors font-semibold shadow-md"
                    >
                      <TrendingUp className="w-5 h-5" />
                      Promuj to wydarzenie
                    </Link>
                  ) : event.is_promoted ? (
                    <div className="flex items-center justify-center gap-2 px-4 py-3 rounded-lg bg-emerald-100 border border-emerald-200 text-emerald-800 font-medium">
                      <CheckCircle className="w-5 h-5" />
                      <span>
                        Wydarzenie promowane
                        {event.promotion_level && ` (${event.promotion_level})`}
                      </span>
                    </div>
                  ) : null}
                </div>
              </div>
            )}

            {/* Share Section */}
            <div className="card p-6">
              <h3 className="text-lg font-semibold text-slate-900 mb-4">Udostępnij wydarzenie</h3>

              <div className="flex flex-wrap gap-3">
                <a
                  href={shareLinks.facebook}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#1877F2] text-white hover:bg-[#166FE5] transition-colors font-medium"
                >
                  <Facebook className="w-5 h-5" />
                  Facebook
                </a>

                <a
                  href={shareLinks.twitter}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#1DA1F2] text-white hover:bg-[#1A94DA] transition-colors font-medium"
                >
                  <Twitter className="w-5 h-5" />
                  Twitter
                </a>

                <a
                  href={shareLinks.email}
                  className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-600 text-white hover:bg-slate-700 transition-colors font-medium"
                >
                  <Mail className="w-5 h-5" />
                  Email
                </a>

                <a
                  href={shareLinks.whatsapp}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#25D366] text-black hover:bg-[#20BD5A] transition-colors font-medium"
                >
                  <MessageCircle className="w-5 h-5" />
                  WhatsApp
                </a>

                <button
                  onClick={() => {
                    void trackEventInteraction(event, 'share');
                    navigator.clipboard.writeText(shareUrl);
                    toast.success('Link skopiowany do schowka!');
                  }}
                  className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200 transition-colors font-medium border border-slate-200"
                >
                  <Share2 className="w-5 h-5" />
                  Kopiuj link
                </button>
              </div>
            </div>

            {/* Tags */}
            {event.tags?.length > 0 && (
              <div className="card p-6">
                <h3 className="text-lg font-semibold text-slate-900 mb-4">Tagi</h3>
                <div className="flex flex-wrap gap-2">
                  {event.tags.map((tag) => (
                    <span key={tag.id} className="px-3 py-1.5 rounded-full bg-slate-100 text-slate-600 text-sm [overflow-wrap:anywhere]">
                      #{tag.name}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function EventPageSkeleton() {
  return (
    <div className="min-h-screen bg-slate-50">
      {/* Header skeleton */}
      <div className="bg-white border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-3">
          <div className="h-5 w-32 skeleton rounded" />
        </div>
      </div>

      <div className="bg-white border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-4">
          <div className="h-5 w-48 skeleton rounded" />
          <div className="h-10 w-3/4 skeleton rounded" />
          <div className="flex gap-2">
            <div className="h-8 w-24 skeleton rounded-full" />
            <div className="h-8 w-24 skeleton rounded-full" />
          </div>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2 space-y-6">
            <div className="card p-6 h-20 skeleton" />
            <div className="card p-6 h-32 skeleton" />
            <div className="card p-6 h-64 skeleton" />
            <div className="card p-6 h-80 skeleton" />
          </div>
          <div className="space-y-6">
            <div className="card p-6 h-80 skeleton" />
          </div>
        </div>
      </div>
    </div>
  );
}
