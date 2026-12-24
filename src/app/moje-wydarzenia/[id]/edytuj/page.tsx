'use client';
import { canConfigureTickets, TICKET_LIVE_ENABLED, TICKET_PILOT_ORIGIN, TICKET_TEST_ENABLED, type TicketEligibility } from '@/lib/ticketSales';

import { useCallback, useEffect, useState } from 'react';
import type { KeyboardEvent, ClipboardEvent } from 'react';
import { use } from 'react';
import { useForm } from 'react-hook-form';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Save, Ticket, BarChart3, ArrowLeft, AlertTriangle, MapPin, Globe, ExternalLink } from 'lucide-react';
import { format } from 'date-fns';
import toast from 'react-hot-toast';
import { eventsApi } from '@/lib/api/events';
import { splitRegistration, withRegistration, registrationUrl } from '@/lib/eventRegistration';
import { acceptsRegistration, invalidRegistrationMessage, RegistrationLinkField } from '@/components/events/RegistrationLinkField';
import { apiClient, getErrorMessage } from '@/lib/api/client';
import { locationsApi, normalizeAddressQuery } from '@/lib/api/locations';
import { parsePastedDateTime } from '@/lib/utils/datetime';
import { useAuthStore, useHydration } from '@/stores/authStore';
import dynamic from 'next/dynamic';
import {
  STATUS_CHOICES,
  AI_DRAFT_STATUS,
  EVENT_TYPE_CHOICES,
  LOCATION_TYPE_CHOICES,
  buildEventEnd,
  buildEventStart,
  getLocationType,
  needsOnlineLink,
  needsVenue,
  shouldAutoClose,
  shouldAutoReopen,
  getEffectiveStatus
} from '@/lib/eventUtils';
import { OrganizerEventStatus } from '@/components/events/OrganizerEventStatus';
import { EditTicketPanel, TicketStripeRequirement, useTicketStripeStatus } from '@/components/events/TicketStripeRequirement';
import { LOCATION_TYPE_ICONS } from '@/components/events/locationTypeIcons';
import { getOrganizerStatus } from '@/lib/organizerStatus';
import type { EventStatus, EventType, GraphicType, LocationType, RecurrenceRule } from '@/types';
import { RecurrenceFields } from '@/components/events/RecurrenceFields';
import { DEFAULT_IK_CARD_VARIANT, EventGraphicPicker } from '@/components/events/EventGraphicPicker';

const CKEditorWrapper = dynamic(() => import('@/components/CKEditorWrapper'), { ssr: false });

interface EditEventFormData {
  title: string;
  description: string;
  event_type: EventType;
  status: EventStatus;
  start_date: string;
  start_time: string;
  end_date: string;
  end_time: string;
  available_from_date: string;
  available_from_time: string;
  available_to_date: string;
  available_to_time: string;
  is_permanent: boolean;
  recurrence: RecurrenceRule;
  recurrence_weekdays: number[];
  location_type: LocationType;
  online_link: string;
  location_address: string;
  location_city: string;
  location_postal_code: string;
  location_region: string;
  location_lat: number | null;
  location_lng: number | null;
  ticket_price: number | null;
  ticket_url: string;
  participant_limit: number | null;
  is_limited: boolean;
  is_fully_booked: boolean;
  meta_description: string;
}

const dashboard = '/moje-wydarzenia/statystyki';
const qualityFields = ['title', 'graphic', 'description', 'meta', 'dates', 'location', 'online', 'price', 'tickets'] as const;
type QualityField = typeof qualityFields[number];

interface Props {
  params: Promise<{ id: string }>;
}

