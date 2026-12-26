'use client';

import { useState, useRef, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { compactEventDate, warsawToday } from '@/lib/eventCalendar';
import { LightPage, light, account } from '@/components/account/LightPage';
import {
  ArrowLeft, Users,
  Download, Search, CheckCircle, XCircle, Clock,
  Trash2, ChevronLeft, ChevronRight, Inbox, FileText,
  Loader2
} from 'lucide-react';
import { get, patch, del, getErrorMessage } from '@/lib/api/client';
import { useAuthStore, useHydration } from '@/stores/authStore';
import toast from 'react-hot-toast';
import { ParticipantMessage } from './ParticipantMessage';
import { registrationSummary, validCsv, type StatusCounts } from './registrationActions';

interface Registration {
  id: number;
  user: {
    id: number;
    username: string;
    email: string;
    first_name: string;
    last_name: string;
    profile_image?: string;
  };
  registration_date: string;
  attended: boolean;
  notes: string;
  status: 'pending' | 'confirmed' | 'cancelled';
}

interface Event {
  id: number;
  event_type: string;
  title: string;
  slug: string;
  start_date: string;
  end_date: string;
  location?: {
    name: string;
    city: string;
  };
  participant_limit: number | null;
  owner: number;
}

interface RegistrationsResponse {
  count: number;
  active_count: number;
  status_counts: StatusCounts;
  next: string | null;
  previous: string | null;
  results: Registration[];
}

type StatusFilter = 'all' | 'pending' | 'confirmed' | 'cancelled';

export default function EventRegistrationsPage() {
  const params = useParams();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { isAuthenticated, user } = useAuthStore();
  const hydrated = useHydration();

  const eventId = params.id as string;
  
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [actionLoading, setActionLoading] = useState<number | null>(null);
  const [exporting, setExporting] = useState(false);
  const exportRequest = useRef<AbortController | null>(null);
  useEffect(() => {
    setExporting(false);
    return () => {
      exportRequest.current?.abort();
      exportRequest.current = null;
    };
  }, [eventId, user?.id]);
  const pageSize = 10;

  // Pobierz dane wydarzenia
  const { data: event, isLoading: eventLoading } = useQuery({
    queryKey: ['registration-event', eventId, user?.id],
    queryFn: () => get<Event>(`/events/${eventId}/`),
    enabled: !!eventId && hydrated && isAuthenticated,
    staleTime: 0,
    refetchOnWindowFocus: true,
  });

  const manual = !!event && event.event_type !== 'platform' && hydrated && isAuthenticated;
  useEffect(() => {
    if (hydrated && isAuthenticated && event?.event_type === 'platform') {
      router.replace(`/bilety/organizator/zarzadzaj/${event.id}/zamowienia`);
    }
  }, [event, hydrated, isAuthenticated, router]);

  // Pobierz rejestracje
  const { data: registrationsData, isLoading: registrationsLoading, isError: registrationsError } = useQuery({
    queryKey: ['event-registrations', eventId, user?.id, currentPage, statusFilter, searchQuery],
    queryFn: ({ signal }) => {
      const params = new URLSearchParams({
        page: currentPage.toString(),
        page_size: pageSize.toString(),
      });
      if (statusFilter !== 'all') {
        params.append('status', statusFilter);
      }
      if (searchQuery) {
        params.append('search', searchQuery);
      }
      return get<RegistrationsResponse>(`/events/${eventId}/registrations/?${params}`, { signal });
    },
    enabled: manual,
    gcTime: 0,
    retry: false,
  });

  const stats = registrationsError ? null : registrationSummary(registrationsData);
  const registrations = registrationsData?.results || [];
  const totalCount = registrationsData?.count || 0;
  const totalPages = Math.ceil(totalCount / pageSize);

  // Mutacja aktualizacji statusu
  const updateStatusMutation = useMutation({
    mutationFn: ({ registrationId, status }: { registrationId: number; status: string }) =>
      patch(`/events/${eventId}/registrations/${registrationId}/`, { status }),
    onSuccess: () => {
      toast.success('Status zaktualizowany');
      queryClient.invalidateQueries({ queryKey: ['event-registrations'] });
    },
    onError: (error) => {
      toast.error(getErrorMessage(error, 'Nie udało się zaktualizować statusu'));
    },
    onSettled: () => {
      setActionLoading(null);
    },
  });

  // Mutacja oznaczania obecności
  const updateAttendanceMutation = useMutation({
    mutationFn: ({ registrationId, attended }: { registrationId: number; attended: boolean }) =>
      patch(`/events/${eventId}/registrations/${registrationId}/`, { attended }),
    onSuccess: () => {
      toast.success('Obecność zaktualizowana');
      queryClient.invalidateQueries({ queryKey: ['event-registrations'] });
    },
    onError: (error) => {
      toast.error(getErrorMessage(error, 'Nie udało się zaktualizować obecności'));
    },
    onSettled: () => {
      setActionLoading(null);
    },
  });

  // Mutacja usuwania rejestracji
  const deleteRegistrationMutation = useMutation({
    mutationFn: (registrationId: number) =>
      del(`/events/${eventId}/registrations/${registrationId}/`),
    onSuccess: () => {
      toast.success('Rejestracja usunięta');
      queryClient.invalidateQueries({ queryKey: ['event-registrations'] });
    },
    onError: (error) => {
      toast.error(getErrorMessage(error, 'Nie udało się usunąć rejestracji'));
    },
    onSettled: () => {
      setActionLoading(null);
    },
  });

  const handleStatusUpdate = (registrationId: number, status: string) => {
    setActionLoading(registrationId);
    updateStatusMutation.mutate({ registrationId, status });
  };

  const handleAttendanceUpdate = (registrationId: number, attended: boolean) => {
    setActionLoading(registrationId);
    updateAttendanceMutation.mutate({ registrationId, attended });
  };

  const handleDelete = (registrationId: number) => {
    if (!confirm('Czy na pewno chcesz usunąć tę rejestrację?')) return;
    setActionLoading(registrationId);
    deleteRegistrationMutation.mutate(registrationId);
  };

  // Pełną listę przygotowuje API po ponownym sprawdzeniu uprawnień organizatora.
  const exportToCSV = async () => {
    if (!stats?.total || exportRequest.current) return;
    const request = new AbortController();
    exportRequest.current = request;
    setExporting(true);
    try {
      const file = await get<Blob>(`/events/${eventId}/registrations/export/`, {
        responseType: 'blob', signal: request.signal, timeout: 120_000,
      });
      if (request.signal.aborted || useAuthStore.getState().user?.id !== user?.id) return;
      if (!validCsv(file)) throw new Error('Niepoprawny plik CSV');
      const link = document.createElement('a');
      const url = URL.createObjectURL(file);
      link.href = url;
      link.download = `rejestracje-${event?.slug || eventId}-${warsawToday()}.csv`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      if (!request.signal.aborted) toast.error(getErrorMessage(error, 'Nie udało się pobrać pełnej listy. Spróbuj ponownie.'));
    } finally {
      if (exportRequest.current === request) {
        exportRequest.current = null;
        setExporting(false);
      }
    }
  };

  // Export do PDF (placeholder)
  const exportToPDF = () => {
    toast('Eksport do PDF będzie dostępny wkrótce', { icon: '📄' });
  };

  const getUserDisplayName = (user: Registration['user']) => {
    if (user.first_name || user.last_name) {
      return `${user.first_name || ''} ${user.last_name || ''}`.trim();
    }
    return user.username;
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'confirmed':
        return (
          <span className="inline-flex items-center gap-1 whitespace-nowrap px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-50 text-emerald-800 border border-emerald-200">
            <CheckCircle className="w-3.5 h-3.5" />
            Potwierdzona
          </span>
        );
      case 'pending':
        return (
          <span className="inline-flex items-center gap-1 whitespace-nowrap px-2.5 py-1 rounded-full text-xs font-medium bg-amber-50 text-amber-900 border border-amber-200">
            <Clock className="w-3.5 h-3.5" />
            Oczekująca
          </span>
        );
      case 'cancelled':
        return (
          <span className="inline-flex items-center gap-1 whitespace-nowrap px-2.5 py-1 rounded-full text-xs font-medium bg-rose-50 text-rose-800 border border-rose-200">
            <XCircle className="w-3.5 h-3.5" />
            Anulowana
          </span>
        );
      default:
        return null;
    }
  };

  const handleSearchChange = (value: string) => {
    setSearchQuery(value);
    setCurrentPage(1);
  };

  const handleStatusFilterChange = (value: StatusFilter) => {
    setStatusFilter(value);
    setCurrentPage(1);
  };

  // Sesja jest w localStorage — przed hydratacją store'a isAuthenticated jest zawsze false.
  useEffect(() => {
    if (hydrated && !isAuthenticated) {
      router.push(`/logowanie?redirect=/moje-wydarzenia/${eventId}/rejestracje`);
    }
  }, [hydrated, isAuthenticated, router, eventId]);

  if (!hydrated || !isAuthenticated) {
    return null;
  }

  if (!manual) {
    if (!eventLoading && !event) {
      return (
        <LightPage title="Rejestracje" description="Nie udało się pobrać wydarzenia." art="error" width="compact">
          <Link className={light.link} href="/moje-wydarzenia">
            <ArrowLeft size={17} aria-hidden /> Moje wydarzenia
          </Link>
        </LightPage>
      );
    }
    return (
      <div role="status" className={light.loading}>
        <Loader2 className="animate-spin text-sky-700" aria-hidden />
        {eventLoading ? 'Ładowanie wydarzenia…' : 'Otwieram zamówienia i bilety…'}
      </div>
    );
  }
  const backHref = event?.slug
    ? `/wydarzenia/${event.slug}`
    : `/moje-wydarzenia/${eventId}/edytuj`;

  const summary = [
    { label: 'Wszystkie', count: stats?.total, icon: Users, tone: 'bg-sky-50 text-sky-800' },
    { label: 'Potwierdzone', count: stats?.confirmed, icon: CheckCircle, tone: 'bg-emerald-50 text-emerald-800' },
    { label: 'Oczekujące', count: stats?.pending, icon: Clock, tone: 'bg-amber-50 text-amber-800' },
    { label: 'Anulowane', count: stats?.cancelled, icon: XCircle, tone: 'bg-rose-50 text-rose-800' },
  ];

  const avatar = (registration: Registration) => (
    <div className="relative grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-full bg-sky-100 font-semibold text-sky-800">
      {registration.user.profile_image ? (
        <Image
          src={registration.user.profile_image}
          alt={getUserDisplayName(registration.user)}
          fill
          sizes="40px"
          className="object-cover"
        />
      ) : getUserDisplayName(registration.user).charAt(0).toUpperCase()}
    </div>
  );

  const attendance = (registration: Registration) => (
    <input
      type="checkbox"
      aria-label={`Obecność — ${getUserDisplayName(registration.user)}`}
      checked={registration.attended}
      onChange={(e) => handleAttendanceUpdate(registration.id, e.target.checked)}
      disabled={registration.status === 'cancelled' || actionLoading === registration.id}
      className="h-5 w-5 shrink-0 cursor-pointer rounded accent-sky-700 disabled:cursor-not-allowed disabled:opacity-50"
    />
  );

  const actions = (registration: Registration) => (
    <div className={`flex flex-wrap items-center justify-end gap-2 text-sm font-medium ${registration.status === 'pending' ? 'w-full sm:w-auto' : ''}`}>
      {registration.status === 'pending' && (
        <button
          onClick={() => handleStatusUpdate(registration.id, 'confirmed')}
          disabled={actionLoading === registration.id}
          className="min-h-11 flex-auto whitespace-nowrap rounded-lg bg-emerald-50 px-2.5 py-2 text-emerald-800 hover:bg-emerald-100 disabled:opacity-50 lg:min-h-10 lg:flex-none"
        >
          Potwierdź
        </button>
      )}
      {registration.status !== 'cancelled' && (
        <button
          onClick={() => handleStatusUpdate(registration.id, 'cancelled')}
          disabled={actionLoading === registration.id}
          className="min-h-11 flex-auto whitespace-nowrap rounded-lg bg-rose-50 px-2.5 py-2 text-rose-800 hover:bg-rose-100 disabled:opacity-50 lg:min-h-10 lg:flex-none"
        >
          Anuluj
        </button>
      )}
      <button
        onClick={() => handleDelete(registration.id)}
        disabled={actionLoading === registration.id}
        className="grid h-11 w-11 place-items-center rounded-lg text-slate-500 hover:bg-rose-50 hover:text-rose-800 disabled:opacity-50 lg:h-10 lg:w-10"
        aria-label={`Usuń rejestrację — ${getUserDisplayName(registration.user)}`}
        title="Usuń rejestrację"
      >
        <Trash2 size={18} aria-hidden />
      </button>
    </div>
  );

  return (
    <LightPage
      title="Rejestracje"
      description={event.title}
      art="participants"
      width="wide"
      back={
        <Link href={backHref} className={light.link}>
          <ArrowLeft size={17} aria-hidden /> Powrót do wydarzenia
        </Link>
      }
    >
      <dl className="mb-5 grid grid-cols-2 gap-2 sm:gap-4 lg:grid-cols-4" aria-label="Podsumowanie rejestracji">
        {summary.map(({ label, count, icon: Icon, tone }) => (
          <div
            key={label}
            className={`${account.panel} grid grid-cols-[auto_1fr] items-center gap-x-2 p-3 sm:gap-x-4 sm:p-5`}
          >
            <dt className="contents">
              <span className={`col-start-2 row-start-1 justify-self-end rounded-xl p-1.5 sm:col-start-1 sm:row-span-2 sm:row-start-1 sm:p-3 ${tone}`}>
                <Icon size={20} aria-hidden />
              </span>
              <span className="col-span-2 row-start-2 text-xs text-slate-600 sm:text-sm sm:col-span-1 sm:col-start-2">{label}</span>
            </dt>
            <dd className="col-start-1 row-start-1 text-2xl font-bold tabular-nums sm:col-start-2">
              {count ?? '—'}
            </dd>
          </div>
        ))}
      </dl>

      <section aria-label="Lista uczestników" className={account.panel}>
        <div className="flex flex-col gap-3 p-4 sm:px-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="grid min-w-0 gap-3 sm:grid-cols-[minmax(0,1fr)_12rem] lg:flex-1">
            <div className="relative">
              <Search size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" aria-hidden />
              <input
                type="text"
                aria-label="Szukaj po imieniu lub adresie e-mail"
                placeholder="Imię lub adres e-mail"
                value={searchQuery}
                onChange={(e) => handleSearchChange(e.target.value)}
                className={`${light.input} ${account.search}`}
              />
            </div>
            <select
              aria-label="Status rejestracji"
              value={statusFilter}
              onChange={(e) => handleStatusFilterChange(e.target.value as StatusFilter)}
              className={light.input}
            >
              <option value="all">Wszystkie statusy</option>
              <option value="pending">Oczekujące</option>
              <option value="confirmed">Potwierdzone</option>
              <option value="cancelled">Anulowane</option>
            </select>
          </div>
          <div className="flex flex-wrap gap-2">
            <ParticipantMessage key={`${eventId}-${user?.id}`} eventId={eventId} recipients={stats?.recipients} />
            <button onClick={exportToCSV} disabled={exporting || !stats?.total}
              className={`${account.secondary} flex-1 sm:flex-none`} title="Pobierz wszystkie rejestracje bez filtrów">
              {exporting ? <Loader2 className="animate-spin" size={17} aria-hidden /> : <Download size={17} aria-hidden />}
              {exporting ? 'Pobieranie…' : 'CSV'}
            </button>
            <button onClick={exportToPDF} className={`${account.secondary} flex-1 sm:flex-none`}>
              <FileText size={17} aria-hidden /> PDF <span className="text-xs font-normal">wkrótce</span>
            </button>
          </div>
        </div>

        {registrationsData && !registrationsError && !stats && (
          <p role="alert" className={light.error}>Podsumowanie jest niedostępne. Odśwież stronę przed eksportem lub wysyłką.</p>
        )}
        {registrationsLoading ? (
          <div role="status" className="border-t border-slate-200 px-4 py-10 text-center text-slate-600">
            <Loader2 className="mx-auto mb-3 animate-spin text-sky-700" aria-hidden />
            Ładowanie rejestracji…
          </div>
        ) : registrationsError ? (
          <div className="px-4 pb-4 sm:px-5">
            <p className={light.error} role="alert">Nie udało się pobrać listy uczestników. Odśwież stronę, aby spróbować ponownie.</p>
          </div>
        ) : registrations.length === 0 ? (
          <div role="status" className={`${account.empty} border-t border-slate-200`}>
            <div><Inbox size={30} aria-hidden /></div>
            <h2 className="mb-2 text-xl font-semibold">Brak rejestracji</h2>
            <p>
              {searchQuery || statusFilter !== 'all'
                ? 'Nie znaleziono rejestracji pasujących do filtrów.'
                : 'To wydarzenie nie ma jeszcze żadnych rejestracji.'}
            </p>
          </div>
        ) : (
          <>
            <div className="hidden overflow-x-auto lg:block">
              <table className="w-full table-fixed text-left text-sm">
                <caption className="sr-only">Uczestnicy wydarzenia</caption>
                <thead className="border-y border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th scope="col" className="py-3 pl-5 pr-2 font-semibold">Uczestnik</th>
                    <th scope="col" className="w-[20%] px-2 py-3 font-semibold">E-mail</th>
                    <th scope="col" className="w-32 px-2 py-3 font-semibold">Data rejestracji</th>
                    <th scope="col" className="w-36 px-2 py-3 font-semibold">Status</th>
                    <th scope="col" className="w-24 px-2 py-3 text-center font-semibold">Obecność</th>
                    <th scope="col" className="w-64 py-3 pl-2 pr-5 text-right font-semibold">Akcje</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {registrations.map((registration) => (
                    <tr key={registration.id} className="hover:bg-sky-50/60">
                      <td className="py-4 pl-5 pr-2">
                        <div className="flex items-center gap-2">
                          {avatar(registration)}
                          <span className="min-w-0 font-semibold">{getUserDisplayName(registration.user)}</span>
                        </div>
                      </td>
                      <td className="px-2 py-4">
                        <a href={`mailto:${registration.user.email}`} className="text-sky-800 hover:underline">
                          {registration.user.email}
                        </a>
                      </td>
                      <td className="px-2 py-4 text-slate-600">
                        {compactEventDate(registration.registration_date)}
                      </td>
                      <td className="px-2 py-4">{getStatusBadge(registration.status)}</td>
                      <td className="px-2 py-4 text-center">{attendance(registration)}</td>
                      <td className="py-4 pl-2 pr-5">{actions(registration)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="divide-y divide-slate-200 border-t border-slate-200 lg:hidden">
              {registrations.map((registration) => (
                <div key={registration.id} className="space-y-3 p-4">
                  <div className="flex min-w-0 items-center gap-3">
                    {avatar(registration)}
                    <div className="min-w-0 text-sm">
                      <p className="font-semibold">{getUserDisplayName(registration.user)}</p>
                      <p className="text-slate-600">{registration.user.email}</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {getStatusBadge(registration.status)}
                    <span className="text-xs text-slate-600">
                      {compactEventDate(registration.registration_date)}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                    <label className="flex min-h-11 items-center gap-2 text-sm text-slate-700">
                      {attendance(registration)} Obecność
                    </label>
                    {actions(registration)}
                  </div>
                </div>
              ))}
            </div>

            {totalPages > 1 && (
              <nav className="flex flex-col items-center justify-between gap-3 border-t border-slate-200 px-2 py-4 sm:flex-row sm:px-5" aria-label="Strony rejestracji">
                <p className="text-sm text-slate-600">
                  Pokazano {(currentPage - 1) * pageSize + 1}–{Math.min(currentPage * pageSize, totalCount)} z {totalCount} rejestracji
                </p>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    disabled={currentPage === 1}
                    aria-label="Poprzednia strona"
                    className="rounded-lg p-2 text-slate-600 hover:bg-sky-50 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <ChevronLeft size={20} aria-hidden />
                  </button>
                  {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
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
                        onClick={() => setCurrentPage(pageNum)}
                        aria-current={currentPage === pageNum ? 'page' : undefined}
                        className={`h-10 w-9 rounded-lg text-sm font-medium sm:w-10 ${
                          currentPage === pageNum ? 'bg-sky-700 text-white' : 'text-slate-600 hover:bg-sky-50'
                        }`}
                      >
                        {pageNum}
                      </button>
                    );
                  })}
                  <button
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    disabled={currentPage === totalPages}
                    aria-label="Następna strona"
                    className="rounded-lg p-2 text-slate-600 hover:bg-sky-50 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <ChevronRight size={20} aria-hidden />
                  </button>
                </div>
              </nav>
            )}
          </>
        )}
      </section>
    </LightPage>
  );
}
