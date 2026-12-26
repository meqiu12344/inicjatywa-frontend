// ========================
// Base Types
// ========================

export interface User {
  id: number;
  username: string;
  email: string;
  first_name: string;
  last_name: string;
  is_staff?: boolean;
  profile?: Profile;
}

export interface Profile {
  id: number;
  user?: User;
  role: 'user' | 'organizer' | 'admin';
  bio?: string;
  avatar?: string;
  is_organizer: boolean;
  organization_name?: string;
  organization_logo?: string;
  organization_description?: string;
  website?: string;
  phone?: string;
  facebook_url?: string;
  instagram_url?: string;
  is_public: boolean;
  total_events: number;
  average_rating?: number;
  review_count: number;
  email_verified?: boolean;
  phone_number?: string;
  created_at: string;
  organizer_request_pending?: boolean;
  /** Zaufany Organizator — wydarzenia trafiają na portal bez kolejki moderacyjnej. */
  publishes_without_moderation?: boolean;
}

// ========================
// Location Types
// ========================

export interface Location {
  id: number;
  country: string;
  country_name?: string;
  postal_code?: string;
  city: string;
  region?: string;
  address?: string;
  latitude?: number;
  longitude?: number;
}

// ========================
// Category Types
// ========================

export interface Category {
  id: number;
  name: string;
  slug: string;
  display_name?: string;
  icon?: string;
  color?: string;
  event_count?: number;
}

export interface Tag {
  id: number;
  name: string;
  slug: string;
}

// ========================
// Nowy podział: Rodzaj / Dla kogo / Tematyka / Zasoby katolickie (słowniki: GET /api/classification/)
// ========================

export type ClassificationField = 'event_types' | 'audiences' | 'topics' | 'resource_types';

export interface ClassificationValue {
  id: number;
  name: string;
  slug: string;
  // Aktualne, publiczne wydarzenia z tą wartością (tylko w słowniku).
  event_count?: number;
  // „Dla wszystkich” — nie łączy się z innymi grupami.
  is_exclusive?: boolean;
}

export interface ClassificationDimension {
  field: ClassificationField;
  label: string;
  limit: number | null;
  required: boolean;
  values: ClassificationValue[];
}

// Wybór w formularzu, filtrze albo preferencjach — slugi wartości dla każdego pola.
export type ClassificationChoice = Record<ClassificationField, string[]>;

export interface EventClassification {
  event_types?: ClassificationValue[];
  audiences?: ClassificationValue[];
  topics?: ClassificationValue[];
  resource_types?: ClassificationValue[];
}

// ========================
// Event Types
// ========================

// Rodzaj wydarzenia to zarazem stan ceny: ask_organizer = „Cena: zapytaj Organizatora”, unknown = brak informacji.
export type EventType = 'free' | 'voluntary' | 'platform' | 'paid' | 'ask_organizer' | 'unknown';
// Forma uczestnictwa — niezależna od kategorii (charakteru) wydarzenia.
// hybrid — na miejscu i online, broadcast — transmisja, nationwide — ogólnopolskie / wiele lokalizacji, bez jednego adresu
export type LocationType = 'onsite' | 'online' | 'hybrid' | 'broadcast' | 'nationwide';
// ai_draft — szkic z API asystenta AI, widoczny tylko w panelu admina
export type EventStatus = 'pending' | 'public' | 'draft' | 'hidden' | 'closed' | 'ai_draft';

// Wydarzenie cykliczne: start_date = pierwszy termin, end_date = dzień ostatniego terminu,
// godziny obu dat dotyczą każdego spotkania.
export type RecurrenceRule = '' | 'weekly' | 'biweekly' | 'monthly_day' | 'monthly_weekday';

export interface EventOccurrence {
  start: string;
  end: string;
}

export interface RecurrenceInfo {
  recurrence?: RecurrenceRule;
  // 0 = poniedziałek; tylko dla powtarzania co tydzień / co 2 tygodnie
  recurrence_weekdays?: number[];
  recurrence_label?: string;
  next_occurrence?: EventOccurrence | null;
  // Terminy z zakresu date_from–date_to zapytania (kalendarz) albo najbliższe terminy
  occurrences?: EventOccurrence[];
}