export default function EditEventPage({ params }: Props) {
  const resolvedParams = use(params);
  const router = useRouter();
  const requested = useSearchParams().get('uzupelnij');
  const target = qualityFields.find(field => field === requested);
  const queryClient = useQueryClient();
  const { isAuthenticated, user } = useAuthStore();
  const hydrated = useHydration();
  const [activeTab, setActiveTab] = useState<'basic' | 'tickets' | 'stats'>('basic');
  const [description, setDescription] = useState('');
  const [signupUrl, setSignupUrl] = useState('');
  const [locationType, setLocationType] = useState<'poland' | 'foreign'>('poland');
  const [showManualCoords, setShowManualCoords] = useState(false);
  const [locationQuery, setLocationQuery] = useState('');
  const [locationResults, setLocationResults] = useState<any[]>([]);
  const [isSearchingLocation, setIsSearchingLocation] = useState(false);
  const [isValidatingAddress, setIsValidatingAddress] = useState(false);
  const [isValidatingPostalCode, setIsValidatingPostalCode] = useState(false);
  const [addressValidationMessage, setAddressValidationMessage] = useState<{
    type: 'success' | 'error' | 'suggestion';
    message: string;
  } | null>(null);
  const [postalCodeValidationMessage, setPostalCodeValidationMessage] = useState<{
    type: 'success' | 'error' | 'suggestion';
    message: string;
  } | null>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [graphicType, setGraphicType] = useState<GraphicType>('poster');
  const [ikCardVariant, setIkCardVariant] = useState(DEFAULT_IK_CARD_VARIANT);
  const eventId = Number(resolvedParams.id);

  const { data: event, isLoading } = useQuery({
    queryKey: ['event', eventId],
    queryFn: () => eventsApi.getEvent(eventId),
    enabled: !!eventId,
    staleTime: 0,
    refetchOnMount: 'always',
    // Po powrocie ze Stripe sprawdzamy uprawnienia, bez ponownego resetowania formularza.
    refetchOnWindowFocus: false,
  });

  const inventoryQuery = useQuery({
    queryKey: ['organizer-ticket-types', resolvedParams.id, user?.id],
    queryFn: async () => {
      const response = await apiClient.get(`/tickets/organizer/event/${eventId}/`);
      return response.data;
    },
    enabled: !!eventId && event?.event_type === 'platform' && !!user,
    staleTime: 0,
  });
  const invitationQuery = useQuery<TicketEligibility>({
    queryKey: ['ticket-eligibility', eventId, user?.id],
    queryFn: async () => (await apiClient.get(`/tickets/organizer/event/${eventId}/eligibility/`)).data,
    enabled: !!eventId && !!user && !!event && event.event_type !== 'platform'
      && (TICKET_PILOT_ORIGIN || TICKET_TEST_ENABLED),
    staleTime: 0, gcTime: 0, retry: false, refetchOnWindowFocus: true,
  });
  const ticketInventory = inventoryQuery.data;
  const savedPlatform = event?.event_type === 'platform';
  const ticketQuery = savedPlatform ? inventoryQuery : invitationQuery;
  const eligibility = ticketQuery.data;
  const eligible = canConfigureTickets(eligibility);
  const needsStripe = eligibility?.stripe_required === true;
  const stripe = useTicketStripeStatus(user?.id,
    hydrated && isAuthenticated && (TICKET_TEST_ENABLED || TICKET_PILOT_ORIGIN) && (eligible || needsStripe));
  const canConfigure = eligible && stripe.ready;
  const ticketTypes = ticketInventory?.ticket_types;
  const hasOpenReservations = ticketInventory?.has_open_reservations === true;

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { errors },
  } = useForm<EditEventFormData>({
    defaultValues: {
      title: '',
      description: '',
      event_type: 'free',
      status: 'draft',
      start_date: '',
      start_time: '',
      end_date: '',
      end_time: '',
      available_from_date: '',
      available_from_time: '',
      available_to_date: '',
      available_to_time: '',
      is_permanent: false,
      recurrence: '',
      recurrence_weekdays: [],
      location_type: 'onsite',
      online_link: '',
      location_address: '',
      location_city: '',
      location_postal_code: '',
      location_region: '',
      location_lat: null,
      location_lng: null,
      ticket_price: null,
      ticket_url: '',
      participant_limit: null,
      is_limited: false,
      is_fully_booked: false,
      meta_description: '',
    },
  });

  const watchEventType = watch('event_type');
  const watchRecurrence = watch('recurrence');
  const watchRecurrenceWeekdays = watch('recurrence_weekdays');
  const watchLocationType = watch('location_type');
  const watchOnlineEvent = needsOnlineLink(watchLocationType);
  const watchNeedsVenue = needsVenue(watchLocationType);
  const watchFullyBooked = watch('is_fully_booked');
  const watchAll = watch();
  const hasSoldTickets = (ticketTypes || []).some((t: any) => (t.quantity_sold ?? 0) > 0);
  const lockTicketType = event?.event_type === 'platform'
    && (!canConfigure || !ticketTypes || hasSoldTickets || hasOpenReservations);

  // Some sections mount only after the API response resets the form (e.g. paid tickets).
  const focusSection = useCallback((section: HTMLDivElement | null) => {
    if (!section) return;
    requestAnimationFrame(() => {
      if (!section.isConnected) return;
      section.focus({ preventScroll: true });
      section.scrollIntoView({ block: 'start' });
    });
  }, []);

  function qualitySection(field: QualityField, className = '') {
    if (field !== target) return { className };
    return {
      ref: focusSection, id: 'quality-' + field, tabIndex: -1,
      className: className + ' scroll-mt-40 rounded-lg ring-2 ring-primary-500 ring-offset-4 outline-none',
    };
  }

  // ---- Date / time copy-paste support -------------------------------------
  // Native <input type="date|time"> do not accept pasted text in Chrome/Edge,
  // so we parse the clipboard ourselves (via the paste event where available,
  // and via Ctrl/Cmd+V where the browser swallows the paste event).
  const setDateTimeValue = (field: keyof EditEventFormData, value: string) => {
    setValue(field, value as never, { shouldValidate: true, shouldDirty: true });
  };

  const applyPastedDate = (
    text: string,
    dateField: keyof EditEventFormData,
    timeField?: keyof EditEventFormData
  ): boolean => {
    const { date, time } = parsePastedDateTime(text);
    if (!date) return false;
    setDateTimeValue(dateField, date);
    if (timeField && time) setDateTimeValue(timeField, time);
    return true;
  };

  const applyPastedTime = (text: string, timeField: keyof EditEventFormData): boolean => {
    const { time } = parsePastedDateTime(text);
    if (!time) return false;
    setDateTimeValue(timeField, time);
    return true;
  };

  const handleDatePaste = (
    e: ClipboardEvent<HTMLInputElement>,
    dateField: keyof EditEventFormData,
    timeField?: keyof EditEventFormData
  ) => {
    if (applyPastedDate(e.clipboardData.getData('text'), dateField, timeField)) {
      e.preventDefault();
    }
  };

  const handleTimePaste = (e: ClipboardEvent<HTMLInputElement>, timeField: keyof EditEventFormData) => {
    if (applyPastedTime(e.clipboardData.getData('text'), timeField)) {
      e.preventDefault();
    }
  };

  const handleDateKeyDown = (
    e: KeyboardEvent<HTMLInputElement>,
    dateField: keyof EditEventFormData,
    timeField?: keyof EditEventFormData
  ) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') {
      e.preventDefault();
      navigator.clipboard?.readText?.()
        .then((text) => applyPastedDate(text, dateField, timeField))
        .catch(() => {});
    }
  };

  const handleTimeKeyDown = (e: KeyboardEvent<HTMLInputElement>, timeField: keyof EditEventFormData) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') {
      e.preventDefault();
      navigator.clipboard?.readText?.()
        .then((text) => applyPastedTime(text, timeField))
        .catch(() => {});
    }
  };

  // Sesja jest w localStorage — przed hydratacją store'a isAuthenticated jest zawsze false.
  useEffect(() => {
    if (hydrated && !isAuthenticated) {
      const edit = `/moje-wydarzenia/${eventId}/edytuj`;
      router.push('/logowanie?redirect=' + (target ? encodeURIComponent(edit + '?uzupelnij=' + target) : edit));
    }
  }, [hydrated, isAuthenticated, router, eventId, target]);

  useEffect(() => {
    if (!event) return;
    const start = new Date(event.start_date);
    const end = event.end_date ? new Date(event.end_date) : null;
    const rawAvailableFrom = (event as any).available_from ?? (event as any).available_from_date ?? '';
    const rawAvailableTo = (event as any).available_to ?? (event as any).available_to_date ?? '';
    const availableFromDate = typeof rawAvailableFrom === 'string' && rawAvailableFrom
      ? rawAvailableFrom.slice(0, 10)
      : '';
    const availableFromTime = typeof rawAvailableFrom === 'string' && rawAvailableFrom.includes('T')
      ? rawAvailableFrom.slice(11, 16)
      : (typeof (event as any).available_from_time === 'string' ? (event as any).available_from_time : '');
    const availableToDate = typeof rawAvailableTo === 'string' && rawAvailableTo
      ? rawAvailableTo.slice(0, 10)
      : '';
    const availableToTime = typeof rawAvailableTo === 'string' && rawAvailableTo.includes('T')
      ? rawAvailableTo.slice(11, 16)
      : (typeof (event as any).available_to_time === 'string' ? (event as any).available_to_time : '');
    const country = event.location?.country?.toLowerCase();
    const isPoland = !country || ['pl', 'poland', 'polska'].includes(country);
    const registration = acceptsRegistration(event.event_type)
      ? splitRegistration(event.description || '')
      : { description: event.description, url: '' };
    setDescription(registration.description);
    setSignupUrl(registration.url);
    setLocationType(isPoland ? 'poland' : 'foreign');
    // Podgląd zapisanego plakatu; Karta IK ma własny podgląd generowany z danych wydarzenia.
    setGraphicType(event.graphic_type ?? 'poster');
    setIkCardVariant(event.ik_card_variant || DEFAULT_IK_CARD_VARIANT);
    if (event.image && event.graphic_type !== 'ik_card') {
      setImagePreview(event.image);
    }
    if (event.location?.address || event.location?.city) {
      setLocationQuery(
        [event.location?.address, event.location?.city].filter(Boolean).join(', ')
      );
    }
    reset({
      title: event.title,
      description: registration.description,
      event_type: event.event_type,
      status: event.status || 'draft',
      // API zwraca czas lokalny (bez strefy) — toISOString() przesunąłby godziny do UTC.
      start_date: format(start, 'yyyy-MM-dd'),
      start_time: event.start_time_unknown ? '' : format(start, 'HH:mm'),
      end_date: end ? format(end, 'yyyy-MM-dd') : '',
      end_time: end && !event.end_time_unknown ? format(end, 'HH:mm') : '',
      available_from_date: availableFromDate,
      available_from_time: availableFromTime,
      available_to_date: availableToDate,
      available_to_time: availableToTime,
      is_permanent: event.is_permanent,
      recurrence: event.recurrence ?? '',
      recurrence_weekdays: event.recurrence_weekdays ?? [],
      location_type: getLocationType(event),
      online_link: event.online_link || '',
      location_address: event.location?.address || '',
      location_city: event.location?.city || '',
      location_postal_code: event.location?.postal_code || '',
      location_region: event.location?.region || '',
      location_lat: event.location?.latitude ?? null,
      location_lng: event.location?.longitude ?? null,
      ticket_price: event.ticket_price !== undefined && event.ticket_price !== null ? Number(event.ticket_price) : null,
      ticket_url: event.ticket_url || '',
      participant_limit: event.participant_limit || null,
      is_limited: event.is_limited,
      is_fully_booked: event.is_fully_booked,
      meta_description: event.meta_description || '',
    });
  }, [event, reset]);


  useEffect(() => {
    if (!locationQuery || locationQuery.length < 3) {
      setLocationResults([]);
      return;
    }

    const controller = new AbortController();
    setIsSearchingLocation(true);

    const search = async (q: string) => {
      const response = await fetch(
        `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q)}&format=json&addressdetails=1&limit=5&accept-language=pl`,
        { signal: controller.signal }
      );
      const data = await response.json();
      return Array.isArray(data) ? data : [];
    };

    (async () => {
      try {
        let data = await search(locationQuery);
        // Brak wyników? Spróbuj z wyczyszczonym zapytaniem (bez "ul.", inicjałów typu "K." itp.)
        if (data.length === 0) {
          const cleaned = normalizeAddressQuery(locationQuery);
          if (cleaned && cleaned !== locationQuery) {
            data = await search(cleaned);
          }
        }
        setLocationResults(data);
      } catch {
        setLocationResults([]);
      } finally {
        setIsSearchingLocation(false);
      }
    })();

    return () => controller.abort();
  }, [locationQuery]);

  const validatePolishPostalCode = (code: string): boolean => {
    return /^\d{2}-\d{3}$/.test(code.trim());
  };

  const formatPostalCode = (value: string): string => {
    const digits = value.replace(/\D/g, '');
    if (digits.length <= 2) return digits;
    return `${digits.slice(0, 2)}-${digits.slice(2, 5)}`;
  };

  const validatePostalCode = async (postalCode: string): Promise<boolean> => {
    if (!postalCode || locationType !== 'poland') return true;

    setIsValidatingPostalCode(true);
    setPostalCodeValidationMessage(null);

    try {
      const result = await locationsApi.validatePostalCode(postalCode);

      if (!result.valid) {
        setPostalCodeValidationMessage({ type: 'error', message: result.error || 'Nieprawidłowy kod pocztowy' });
        setIsValidatingPostalCode(false);
        return false;
      }

      if (result.city && !watchAll.location_city) {
        setValue('location_city', result.city);
      } else if (result.city && watchAll.location_city && result.city.toLowerCase() !== watchAll.location_city.toLowerCase()) {
        setPostalCodeValidationMessage({
          type: 'suggestion',
          message: `Sugerowane miasto dla tego kodu: ${result.city}`,
        });
      }

      setPostalCodeValidationMessage({ type: 'success', message: 'Kod pocztowy zweryfikowany' });
      setIsValidatingPostalCode(false);
      return true;
    } catch (error) {
      setPostalCodeValidationMessage({ type: 'error', message: 'Błąd podczas walidacji kodu pocztowego' });
      setIsValidatingPostalCode(false);
      return false;
    }
  };

  const validateAddress = async (address: string, city: string): Promise<boolean> => {
    if (!address || !city) return true;

    setIsValidatingAddress(true);
    setAddressValidationMessage(null);

    const normalizedAddress = address.trim().replace(/^ul\.?\s*/i, '');

    try {
      const result = await locationsApi.validateAddress(normalizedAddress, city);

      if (!result.valid) {
        // Nie każdy adres jest w bazie OpenStreetMap (domy rekolekcyjne, małe
        // miejscowości). Nie blokujemy zapisu — pokazujemy tylko podpowiedź.
        setAddressValidationMessage({
          type: 'suggestion',
          message: 'Nie udało się automatycznie potwierdzić adresu w mapach. Jeśli jest poprawny, możesz kontynuować.',
        });
        setIsValidatingAddress(false);
        return true;
      }

      if (result.city && result.city.toLowerCase() !== city.toLowerCase()) {
        setAddressValidationMessage({
          type: 'suggestion',
          message: `Sugerowane miasto: ${result.city}`,
        });
      }

      if (result.postal_code && !watchAll.location_postal_code) {
        setValue('location_postal_code', result.postal_code);
        validatePostalCode(result.postal_code);
      }

      setAddressValidationMessage({ type: 'success', message: 'Adres zweryfikowany' });
      setIsValidatingAddress(false);
      return true;
    } catch (error) {
      setAddressValidationMessage({ type: 'error', message: 'Błąd podczas walidacji adresu' });
      setIsValidatingAddress(false);
      return false;
    }
  };

  const selectLocation = (item: any) => {
    const address = item.address || {};
    const city = address.city || address.town || address.village || '';
    const street = [address.road, address.house_number].filter(Boolean).join(' ');
    const postal = address.postcode || '';
    const region = address.state || '';
    const parsedLat = item.lat !== undefined ? parseFloat(item.lat) : NaN;
    const parsedLng = item.lon !== undefined ? parseFloat(item.lon) : NaN;

    setValue('location_address', street);
    setValue('location_city', city);
    setValue('location_postal_code', postal);
    setValue('location_region', region);
    if (Number.isFinite(parsedLat)) setValue('location_lat', parsedLat);
    if (Number.isFinite(parsedLng)) setValue('location_lng', parsedLng);
    setLocationQuery(item.display_name || `${street}, ${city}`);
    setLocationResults([]);
  };

  // Handle image change
  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    
    // Validate file size (max 5MB)
    if (file.size > 5 * 1024 * 1024) {
      toast.error('Plik jest za duży. Maksymalny rozmiar to 5MB.');
      return;
    }
    
    // Validate file type
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      toast.error('Nieprawidłowy format. Dozwolone: JPG, PNG, WEBP');
      return;
    }
    
    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
  };

  // Remove image
  const removeImage = () => {
    setImageFile(null);
    setImagePreview(null);
  };

  // Dane, z których backend składa Kartę IK (kategorie i Organizator — z zapisanego wydarzenia).
  const ikCardData = {
    title: watchAll.title,
    ...(watchAll.start_date ? buildEventStart(watchAll.start_date, watchAll.start_time) : {}),
    ...buildEventEnd(watchAll.start_date, watchAll.end_date, watchAll.end_time),
    is_permanent: watchAll.is_permanent,
    recurrence: watchAll.is_permanent ? '' : watchAll.recurrence,
    recurrence_weekdays: watchAll.recurrence_weekdays,
    location_type: watchAll.location_type,
    location: needsVenue(watchAll.location_type)
      ? { address: watchAll.location_address, city: watchAll.location_city }
      : undefined,
    categories: event?.categories?.map((category) => category.id),
    event_types: event?.event_types?.map((value) => value.slug),
    event: eventId,
  };

  const updateMutation = useMutation({
    mutationFn: async (data: EditEventFormData) => {
      if (!canConfigure && event?.event_type !== 'platform' && data.event_type === 'platform') {
        throw new Error('Nie można skonfigurować biletów IK dla tego wydarzenia. Odśwież formularz.');
      }
      // Omitting the country would recreate an unchanged foreign venue in Poland.
      const venue = event?.location;
      const sameForeignVenue = locationType === 'foreign' && venue && /^[A-Z]{2}$/.test(venue.country)
        && venue.city === data.location_city && (venue.address || '') === data.location_address;
      const payload = {
        title: data.title,
        description: acceptsRegistration(data.event_type) ? withRegistration(description, signupUrl) : description,
        event_type: lockTicketType ? 'platform' as const : data.event_type,
        status: data.status,
        is_permanent: data.is_permanent,
        recurrence: data.is_permanent ? '' : data.recurrence,
        recurrence_weekdays: data.recurrence_weekdays,
        ...buildEventStart(data.start_date, data.start_time),
        ...buildEventEnd(data.start_date, data.end_date, data.end_time),
        available_from: (data.event_type === 'paid' && data.available_from_date && data.available_from_time)
          ? `${data.available_from_date}T${data.available_from_time}`
          : null,
        available_to: (data.event_type === 'paid' && data.available_to_date && data.available_to_time)
          ? `${data.available_to_date}T${data.available_to_time}`
          : null,
        location_type: data.location_type,
        online_event: needsOnlineLink(data.location_type),
        online_link: needsOnlineLink(data.location_type) ? (data.online_link || undefined) : undefined,
        location: needsVenue(data.location_type) ? {
          country: sameForeignVenue ? venue.country : undefined,
          address: data.location_address || undefined,
          city: data.location_city,
          postal_code: data.location_postal_code || undefined,
          region: data.location_region || undefined,
          latitude: data.location_lat ?? undefined,
          longitude: data.location_lng ?? undefined,
        } : undefined,
        ticket_price: data.event_type === 'paid' ? (data.ticket_price || undefined) : null,
        ticket_url: data.event_type === 'paid' ? data.ticket_url || undefined
          : event?.event_type === 'paid' && data.event_type === 'platform' ? '' : undefined,
        // Brak miejsc można oznaczyć ręcznie bez kasowania limitu uczestników.
        participant_limit: data.participant_limit || null,
        is_limited: !data.participant_limit,
        is_fully_booked: data.is_fully_booked,
        meta_description: data.meta_description || undefined,
        // Zamówiony plakat przygotowuje zespół IK — wtedy wyboru grafiki nie zmieniamy.
        ...(event?.needs_poster ? {} : { graphic_type: graphicType, ik_card_variant: ikCardVariant }),
      };
      return eventsApi.updateEvent(eventId, payload, graphicType === 'poster' ? imageFile ?? undefined : undefined);
    },
    onSuccess: (_data, submitted) => {
      // Inwaliduj cache dla tego wydarzenia
      queryClient.invalidateQueries({ queryKey: ['event', eventId] });
      queryClient.invalidateQueries({ queryKey: ['events', 'detail', event?.slug] });
      queryClient.invalidateQueries({ queryKey: ['events'] });
      queryClient.invalidateQueries({ queryKey: ['my-events'] });
      queryClient.invalidateQueries({ queryKey: ['organizer-dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['ticket-setup', user?.id] });
      queryClient.invalidateQueries({ queryKey: ['ticket-catalog', eventId] });
      queryClient.invalidateQueries({ queryKey: ['organizer-ticket-types', resolvedParams.id, user?.id] });
      
      toast.success('Wydarzenie zostało zapisane!');
      // Małe opóźnienie, żeby toast był widoczny przed przekierowaniem
      setTimeout(() => {
        router.push(TICKET_LIVE_ENABLED && event?.event_type !== 'platform' && submitted.event_type === 'platform'
          ? `/bilety/organizator/zarzadzaj/${eventId}` : target ? dashboard : `/wydarzenia/${event?.slug}`);
      }, 500);
    },
    onError: (error: any) => {
      toast.error(getErrorMessage(error, 'Nie udało się zapisać zmian'));
    },
  });

  const onSubmit = (data: EditEventFormData) => {
    if (acceptsRegistration(data.event_type) && signupUrl.trim() && !registrationUrl(signupUrl)) {
      toast.error(invalidRegistrationMessage);
      document.getElementById('registration-url')?.focus();
      return;
    }
    // Porzucenie Karty IK bez nowego pliku zostawiłoby wydarzenie bez grafiki.
    if (!event?.needs_poster && graphicType === 'poster' && event?.graphic_type === 'ik_card' && !imageFile) {
      toast.error('Prześlij plik plakatu albo zostaw gotową Kartę IK.');
      return;
    }
    if (event?.event_type === 'paid' && data.event_type === 'platform' &&
      !window.confirm('Przejść na bilety IK? Zapisanie usunie z wydarzenia link, cenę i terminy sprzedaży zewnętrznej. Zakup w IK będzie możliwy dopiero po przygotowaniu biletów i zatwierdzeniu sprzedawcy.')) return;
    updateMutation.mutate(data);
  };

  if (!hydrated || !isAuthenticated) return null;

  const backHref = target ? dashboard : event?.slug
    ? `/wydarzenia/${event.slug}`
    : '/moje-wydarzenia';

  return (
    <div className="min-h-screen bg-gray-50 py-8">
      <div className="container mx-auto px-4 max-w-5xl">
        <div className="flex flex-wrap items-center gap-3 mb-6">
          <Link href={backHref} className="btn-secondary">
            <ArrowLeft className="w-4 h-4" />
            {target ? 'Wróć do oceny' : 'Wróć'}
          </Link>
          <h1 className="text-2xl font-bold text-gray-900">Edytuj wydarzenie</h1>
        </div>

        {isLoading || !event ? (
          <div className="card p-6">Ładowanie...</div>
        ) : (
          <div className="space-y-6">
            <OrganizerEventStatus event={event} />
            <div className="bg-white rounded-xl shadow-sm">
              <nav className="flex border-b">
                {[
                  { id: 'basic', label: 'Dane podstawowe' },
                  { id: 'tickets', label: 'Bilety' },
                  { id: 'stats', label: 'Statystyki' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    aria-pressed={activeTab === tab.id}
                    onClick={() => setActiveTab(tab.id as typeof activeTab)}
                    className={`px-3 sm:px-6 py-4 text-sm font-medium border-b-2 transition-colors ${
                      activeTab === tab.id
                        ? 'border-primary-500 text-primary-600'
                        : 'border-transparent text-gray-500 hover:text-gray-700'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </nav>

              <div hidden={activeTab !== 'basic'}>
                <form onSubmit={handleSubmit(onSubmit)} className="p-6 space-y-6">
                  <div {...qualitySection('title')}>
                    <label className="block text-sm font-medium text-gray-700 mb-2">Tytuł</label>
                    <input {...register('title')} className="input w-full" />
                  </div>

                  {/* Grafika wydarzenia: gotowa Karta IK albo własny plakat */}
                  <div {...qualitySection('graphic')}>
                    <label className="block text-sm font-medium text-gray-700 mb-2">Grafika wydarzenia</label>
                    {event?.needs_poster ? (
                      <p className="text-sm text-gray-600">
                        Zamówiony plakat przygotowuje zespół IK — pojawi się tutaj po przesłaniu.
                      </p>
                    ) : (
                      <>
                        {graphicType === 'ik_card' && event?.graphic_type !== 'ik_card' && event?.image && (
                          <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3 mb-3">
                            Po zapisaniu Karta IK zastąpi obecny plakat wydarzenia.
                          </p>
                        )}
                        <EventGraphicPicker
                          graphicType={graphicType}
                          onGraphicTypeChange={setGraphicType}
                          variant={ikCardVariant}
                          onVariantChange={setIkCardVariant}
                          cardData={ikCardData}
                          posterSrc={imagePreview}
                          onPosterChange={handleImageChange}
                          onPosterRemove={removeImage}
                          posterFooter={imageFile && (
                            <p className="mt-2 text-sm text-gray-500">Plakat zapisze się razem z wydarzeniem.</p>
                          )}
                        />
                      </>
                    )}
                  </div>

                  <div {...qualitySection('description')}>
                    <label className="block text-sm font-medium text-gray-700 mb-2">Opis</label>
                    <CKEditorWrapper
                      value={description}
                      onChange={(data: string) => setDescription(data)}
                    />
                  </div>

                  {acceptsRegistration(watchEventType) ? (
                    <RegistrationLinkField value={signupUrl} onChange={setSignupUrl} />
                  ) : signupUrl.trim() ? (
                    <p className="text-sm text-amber-900" role="status">
                      Po zmianie na bilety usuniemy link do zapisów u organizatora. Aby go zachować, przywróć poprzedni rodzaj wydarzenia.
                    </p>
                  ) : null}

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div {...(watchEventType !== 'paid' ? qualitySection('price') : {})}>
                      <label htmlFor="edit-event-type" className="block text-sm font-medium text-gray-700 mb-2">Rodzaj wydarzenia</label>
                      <select
                        id="edit-event-type"
                        {...register('event_type')}
                        className="input w-full"
                        disabled={lockTicketType}
                      >
                        {EVENT_TYPE_CHOICES
                          .filter(({ value }) => value !== 'platform' || canConfigure || event?.event_type === 'platform' || watchEventType === 'platform')
                          .filter(({ value }) => value !== 'unknown' || user?.is_staff || event?.event_type === 'unknown')
                          .map(({ value, label }) => (
                            <option key={value} value={value} disabled={value === 'platform' && !canConfigure && event?.event_type !== 'platform'}>{label}</option>
                          ))}
                      </select>
                      {event?.event_type === 'paid' && watchEventType === 'platform' && (
                        <p role="alert" className="mt-2 text-sm text-amber-800">Po zapisaniu znikną link, cena i terminy sprzedaży zewnętrznej. Aby je zachować, wróć do poprzedniego rodzaju wydarzenia.</p>
                      )}
                      {eligibility?.has_signups && (
                        <p className="mt-2 text-sm text-amber-800">Przed przejściem na bilety IK uzgodnij z obsługą, co zrobić z dotychczasowymi zapisami.</p>
                      )}
                      {activeTab === 'basic' && (needsStripe || (eligible && !stripe.ready)) && (
                        <TicketStripeRequirement status={stripe} recheckEvent={ticketQuery.refetch} />
                      )}
                      {canConfigure && !TICKET_TEST_ENABLED && (
                        <div className="mt-3 rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-950">
                          <strong>{TICKET_LIVE_ENABLED ? 'Bilety przez IK' : 'Wydarzenie objęte pilotażem IK'}</strong>
                          {event?.event_type === 'platform'
                            ? <p className="mt-1">Konto Stripe jest gotowe. Sprawdź dostępność oferty w <Link className="underline" href={`/bilety/organizator/centrum?event=${eventId}`}>Centrum sprzedaży biletów</Link>.</p>
                            : <p className="mt-1">Konto Stripe jest gotowe. Wybierz bilety przez platformę, zapisz wydarzenie i dodaj rodzaje biletów. IK musi zatwierdzić dane sprzedawcy.</p>}
                          {!TICKET_LIVE_ENABLED && eligibility?.checkout_mode === 'disabled' && <p className="mt-1 font-medium">Sprzedaż jest nadal wyłączona.</p>}
                        </div>
                      )}
                      {event?.event_type === 'platform' && hasSoldTickets && (
                        <p className="text-xs text-amber-700 mt-2">
                          Nie możesz zmienić rodzaju wydarzenia, ponieważ bilety zostały już sprzedane.
                        </p>
                      )}
                      {event?.event_type === 'platform' && !hasSoldTickets && hasOpenReservations && (
                        <p className="text-xs text-amber-700 mt-2">
                          Nie możesz zmienić rodzaju wydarzenia, gdy trwa rezerwacja biletów.
                        </p>
                      )}
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">Status</label>
                      {event?.status === 'ai_draft' ? (
                        // Szkic AI publikuje się tylko przyciskiem w panelu — tu edytujemy samą treść.
                        <>
                          <input type="hidden" {...register('status')} />
                          <p className="input w-full bg-gray-50 text-gray-700">{AI_DRAFT_STATUS.label}</p>
                          <p className="text-xs text-gray-500 mt-2">
                            Po zapisaniu zmian zatwierdź szkic w{' '}
                            <Link href={`/admin/wydarzenia?tab=ai&event=${event.id}`} className="text-indigo-600 hover:underline">
                              panelu wydarzeń znalezionych przez AI
                            </Link>.
                          </p>
                        </>
                      ) : (
                        <select {...register('status')} className="input w-full">
                          {STATUS_CHOICES.filter(({ value }) => value === event.status || getOrganizerStatus(event).allowed_transitions.includes(value)).map(({ value, label }) => (
                            <option key={value} value={value}>{value === event.status ? getOrganizerStatus(event).label : value === 'pending' ? 'Wyślij do moderacji' : label}</option>
                          ))}
                        </select>
                      )}
                      {/* Ostrzeżenie o automatycznej zmianie statusu */}
                      {event && shouldAutoClose(event) && watch('status') !== 'closed' && (
                        <div className="mt-2 flex items-start gap-2 p-2 bg-amber-50 rounded-lg border border-amber-200">
                          <AlertTriangle className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
                          <p className="text-xs text-amber-700">
                            Data zakończenia minęła. Wydarzenie zostanie automatycznie zamknięte przy zapisie.
                          </p>
                        </div>
                      )}
                      {event && shouldAutoReopen(event) && event.status === 'closed' && (
                        <div className="mt-2 flex items-start gap-2 p-2 bg-blue-50 rounded-lg border border-blue-200">
                          <AlertTriangle className="w-4 h-4 text-blue-600 mt-0.5 shrink-0" />
                          <p className="text-xs text-blue-700">
                            Data rozpoczęcia jest w przyszłości. Możesz ponownie opublikować wydarzenie.
                          </p>
                        </div>
                      )}
                    </div>
                    <div {...qualitySection('meta')}>
                      <label className="block text-sm font-medium text-gray-700 mb-2">Meta opis (SEO)</label>
                      <input {...register('meta_description')} className="input w-full" />
                    </div>
                  </div>

                  <div {...qualitySection('dates', 'grid grid-cols-1 md:grid-cols-2 gap-4')}>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">Data rozpoczęcia (godzina opcjonalnie)</label>
                      <div className="grid grid-cols-2 gap-2">
                        <input type="date" aria-label="Data rozpoczęcia" {...register('start_date')} onPaste={(e) => handleDatePaste(e, 'start_date', 'start_time')} onKeyDown={(e) => handleDateKeyDown(e, 'start_date', 'start_time')} className="input w-full" />
                        <input type="time" aria-label="Godzina rozpoczęcia" {...register('start_time')} onPaste={(e) => handleTimePaste(e, 'start_time')} onKeyDown={(e) => handleTimeKeyDown(e, 'start_time')} className="input w-full" />
                      </div>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">{watchRecurrence ? 'Ostatni termin (wymagany)' : 'Data zakończenia (opcjonalnie)'}</label>
                      <div className="grid grid-cols-2 gap-2">
                        <input type="date" aria-label="Data zakończenia" {...register('end_date')} onPaste={(e) => handleDatePaste(e, 'end_date', 'end_time')} onKeyDown={(e) => handleDateKeyDown(e, 'end_date', 'end_time')} className="input w-full" />
                        <input type="time" aria-label="Godzina zakończenia" {...register('end_time')} onPaste={(e) => handleTimePaste(e, 'end_time')} onKeyDown={(e) => handleTimeKeyDown(e, 'end_time')} className="input w-full" />
                      </div>
                      <p className="text-xs text-gray-500 mt-1">
                        Puste pola = koniec nie podany. Sama data = znany dzień zakończenia bez godziny.
                      </p>
                    </div>
                  </div>

                  {!watch('is_permanent') && (
                    <RecurrenceFields
                      rule={watchRecurrence}
                      weekdays={watchRecurrenceWeekdays}
                      startDate={watch('start_date')}
                      onRuleChange={(rule) => setValue('recurrence', rule)}
                      onWeekdaysChange={(days) => setValue('recurrence_weekdays', days)}
                    />
                  )}

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">Forma uczestnictwa</label>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {LOCATION_TYPE_CHOICES.map(({ value, label, description }) => {
                        const Icon = LOCATION_TYPE_ICONS[value];
                        return (
                          <label
                            key={value}
                            className={`flex items-start gap-3 p-4 rounded-lg border cursor-pointer transition-colors focus-within:ring-2 focus-within:ring-primary-500 focus-within:ring-offset-2 ${
                              watchLocationType === value
                                ? 'border-primary-500 bg-primary-50'
                                : 'border-gray-200 bg-gray-50 hover:border-primary-300'
                            }`}
                          >
                            <input type="radio" value={value} {...register('location_type')} className="sr-only" />
                            <Icon className="w-5 h-5 text-primary-600 mt-0.5 shrink-0" />
                            <span>
                              <span className="block font-medium text-gray-900">{label}</span>
                              <span className="block text-sm text-gray-500">{description}</span>
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  {watchOnlineEvent && (
                    <div {...qualitySection('online')}>
                      <label className="block text-sm font-medium text-gray-700 mb-2">{watchLocationType === 'broadcast' ? 'Link do transmisji' : 'Link online'}</label>
                      <input {...register('online_link')} className="input w-full" />
                    </div>
                  )}

                  {watchLocationType === 'nationwide' && (
                    <p className="text-sm text-gray-600 p-4 bg-primary-50 border border-primary-200 rounded-lg">
                      Wydarzenie bez jednego adresu — portal pokaże je jako ogólnopolskie. Gdzie dokładnie można
                      wziąć udział (np. w parafiach), opisz w treści wydarzenia.
                    </p>
                  )}

                  {watchNeedsVenue && (
                    <div {...qualitySection('location', 'space-y-4')}>
                      <div className="flex gap-3">
                        <button
                          type="button"
                          onClick={() => setLocationType('poland')}
                          className={`flex items-center gap-2 px-4 py-2 rounded-lg border ${
                            locationType === 'poland'
                              ? 'border-primary-500 bg-primary-50 text-primary-700'
                              : 'border-gray-200 text-gray-600'
                          }`}
                        >
                          <MapPin className="w-4 h-4" />
                          Polska
                        </button>
                        <button
                          type="button"
                          onClick={() => setLocationType('foreign')}
                          className={`flex items-center gap-2 px-4 py-2 rounded-lg border ${
                            locationType === 'foreign'
                              ? 'border-primary-500 bg-primary-50 text-primary-700'
                              : 'border-gray-200 text-gray-600'
                          }`}
                        >
                          <Globe className="w-4 h-4" />
                          Zagranica
                        </button>
                      </div>

                      <div className="relative">
                        <label className="block text-sm font-medium text-gray-700 mb-2">Wyszukaj adres</label>
                        <input
                          value={locationQuery}
                          onChange={(e) => setLocationQuery(e.target.value)}
                          className="input w-full"
                          placeholder="np. ul. Długa 5, Kraków"
                        />
                        {isSearchingLocation && (
                          <div className="absolute right-3 top-10 text-sm text-gray-400">Szukam...</div>
                        )}
                        {locationResults.length > 0 && (
                          <div className="absolute z-10 mt-1 w-full bg-white border border-gray-200 rounded-lg shadow-lg max-h-64 overflow-auto">
                            <div className="flex justify-end p-1">
                              <button
                                type="button"
                                aria-label="Zamknij podpowiedzi adresu"
                                className="text-gray-400 hover:text-gray-700 text-xs px-2 py-1"
                                onClick={() => setLocationResults([])}
                              >
                                Zamknij
                              </button>
                            </div>
                            {locationResults.map((item, index) => (
                              <button
                                key={index}
                                type="button"
                                onClick={() => selectLocation(item)}
                                className="w-full text-left px-4 py-3 hover:bg-gray-50 text-sm border-b last:border-b-0"
                              >
                                {item.display_name}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="md:col-span-2">
                          <label className="block text-sm font-medium text-gray-700 mb-2">Adres</label>
                          <input
                            {...register('location_address')}
                            className="input w-full"
                            placeholder="np. ul. Kościelna 12"
                            onBlur={(e) => {
                              const address = e.target.value.trim();
                              const city = watchAll.location_city?.trim();
                              if (locationType === 'poland' && address && city) {
                                validateAddress(address, city);
                              }
                            }}
                          />
                          {isValidatingAddress && (
                            <p className="text-sm text-blue-600 mt-1">Weryfikacja adresu...</p>
                          )}
                          {addressValidationMessage && (
                            <p
                              className={`text-sm mt-1 ${
                                addressValidationMessage.type === 'success'
                                  ? 'text-green-600'
                                  : addressValidationMessage.type === 'error'
                                  ? 'text-red-600'
                                  : 'text-yellow-600'
                              }`}
                            >
                              {addressValidationMessage.message}
                            </p>
                          )}
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-2">Miasto</label>
                          <input
                            {...register('location_city', {
                              required: watchNeedsVenue ? 'Miasto jest wymagane' : false,
                            })}
                            className="input w-full"
                            placeholder="np. Kraków"
                            onBlur={(e) => {
                              const city = e.target.value.trim();
                              const address = watchAll.location_address?.trim();
                              if (locationType === 'poland' && address && city) {
                                validateAddress(address, city);
                              }
                            }}
                          />
                          {errors.location_city?.message && (
                            <p className="text-sm text-red-600 mt-1">{String(errors.location_city.message)}</p>
                          )}
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-2">
                            Kod pocztowy {locationType === 'poland' && '(XX-XXX)'}
                          </label>
                          <input
                            {...register('location_postal_code', {
                              onChange: (e) => {
                                if (locationType === 'poland') {
                                  const formatted = formatPostalCode(e.target.value);
                                  setValue('location_postal_code', formatted);
                                }
                              },
                              validate: (value) => {
                                if (locationType === 'poland' && value && !validatePolishPostalCode(value)) {
                                  return 'Niepoprawny format kodu (XX-XXX)';
                                }
                                return true;
                              },
                            })}
                            className="input w-full"
                            placeholder={locationType === 'poland' ? 'np. 31-001' : 'np. 10115'}
                            maxLength={locationType === 'poland' ? 6 : 10}
                            onBlur={(e) => {
                              const postalCode = e.target.value.trim();
                              if (locationType === 'poland' && postalCode && validatePolishPostalCode(postalCode)) {
                                validatePostalCode(postalCode);
                              }
                            }}
                          />
                          {isValidatingPostalCode && (
                            <p className="text-sm text-blue-600 mt-1">Weryfikacja kodu pocztowego...</p>
                          )}
                          {postalCodeValidationMessage && (
                            <p
                              className={`text-sm mt-1 ${
                                postalCodeValidationMessage.type === 'success'
                                  ? 'text-green-600'
                                  : postalCodeValidationMessage.type === 'error'
                                  ? 'text-red-600'
                                  : 'text-yellow-600'
                              }`}
                            >
                              {postalCodeValidationMessage.message}
                            </p>
                          )}
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-2">Region</label>
                          <input
                            {...register('location_region')}
                            className="input w-full"
                            placeholder="np. Małopolskie"
                          />
                        </div>
                      </div>

                      {/* Ręczne współrzędne – gdy adresu nie da się znaleźć na mapie */}
                      <div className="mt-4">
                        <button
                          type="button"
                          onClick={() => setShowManualCoords((v) => !v)}
                          className="text-sm text-primary-600 hover:text-primary-700 underline"
                        >
                          {showManualCoords
                            ? 'Ukryj ręczne współrzędne'
                            : 'Nie możesz znaleźć adresu? Wpisz współrzędne ręcznie'}
                        </button>

                        {showManualCoords && (
                          <div className="mt-3 p-4 bg-blue-50 border border-blue-200 rounded-lg">
                            <p className="text-sm text-gray-600 mb-3">
                              Otwórz miejsce w Mapach Google, kliknij na nim prawym przyciskiem
                              i wybierz współrzędne, aby je skopiować, a następnie wklej je poniżej
                              (np. <span className="font-mono">49.6210, 20.2540</span>).
                            </p>

                            <div className="mb-3">
                              <label className="block text-sm font-medium text-gray-700 mb-2">
                                Wklej współrzędne z Map Google
                              </label>
                              <input
                                type="text"
                                inputMode="decimal"
                                className="input w-full"
                                placeholder="np. 49.6210, 20.2540"
                                onChange={(e) => {
                                  const match = e.target.value.match(
                                    /(-?\d{1,3}(?:[.,]\d+)?)\s*[,; ]\s*(-?\d{1,3}(?:[.,]\d+)?)/
                                  );
                                  if (match) {
                                    const lat = parseFloat(match[1].replace(',', '.'));
                                    const lng = parseFloat(match[2].replace(',', '.'));
                                    if (Number.isFinite(lat)) setValue('location_lat', lat);
                                    if (Number.isFinite(lng)) setValue('location_lng', lng);
                                  }
                                }}
                              />
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                              <div>
                                <label className="block text-sm font-medium text-gray-700 mb-2">
                                  Szerokość (latitude)
                                </label>
                                <input
                                  type="number"
                                  step="any"
                                  {...register('location_lat', { valueAsNumber: true })}
                                  className="input w-full"
                                  placeholder="np. 49.6210"
                                />
                              </div>
                              <div>
                                <label className="block text-sm font-medium text-gray-700 mb-2">
                                  Długość (longitude)
                                </label>
                                <input
                                  type="number"
                                  step="any"
                                  {...register('location_lng', { valueAsNumber: true })}
                                  className="input w-full"
                                  placeholder="np. 20.2540"
                                />
                              </div>
                            </div>
                            <p className="text-xs text-gray-500 mt-2">
                              Współrzędne są opcjonalne – pomagają dokładnie pokazać wydarzenie
                              na mapie, gdy adres nie zostanie rozpoznany automatycznie.
                            </p>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {!watchFullyBooked && (
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">Limit uczestników</label>
                        <input type="number" min={1} placeholder="Bez limitu" {...register('participant_limit', { valueAsNumber: true })} className="input w-full" />
                      </div>
                    )}
                    <div className="flex items-center justify-between p-4 bg-gray-50 rounded-lg">
                      <div>
                        <h3 className="font-medium text-gray-900">Brak miejsc</h3>
                        <p className="text-sm text-gray-500">Zaznacz ręcznie, gdy wydarzenie jest pełne</p>
                      </div>
                      <label className="relative inline-flex items-center cursor-pointer">
                        <input type="checkbox" {...register('is_fully_booked')} className="sr-only peer" />
                        <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-primary-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-primary-500" />
                      </label>
                    </div>
                  </div>

                  {watchEventType === 'paid' && (
                    <div className="bg-gray-50 rounded-xl p-4 space-y-4">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div {...qualitySection('price')}>
                          <label className="block text-sm font-medium text-gray-700 mb-2">Cena biletu (PLN)</label>
                          <input
                            type="number"
                            step="0.01"
                            {...register('ticket_price', {
                            })}
                            className="input w-full"
                          />
                        </div>
                        <div {...qualitySection('tickets')}>
                          <label className="block text-sm font-medium text-gray-700 mb-2">Link do biletów zewnętrznych</label>
                          <div className="flex items-center gap-2">
                            <input
                              {...register('ticket_url', {
                              })}
                              className="input w-full"
                            />
                            <div className="px-3 py-3 bg-gray-100 rounded-lg border border-gray-200">
                              <ExternalLink className="w-4 h-4 text-gray-500" />
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-2">Bilety dostępne od</label>
                          <div className="grid grid-cols-2 gap-2">
                            <input
                              type="date"
                              aria-label="Bilety dostępne od — data"
                              {...register('available_from_date', {
                              })}
                              onPaste={(e) => handleDatePaste(e, 'available_from_date', 'available_from_time')}
                              onKeyDown={(e) => handleDateKeyDown(e, 'available_from_date', 'available_from_time')}
                              className="input w-full"
                            />
                            <input
                              type="time"
                              aria-label="Bilety dostępne od — godzina"
                              {...register('available_from_time', {
                              })}
                              onPaste={(e) => handleTimePaste(e, 'available_from_time')}
                              onKeyDown={(e) => handleTimeKeyDown(e, 'available_from_time')}
                              className="input w-full"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-2">Bilety dostępne do</label>
                          <div className="grid grid-cols-2 gap-2">
                            <input
                              type="date"
                              aria-label="Bilety dostępne do — data"
                              {...register('available_to_date', {
                              })}
                              onPaste={(e) => handleDatePaste(e, 'available_to_date', 'available_to_time')}
                              onKeyDown={(e) => handleDateKeyDown(e, 'available_to_date', 'available_to_time')}
                              className="input w-full"
                            />
                            <input
                              type="time"
                              aria-label="Bilety dostępne do — godzina"
                              {...register('available_to_time', {
                              })}
                              onPaste={(e) => handleTimePaste(e, 'available_to_time')}
                              onKeyDown={(e) => handleTimeKeyDown(e, 'available_to_time')}
                              className="input w-full"
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="flex justify-end">
                    <button 
                      type="submit" 
                      className="btn btn-primary" 
                      disabled={updateMutation.isPending}
                    >
                      {updateMutation.isPending ? (
                        <>
                          <span className="animate-spin h-4 w-4 border-2 border-white border-t-transparent rounded-full" />
                          Zapisywanie...
                        </>
                      ) : (
                        <>
                          <Save className="w-4 h-4" />
                          Zapisz zmiany
                        </>
                      )}
                    </button>
                  </div>
                </form>
              </div>

              {activeTab === 'tickets' && (
                <div className="p-4 sm:p-6 space-y-6">
                  <EditTicketPanel
                    status={stripe}
                    eligibility={eligibility}
                    loading={ticketQuery.isLoading}
                    failed={ticketQuery.isError}
                    savedPlatform={savedPlatform}
                    selectedPlatform={watchEventType === 'platform'}
                    recheckEvent={ticketQuery.refetch}
                    showEventType={() => {
                      setActiveTab('basic');
                      requestAnimationFrame(() => {
                        const field = document.getElementById('edit-event-type');
                        field?.focus({ preventScroll: true });
                        field?.scrollIntoView({ block: 'center' });
                      });
                    }}
                  >
                    <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                      <div>
                        <h2 className="text-lg font-semibold text-gray-900">Bilety i sprzedaż</h2>
                        <p className="text-sm text-gray-600">Zarządzaj typami biletów i zamówieniami</p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Link href={`/bilety/organizator/zarzadzaj/${eventId}`} className="btn-secondary">
                          <Ticket className="w-4 h-4" />
                          Zarządzaj biletami
                        </Link>
                        <Link href={`/bilety/organizator/zarzadzaj/${eventId}/zamowienia`} className="btn-secondary">
                          Zamówienia
                        </Link>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div className="card p-4">
                        <div className="text-sm text-gray-500">Typy biletów</div>
                        <div className="text-2xl font-bold text-gray-900">{ticketTypes?.length || 0}</div>
                      </div>
                      <div className="card p-4">
                        <div className="text-sm text-gray-500">Łączna pula</div>
                        <div className="text-2xl font-bold text-gray-900">
                          {ticketTypes?.reduce((sum: number, t: any) => sum + (t.quantity_total || 0), 0) || 0}
                        </div>
                      </div>
                      <div className="card p-4">
                        <div className="text-sm text-gray-500">Sprzedane</div>
                        <div className="text-2xl font-bold text-gray-900">
                          {ticketTypes?.reduce((sum: number, t: any) => sum + (t.quantity_sold || 0), 0) || 0}
                        </div>
                      </div>
                    </div>
                  </EditTicketPanel>
                </div>
              )}

              {activeTab === 'stats' && (
                <div className="p-6 space-y-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-semibold text-gray-900">Statystyki</h2>
                      <p className="text-sm text-gray-600">Raport otworzy się w nowej karcie. Niezapisane zmiany zostaną tutaj.</p>
                    </div>
                    {canConfigure && (
                      <Link href="/bilety/organizator/wyplaty" className="btn-secondary">
                        <BarChart3 className="w-4 h-4" />
                        Panel wypłat
                      </Link>
                    )}
                  </div>
                  <Link href={`/moje-wydarzenia/${eventId}/statystyki`} target="_blank" rel="noopener noreferrer"
                    prefetch={false} className="inline-flex items-center gap-2 font-semibold text-sky-700 underline">
                    <ExternalLink className="w-4 h-4 shrink-0" aria-hidden />
                    Otwórz statystyki wydarzenia
                  </Link>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