export interface Event extends RecurrenceInfo, EventClassification {
  id: number;
  title: string;
  slug: string;
  description: string;
  short_description?: string;
  start_date: string;
  start_time_unknown?: boolean;
  end_date?: string;
  // Znany dzień zakończenia bez godziny — pokazujemy samą datę.
  end_time_unknown?: boolean;
  is_permanent: boolean;
  categories: Category[];
  category?: Category;
  tags: Tag[];
  location?: Location;
  organizer?: string;
  organizer_website?: string;
  image?: string;
  image_thumbnail?: string;
  graphic_type?: GraphicType;
  ik_card_variant?: string;
  event_type: EventType;
  status: EventStatus;
  is_top10: boolean;
  ticket_price?: number | null;
  participant_limit?: number;
  is_limited: boolean;
  available_from?: string;
  available_to?: string;
  ticket_url?: string | null;
  location_type?: LocationType;
  online_event: boolean;
  online_link?: string;
  created_at: string;
  updated_at: string;
  visible: boolean;
  user: User;
  meta_description?: string;
  is_promoted: boolean;
  promotion_level?: 'bronze' | 'silver' | 'gold';
  promotion?: PromotionStatus | null;
  organizer_status?: OrganizerEventStatus | null;
  views_count?: number;
  registrations_count?: number;
  is_registered?: boolean;
  can_register?: boolean;
  /** Manual closure or a full quota of confirmed ordinary registrations. */
  registration_full?: boolean;
  is_fully_booked: boolean;
  needs_poster?: boolean;
  organizer_profile?: {
    id: number;
    slug: string;
    name: string;
    logo?: string | null;
    verified: boolean;
    description?: string | null;
    is_platform?: boolean;
    assigned?: boolean;
  } | null;
}

export interface OrganizerEventStatus {
  code: EventStatus | 'rejected' | 'ended' | 'unknown';
  label: string;
  description: string;
  rejection_reason: string;
  allowed_transitions: EventStatus[];
}

export interface PromotionStatus {
  promotion_id: number;
  level: 'bronze' | 'silver' | 'gold';
  level_display: string;
  start_date: string;
  end_date: string;
  payment_status: 'pending' | 'paid' | 'failed' | 'refunded';
  status: 'pending' | 'active' | 'failed' | 'refunded' | 'expired' | 'scheduled' | 'inactive';
  status_display: string;
  is_active: boolean;
  days_remaining: number;
}

/** Tylko dla właściciela wydarzenia i uprawnionych osób z obsługi. */
export interface TicketCounts {
  buyers: number;
  orders: number;
  tickets: number;
  entries: number;
  unused: number;
}

export interface EventListItem extends RecurrenceInfo {
  ticket_counts?: TicketCounts;
  id: number;
  // Dodatkowe pola listy /events/promoted/.
  short_description?: string;
  ticket_price?: string | number | null;
  // Zasób bez terminu (aplikacja, media, wydarzenie stałe) — w wynikach za aktualnymi wydarzeniami
  is_resource?: boolean;
  organizer_id?: number;
  title: string;
  slug: string;
  start_date: string;
  start_time_unknown?: boolean;
  end_date?: string;
  end_time_unknown?: boolean;
  is_permanent?: boolean;
  location?: {
    city: string;
    region?: string;
    address?: string;
  };
  image_thumbnail?: string;
  image?: string;
  graphic_type?: GraphicType;
  event_type: EventType;
  status?: EventStatus;
  categories: Pick<Category, 'id' | 'name' | 'slug'>[];
  category?: Pick<Category, 'id' | 'name' | 'slug'>;
  event_types?: ClassificationValue[];
  audiences?: ClassificationValue[];
  topics?: ClassificationValue[];
  resource_types?: ClassificationValue[];
  is_promoted: boolean;
  promotion_level?: 'bronze' | 'silver' | 'gold';
  promotion_id?: number;
  promotion?: PromotionStatus | null;
  organizer_status?: OrganizerEventStatus | null;
  is_fully_booked: boolean;
  location_type?: LocationType;
  online_event: boolean;
  description?: string;
  registrations_count?: number;
  views_count?: number;
}

export interface EventFilters {
  search?: string;
  promoted?: boolean;
  // Stare linki (?categories=ID) — backend tłumaczy je na nowe pola.
  category?: number;
  categories?: number[];
  // Nowy podział: slugi; OR w obrębie pola, AND między polami.
  event_types?: string[];
  audiences?: string[];
  topics?: string[];
  resource_types?: string[];
  city?: string;
  region?: string;
  radius_km?: number;
  radius_city?: string;
  date_from?: string;
  date_to?: string;
  event_type?: EventType;
  online?: boolean;
  location_type?: LocationType;
  // Wybrane formy uczestnictwa (np. tylko hybrydowe i transmisje), niezależnie od kategorii.
  participation?: LocationType[];
  // true — jawnie dołącz ogólnopolskie do filtra miejsca; domyślnie miejsce oznacza tylko lokalne wydarzenia.
  include_nationwide?: boolean;
  has_tickets?: boolean;
  ordering?: string;
  page?: number;
  page_size?: number;
}

// Grafika wydarzenia: własny plakat Organizatora albo gotowa Karta Informacyjna IK generowana przez portal.
export type GraphicType = 'poster' | 'ik_card';

export interface IkCardVariant {
  id: string;
  name: string;
  background: string;
  band: string;
  accent: string;
  text: string;
}

export interface CreateEventData {
  title: string;
  description: string;
  start_date: string;
  // Organizator nie podał godziny — start_date to 00:00 tego dnia.
  start_time_unknown?: boolean;
  end_date?: string | null;
  end_time_unknown?: boolean;
  is_permanent?: boolean;
  recurrence?: RecurrenceRule;
  recurrence_weekdays?: number[];
  categories?: number[];
  event_types?: string[];
  audiences?: string[];
  topics?: string[];
  resource_types?: string[];
  location_id?: number;
  location?: {
    address?: string;
    city: string;
    postal_code?: string;
    region?: string;
    country?: string;
    latitude?: number;
    longitude?: number;
  };
  organizer?: string;
  organizer_website?: string;
  event_type?: EventType;
  ticket_price?: number | null;
  participant_limit?: number | null;
  is_limited?: boolean;
  available_from?: string | null;
  available_to?: string | null;
  is_fully_booked?: boolean;
  needs_poster?: boolean;
  graphic_type?: GraphicType;
  ik_card_variant?: string;
  ticket_url?: string | null;
  location_type?: LocationType;
  online_event?: boolean;
  online_link?: string;
  meta_description?: string;
  status?: EventStatus;
  tags?: string[];
  ticket_types?: TicketTypeInput[];
}

export interface TicketTypeInput {
  name: string;
  price: number;
  quantity: number;
  description?: string;
  required_document?: string;
  max_per_order?: number;
}

// ========================
// Registration Types
// ========================

export interface EventRegistration {
  id: number;
  event: Event;
  user: User;
  registered_at: string;
  status: 'pending' | 'confirmed' | 'cancelled';
  attended: boolean;
  notes?: string;
}

// ========================
// Ticket Types
// ========================

export interface TicketType {
  id: number;
  event: number;
  name: string;
  description?: string;
  required_document?: string;
  price: number;
  quantity: number;
  quantity_sold: number;
  quantity_available: number;
  sales_start?: string;
  sales_end?: string;
  is_available: boolean;
  max_per_order: number;
}

export interface Ticket {
  id: number;
  ticket_type: TicketType;
  order: number;
  ticket_code: string;
  qr_code_url: string;
  status: 'valid' | 'used' | 'cancelled' | 'refunded';
  used_at?: string;
}

export interface TicketOrder {
  id: number;
  order_number: string;
  user: User;
  event: Event;
  tickets: Ticket[];
  total_amount: number;
  platform_fee: number;
  organizer_amount: number;
  status: 'pending' | 'paid' | 'failed' | 'refunded' | 'partial_refund';
  payment_intent_id?: string;
  created_at: string;
  paid_at?: string;
}

// ========================
// Promotion Types
// ========================

export type PromotionLevel = 'bronze' | 'silver' | 'gold';

export interface EventPromotion {
  id: number;
  event: Event;
  level: PromotionLevel;
  start_date: string;
  end_date: string;
  is_active: boolean;
  payment_status: 'pending' | 'paid' | 'failed' | 'refunded';
  price_paid: number;
  views_count: number;
  clicks_count: number;
}

// ========================
// Organizer Types
// ========================

export interface OrganizerReview {
  id: number;
  organizer: Profile;
  user: User;
  rating: number;
  comment?: string;
  response?: string;
  created_at: string;
  updated_at: string;
}

export interface OrganizerStats {
  total_events: number;
  upcoming_events: number;
  past_events: number;
  total_registrations: number;
  total_tickets_sold: number;
  total_revenue: number;
  average_rating: number;
  review_count: number;
}

// ========================
// Newsletter Types
// ========================

export interface Newsletter {
  id: number;
  title: string;
  slug: string;
  content: string;
  sent_at?: string;
  is_published: boolean;
}

export interface NewsletterSubscription {
  email: string;
  is_active: boolean;
  subscribed_at: string;
}

// ========================
// Auth Types
// ========================

export interface LoginCredentials {
  email: string;
  password: string;
}

export interface RegisterData {
  press_return?: string;
  email: string;
  username: string;
  password: string;
  password_confirm: string;
  first_name?: string;
  last_name?: string;
  phone_number?: string;
  want_organizer_role?: boolean;
  organization_name?: string;
  organization_nip?: string;
  organization_website?: string;
  organization_description?: string;
  organizer_motivation?: string;
  organization_logo?: File;
  recaptcha_token?: string;
}

export interface AuthTokens {
  access: string;
  refresh: string;
}

export interface AuthUser {
  user: User;
  profile: Profile;
  tokens: AuthTokens;
}

// ========================
// API Response Types
// ========================

export interface PaginatedResponse<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

export interface ApiError {
  message: string;
  errors?: Record<string, string[]>;
  code?: string;
}
