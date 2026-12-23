'use client';

import Link from 'next/link';
import { SettlementPanel, type SettlementSummary } from '../../Settlement';
import { TicketFeePreview } from '../../TicketFeePreview';
import { documentError, documentLocked, TicketDocumentField, TicketDocumentNotice } from '@/app/bilety/TicketDocument';
import { TicketInventory, PoolInventory, type Inventory } from './TicketInventory';
import { saleWindow } from './saleWindow';
import { Attendance } from '../../Attendance';
import type { TicketCounts } from '@/types';
import { Activity, TicketCheck, AlertTriangle, Ticket, Plus, Trash2, Pencil, X, Check, ScanLine, DoorOpen } from 'lucide-react';
import { use } from 'react';
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useAuthStore, useHydration } from '@/stores/authStore';
import { apiClient, getErrorMessage } from '@/lib/api/client';
import { useGateExpiry, type GateWindow } from '@/lib/gate/useGateExpiry';
import { MIN_NEW_TICKET_PRICE, canConfigureTickets, supportsTicketMode, TICKET_PILOT_ORIGIN, TICKET_TEST_ENABLED, type TicketCatalog, warsawTime } from '@/lib/ticketSales';

interface Props {
  params: Promise<{ eventId: string }>;
}

interface TicketType {
  id: number;
  name: string;
  description?: string;
  required_document?: string;
  document_locked?: boolean;
  price: number;
  quantity_total: number;
  quantity_sold: number;
  quantity_reserved: number;
  available_now: number;
  sales_status: string;
  max_per_order: number;
  is_active: boolean;
  is_hidden: boolean;
  sales_start?: string | null;
  sales_end?: string | null;
}

interface TicketTypesResponse extends GateWindow {
  inventory: Inventory;
  checkout_start_before?: string | null;
  checkout_message?: string;
  ticket_counts?: TicketCounts;
  settlement?: SettlementSummary;
  ticket_types: TicketType[];
  remaining_capacity: number | null;
  checkout_mode: TicketCatalog['checkout_mode'];
  can_configure_tickets?: boolean;
  stripe_required?: boolean;
  stripe_connected: boolean;
  can_manage_payouts: boolean;
}

const formatCurrency = (value: number) => {
  return new Intl.NumberFormat('pl-PL', {
    style: 'currency',
    currency: 'PLN',
    minimumFractionDigits: 2,
  }).format(value);
};

export default function OrganizerManageTicketsPage({ params }: Props) {
  const resolvedParams = use(params);
  const router = useRouter();
  const { isAuthenticated, isOrganizer, user } = useAuthStore();
  const hydrated = useHydration();
  const queryClient = useQueryClient();
  const [formMessage, setFormMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editFormData, setEditFormData] = useState({
    name: '',
    description: '',
    required_document: null as string | null,
    price: '',
    quantity: '',
    max_per_order: '5',
    sales_start_date: '',
    sales_start_time: '',
    sales_end_date: '',
    sales_end_time: '',
    is_active: true,
    is_hidden: false,
  });
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    required_document: null as string | null,
    price: '',
    quantity: '',
    max_per_order: '5',
    sales_start_date: '',
    sales_start_time: '',
    sales_end_date: '',
    sales_end_time: '',
    is_active: true,
    is_hidden: false,
  });

  useEffect(() => {
    if (hydrated && !isAuthenticated) {
      router.push('/logowanie?redirect=/moje-wydarzenia');
    }
  }, [hydrated, isAuthenticated, router]);

  const { data, isLoading, isError, dataUpdatedAt } = useQuery({
    queryKey: ['organizer-ticket-types', resolvedParams.eventId, user?.id],
    queryFn: async () => {
      const response = await apiClient.get(`/tickets/organizer/event/${resolvedParams.eventId}/`);
      return response.data as TicketTypesResponse;
    },
    enabled: hydrated && isAuthenticated && !!resolvedParams.eventId,
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    refetchInterval: query => query.state.data?.checkout_mode === 'disabled' ? false : 60000,
  });

  const { expired } = useGateExpiry(data, dataUpdatedAt);
  const canEdit = canConfigureTickets(data) && (data?.stripe_connected === true || data?.checkout_mode === 'simulation');
  const needsStripe = data?.stripe_required && data.can_manage_payouts && isOrganizer()
    && (TICKET_TEST_ENABLED || TICKET_PILOT_ORIGIN);
  const checkout = supportsTicketMode(data?.checkout_mode ?? 'disabled');

  const createMutation = useMutation({
    mutationFn: async (windowFields: { sales_start: string; sales_end: string }) => {
      const payload = {
        name: formData.name.trim(),
        description: formData.description.trim(),
        required_document: formData.required_document?.trim() ?? '',
        price: Number(formData.price || 0),
        quantity_total: Number(formData.quantity || 0),
        max_per_order: Number(formData.max_per_order || 5),
        is_active: formData.is_active,
        is_hidden: formData.is_hidden,
        ...windowFields,
      };
      return apiClient.post(`/tickets/organizer/event/${resolvedParams.eventId}/types/`, payload);
    },
    onSuccess: () => {
      setFormMessage({ type: 'success', text: 'Bilet został dodany.' });
      setFormData({
        name: '',
        description: '',
        required_document: null,
        price: '',
        quantity: '',
        max_per_order: '5',
        sales_start_date: '',
        sales_start_time: '',
        sales_end_date: '',
        sales_end_time: '',
        is_active: true,
        is_hidden: false,
      });
      queryClient.invalidateQueries({ queryKey: ['organizer-ticket-types', resolvedParams.eventId] });
    },
    onError: (error) => {
      setFormMessage({ type: 'error', text: getErrorMessage(error, 'Nie udało się dodać biletu.') });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (typeId: number) => {
      return apiClient.delete(`/tickets/organizer/event/${resolvedParams.eventId}/types/${typeId}/`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['organizer-ticket-types', resolvedParams.eventId] });
    },
    onError: (error: any) => {
      const message = getErrorMessage(error, 'Nie udało się usunąć biletu.');
      setFormMessage({ type: 'error', text: message });
    },
  });

  const updateMutation = useMutation({
    mutationFn: async ({ typeId, payload }: { typeId: number; payload: object }) => {
      return apiClient.put(`/tickets/organizer/event/${resolvedParams.eventId}/types/${typeId}/`, payload);
    },
    onSuccess: () => {
      setFormMessage({ type: 'success', text: 'Bilet został zaktualizowany.' });
      setEditingId(null);
      queryClient.invalidateQueries({ queryKey: ['organizer-ticket-types', resolvedParams.eventId] });
    },
    onError: (error) => {
      setFormMessage({ type: 'error', text: getErrorMessage(error, 'Nie udało się zaktualizować biletu.') });
    },
  });

  const handleEditStart = (type: TicketType) => {
    // API podaje już datę i godzinę warszawską z przesunięciem UTC. Nie konwertuj do strefy urządzenia.
    const toDatePart = (iso?: string | null) => iso ? iso.slice(0, 10) : '';
    const toTimePart = (iso?: string | null) => iso ? iso.slice(11, 16) : '';
    setEditFormData({
      name: type.name,
      description: type.description || '',
      required_document: type.required_document || null,
      price: String(type.price),
      quantity: String(type.quantity_total),
      max_per_order: String(type.max_per_order),
      sales_start_date: toDatePart(type.sales_start),
      sales_start_time: toTimePart(type.sales_start),
      sales_end_date: toDatePart(type.sales_end),
      sales_end_time: toTimePart(type.sales_end),
      is_active: type.is_active,
      is_hidden: type.is_hidden,
    });
    setFormMessage(null);
    setEditingId(type.id);
  };

  const handleUpdate = (e: React.FormEvent, typeId: number) => {
    e.preventDefault();
    setFormMessage(null);
    if (!editFormData.name.trim()) {
      setFormMessage({ type: 'error', text: 'Podaj nazwę biletu.' });
      return;
    }
    const type = data?.ticket_types.find(item => item.id === typeId);
    if (!type) return;
    const requiredDocument = documentLocked(type) ? type.required_document || null : editFormData.required_document;
    const invalidDocument = documentError(requiredDocument);
    if (invalidDocument) {
      setFormMessage({ type: 'error', text: invalidDocument });
      return;
    }
    const dates = saleWindow(editFormData, type);
    if (!dates.values) {
      setFormMessage({ type: 'error', text: dates.error });
      return;
    }
    const payload = {
      name: editFormData.name.trim(),
      description: editFormData.description.trim(),
      required_document: requiredDocument?.trim() ?? '',
      price: Number(editFormData.price || 0),
      quantity_total: Number(editFormData.quantity || 0),
      max_per_order: Number(editFormData.max_per_order || 5),
      is_active: editFormData.is_active,
      is_hidden: editFormData.is_hidden,
      ...dates.values,
    };
    updateMutation.mutate({ typeId, payload });
  };

  const handleCreate = (event: React.FormEvent) => {
    event.preventDefault();
    setFormMessage(null);
    if (!formData.name.trim()) {
      setFormMessage({ type: 'error', text: 'Podaj nazwę biletu.' });
      return;
    }
    const invalidDocument = documentError(formData.required_document);
    if (invalidDocument) {
      setFormMessage({ type: 'error', text: invalidDocument });
      return;
    }
    const dates = saleWindow(formData);
    if (!dates.values) {
      setFormMessage({ type: 'error', text: dates.error });
      return;
    }
    createMutation.mutate(dates.values);
  };

  const ticketTypes = data?.ticket_types || [];
  const deadline = warsawTime(data?.checkout_start_before);
  const deadlineHint = deadline && (
    <p className="text-sm text-slate-600">
      Kupujący może rozpocząć nową płatność tylko przed <strong>{deadline}</strong> (czas polski).
      Wcześniejszy koniec sprzedaży skraca ten czas.
    </p>
  );
  const previousPrice = Number(ticketTypes.find(type => type.id === editingId)?.price);
  const editMinimum = Number(editFormData.price) === previousPrice
    ? Math.min(previousPrice, MIN_NEW_TICKET_PRICE) : MIN_NEW_TICKET_PRICE;

  if (!hydrated || !isAuthenticated) return null;

  return (
    <div className="min-h-screen bg-gray-50 py-12 px-4">
      <div className="max-w-5xl mx-auto">
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-8">
          <div className="flex items-center gap-3 mb-6">
            <TicketCheck className="w-8 h-8 text-indigo-600" />
            <h1 className="text-3xl font-bold text-gray-900">Zarządzanie biletami</h1>
          </div>
          {data?.can_manage_payouts && isOrganizer() && (
            <Link href={`/bilety/organizator/centrum?event=${encodeURIComponent(resolvedParams.eventId)}`} prefetch={false}
              className="-mt-4 mb-3 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-indigo-700 hover:underline">
              <Ticket className="h-4 w-4 shrink-0" aria-hidden />
              Centrum sprzedaży biletów
            </Link>
          )}

          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-6">
            <div className="text-sm text-gray-600">
              Wydarzenie ID: <strong>{resolvedParams.eventId}</strong>
            </div>
            <div className="flex flex-wrap items-center gap-4">
              {expired ? <span className="text-sm font-medium text-slate-600">Dostęp do bramek wygasł</span> : <a
                href={`/bilety/skaner/${resolvedParams.eventId}`}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors"
              >
                <ScanLine className="w-4 h-4" />
                Skanuj bilety
              </a>}
              <Link
                href={`/bilety/organizator/zarzadzaj/${resolvedParams.eventId}/bramki`}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-gray-900 hover:bg-gray-800 rounded-lg transition-colors"
              >
                <DoorOpen className="w-4 h-4" />
                Bramki
              </Link>
                <Link
                  href={`/bilety/organizator/zarzadzaj/${resolvedParams.eventId}/bramki/wejscia`}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors"
                >
                  <Activity className="w-4 h-4" aria-hidden />
                  Wejścia na żywo
                </Link>
              <Link
                href={`/bilety/organizator/zarzadzaj/${resolvedParams.eventId}/zamowienia`}
                className="text-indigo-600 hover:underline"
              >
                Zobacz zamówienia
              </Link>
              <Link href="/moje-wydarzenia" className="text-indigo-600 hover:underline">
                ← Wróć do moich wydarzeń
              </Link>
            </div>
          </div>

          {isLoading && (
            <div className="text-gray-600">Ładowanie biletów...</div>
          )}

          {isError && (
            <div className="flex items-start gap-2 text-red-600">
              <AlertTriangle className="w-5 h-5" />
              Nie udało się pobrać biletów.
            </div>
          )}

          {!isLoading && !isError && data && (
            <>
              {canEdit && data?.checkout_mode === 'disabled' && (
                <p className="mb-4 rounded-lg bg-sky-50 p-4 text-sm text-sky-950">
                  Przygotowujesz ofertę pilotażową. Możesz ustawić ceny i pule. Zakup biletów pozostaje wyłączony.
                </p>
              )}
              {needsStripe ? (
                <section className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-950">
                  <h2 className="font-bold">Najpierw skonfiguruj konto Stripe</h2>
                  <p className="mt-1">Dodawanie biletów wymaga aktywnych płatności i wypłat. Dotychczasowe zamówienia nadal możesz przeglądać.</p>
                  <Link href="/bilety/organizator/wyplaty" className="mt-3 inline-flex font-semibold text-sky-800 underline">
                    Otwórz panel wypłat
                  </Link>
                </section>
              ) : !canEdit ? (
                <p className="mb-6 rounded-lg bg-amber-50 p-4 text-sm text-amber-950">
                  Sprzedaż biletów przez platformę jest wyłączona. Możesz przeglądać dotychczasowe bilety i zamówienia.
                </p>
              ) : data.checkout_mode !== 'simulation' && (
                <section className="mb-6 rounded-lg border border-indigo-100 bg-indigo-50 p-4 text-sm text-indigo-950">
                  <h2 className="font-semibold">{TICKET_TEST_ENABLED ? 'Płatności testowe' : 'Płatności Stripe'}</h2>
                  <p className="mt-1">
                    {data.stripe_connected
                      ? 'Konto Stripe organizatora jest gotowe do płatności.'
                      : 'Aby kupujący mogli zapłacić za bilety, organizator wydarzenia musi dokończyć konfigurację konta Stripe.'}
                  </p>
                  {data.can_manage_payouts && isOrganizer() && (
                    <Link className="mt-2 inline-block font-semibold text-indigo-700 hover:underline" href="/bilety/organizator/wyplaty">
                      {data.stripe_connected ? 'Sprawdź status konta Stripe'
                        : TICKET_TEST_ENABLED ? 'Skonfiguruj testowe konto Stripe' : 'Skonfiguruj konto Stripe'}
                    </Link>
                  )}
                </section>
              )}
              {canEdit && (
                <div className="mb-8 rounded-lg border border-gray-200 p-5">
                  <div className="flex items-center gap-2 mb-4">
                    <Plus className="w-5 h-5 text-indigo-600" />
                    <h2 className="text-lg font-semibold text-gray-900">Dodaj typ biletu</h2>
                  </div>
                  <form onSubmit={handleCreate} className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">Nazwa biletu</label>
                        <input
                          value={formData.name}
                          onChange={(e) => setFormData((prev) => ({ ...prev, name: e.target.value }))}
                          className="input w-full"
                          placeholder="np. Standard"
                        />
                      </div>
                      <div>
                        <label htmlFor="ticket-price" className="block text-sm font-medium text-gray-700 mb-2">Cena (min. {MIN_NEW_TICKET_PRICE} zł)</label>
                        <input
                          id="ticket-price"
                          type="number"
                          step="0.01"
                          max="999999.99"
                          required min={MIN_NEW_TICKET_PRICE} value={formData.price}
                          onChange={(e) => setFormData((prev) => ({ ...prev, price: e.target.value }))}
                          className="input w-full"
                          placeholder="np. 20,00"
                        />
                      </div>
                    </div>
                    <TicketFeePreview price={formData.price} />
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">Opis</label>
                      <input
                        value={formData.description}
                        onChange={(e) => setFormData((prev) => ({ ...prev, description: e.target.value }))}
                        className="input w-full"
                        placeholder="Krótki opis"
                      />
                    </div>
                    <TicketDocumentField
                      value={formData.required_document}
                      onChange={required_document => setFormData(prev => ({ ...prev, required_document }))}
                    />
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">Pula</label>
                        <input
                          type="number"
                          required min="1" value={formData.quantity}
                          onChange={(e) => setFormData((prev) => ({ ...prev, quantity: e.target.value }))}
                          className="input w-full"
                          placeholder="100"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">Max na zamówienie</label>
                        <input
                          type="number"
                          required min="1" max="50" value={formData.max_per_order}
                          onChange={(e) => setFormData((prev) => ({ ...prev, max_per_order: e.target.value }))}
                          className="input w-full"
                          placeholder="5"
                        />
                      </div>
                      <div className="flex items-center gap-4">
                        <label className="flex items-center gap-2 text-sm text-gray-700">
                          <input
                            type="checkbox"
                            checked={formData.is_active}
                            onChange={(e) => setFormData((prev) => ({ ...prev, is_active: e.target.checked }))}
                          />
                          Aktywny
                        </label>
                        <label className="flex items-center gap-2 text-sm text-gray-700">
                          <input
                            type="checkbox"
                            checked={formData.is_hidden}
                            onChange={(e) => setFormData((prev) => ({ ...prev, is_hidden: e.target.checked }))}
                          />
                          Ukryty
                        </label>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">Sprzedaż od (czas polski)</label>
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="date"
                            value={formData.sales_start_date}
                            onChange={(e) => setFormData((prev) => ({ ...prev, sales_start_date: e.target.value }))}
                            className="input w-full"
                          />
                          <input
                            type="time"
                            value={formData.sales_start_time}
                            onChange={(e) => setFormData((prev) => ({ ...prev, sales_start_time: e.target.value }))}
                            className="input w-full"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">Sprzedaż do (czas polski)</label>
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="date"
                            value={formData.sales_end_date}
                            onChange={(e) => setFormData((prev) => ({ ...prev, sales_end_date: e.target.value }))}
                            className="input w-full"
                          />
                          <input
                            type="time"
                            value={formData.sales_end_time}
                            onChange={(e) => setFormData((prev) => ({ ...prev, sales_end_time: e.target.value }))}
                            className="input w-full"
                          />
                        </div>
                      </div>
                    </div>

                    {deadlineHint}
                    {formMessage && (
                      <div role="status" className={formMessage.type === 'success' ? 'text-emerald-600 text-sm' : 'text-red-600 text-sm'}>
                        {formMessage.text}
                      </div>
                    )}

                    <button
                      type="submit"
                      className="btn btn-primary"
                      disabled={createMutation.isPending}
                    >
                      {createMutation.isPending ? 'Dodawanie...' : 'Dodaj bilet'}
                    </button>
                  </form>
                </div>
              )}

              {data.inventory && <TicketInventory
                inventory={data.inventory} remaining={data.remaining_capacity}
                checkout={checkout}
                message={checkout ? data.checkout_message : undefined}
              />}

              {data.ticket_counts && <Attendance counts={data.ticket_counts} />}
              {data?.settlement && <SettlementPanel data={data.settlement} />}

              {ticketTypes.length === 0 ? (
                <div className="text-gray-600">Brak typów biletów dla tego wydarzenia.</div>
              ) : (
                <div className="space-y-4">
                  {ticketTypes.map((type) => (
                    <div key={type.id} className="border border-gray-200 rounded-lg p-4">
                      {canEdit && editingId === type.id ? (
                        <form onSubmit={(e) => handleUpdate(e, type.id)} className="space-y-4">
                          <div className="flex items-center justify-between mb-2">
                            <h3 className="font-semibold text-gray-900">Edytuj: {type.name}</h3>
                            <button type="button" onClick={() => setEditingId(null)} className="text-gray-400 hover:text-gray-600">
                              <X className="w-5 h-5" />
                            </button>
                          </div>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div>
                              <label className="block text-sm font-medium text-gray-700 mb-1">Nazwa biletu</label>
                              <input value={editFormData.name} onChange={(e) => setEditFormData((p) => ({ ...p, name: e.target.value }))} className="input w-full" />
                            </div>
                            <div>
                              <label htmlFor="edit-ticket-price" className="block text-sm font-medium text-gray-700 mb-1">Cena (PLN)</label>
                              <input id="edit-ticket-price" type="number" step="0.01" required max="999999.99" min={editMinimum}
                                value={editFormData.price} onChange={(e) => setEditFormData((p) => ({ ...p, price: e.target.value }))} className="input w-full" />
                              <p className="mt-1 text-xs text-gray-600">Nowa cena musi wynosić co najmniej {MIN_NEW_TICKET_PRICE} zł.</p>
                            </div>
                          </div>
                          <TicketFeePreview price={editFormData.price} minimum={editMinimum} />
                          <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">Opis</label>
                            <input value={editFormData.description} onChange={(e) => setEditFormData((p) => ({ ...p, description: e.target.value }))} className="input w-full" placeholder="Krótki opis" />
                          </div>
                          <TicketDocumentField
                            locked={documentLocked(type)}
                            value={documentLocked(type) ? type.required_document || null : editFormData.required_document}
                            onChange={required_document => setEditFormData(prev => ({ ...prev, required_document }))}
                          />
                          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            <div>
                              <label className="block text-sm font-medium text-gray-700 mb-1">Pula</label>
                              <input type="number" required min="1" value={editFormData.quantity} onChange={(e) => setEditFormData((p) => ({ ...p, quantity: e.target.value }))} className="input w-full" />
                            </div>
                            <div>
                              <label className="block text-sm font-medium text-gray-700 mb-1">Max na zamówienie</label>
                              <input type="number" required min="1" max="50" value={editFormData.max_per_order} onChange={(e) => setEditFormData((p) => ({ ...p, max_per_order: e.target.value }))} className="input w-full" />
                            </div>
                            <div className="flex items-center gap-4 pt-6">
                              <label className="flex items-center gap-2 text-sm text-gray-700">
                                <input type="checkbox" checked={editFormData.is_active} onChange={(e) => setEditFormData((p) => ({ ...p, is_active: e.target.checked }))} />
                                Aktywny
                              </label>
                              <label className="flex items-center gap-2 text-sm text-gray-700">
                                <input type="checkbox" checked={editFormData.is_hidden} onChange={(e) => setEditFormData((p) => ({ ...p, is_hidden: e.target.checked }))} />
                                Ukryty
                              </label>
                            </div>
                          </div>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div>
                              <label className="block text-sm font-medium text-gray-700 mb-1">Sprzedaż od (czas polski)</label>
                              <div className="grid grid-cols-2 gap-2">
                                <input type="date" value={editFormData.sales_start_date} onChange={(e) => setEditFormData((p) => ({ ...p, sales_start_date: e.target.value }))} className="input w-full" />
                                <input type="time" value={editFormData.sales_start_time} onChange={(e) => setEditFormData((p) => ({ ...p, sales_start_time: e.target.value }))} className="input w-full" />
                              </div>
                            </div>
                            <div>
                              <label className="block text-sm font-medium text-gray-700 mb-1">Sprzedaż do (czas polski)</label>
                              <div className="grid grid-cols-2 gap-2">
                                <input type="date" value={editFormData.sales_end_date} onChange={(e) => setEditFormData((p) => ({ ...p, sales_end_date: e.target.value }))} className="input w-full" />
                                <input type="time" value={editFormData.sales_end_time} onChange={(e) => setEditFormData((p) => ({ ...p, sales_end_time: e.target.value }))} className="input w-full" />
                              </div>
                            </div>
                          </div>
                          {deadlineHint}
                          {formMessage?.type === 'error' && <p role="alert" className="text-sm text-red-600">{formMessage.text}</p>}
                          <div className="flex gap-3">
                            <button type="submit" className="btn btn-primary flex items-center gap-2" disabled={updateMutation.isPending}>
                              <Check className="w-4 h-4" />
                              {updateMutation.isPending ? 'Zapisywanie...' : 'Zapisz zmiany'}
                            </button>
                            <button type="button" onClick={() => setEditingId(null)} className="btn btn-outline">
                              Anuluj
                            </button>
                          </div>
                        </form>
                      ) : (
                        <>
                          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                            <div>
                              <div className="text-sm text-gray-500">Typ biletu</div>
                              <div className="font-semibold text-gray-900">{type.name}</div>
                              <TicketDocumentNotice name={type.required_document} />
                            </div>
                            <div className="flex items-center gap-3">
                              <div className="text-sm text-gray-600">{formatCurrency(type.price)}</div>
                              {canEdit && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleEditStart(type)}
                                    className="text-indigo-600 hover:text-indigo-800 text-sm flex items-center gap-1"
                                  >
                                    <Pencil className="w-4 h-4" />
                                    Edytuj
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const confirmed = window.confirm('Na pewno usunąć ten typ biletu?');
                                      if (confirmed) deleteMutation.mutate(type.id);
                                    }}
                                    className="text-red-600 hover:text-red-800 text-sm flex items-center gap-1"
                                    disabled={deleteMutation.isPending}
                                  >
                                    <Trash2 className="w-4 h-4" />
                                    Usuń
                                  </button>
                                </>
                              )}
                            </div>
                          </div>

                          <PoolInventory pool={type} checkout={checkout} />

                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-4 text-sm text-gray-600">
                            <div className="flex items-center gap-2">
                              <Ticket className="w-4 h-4" />
                              Max na zamówienie: {type.max_per_order}
                            </div>
                            <div>
                              Sprzedaż: {warsawTime(type.sales_start) ?? '—'} – {warsawTime(type.sales_end) ?? '—'} (czas polski)
                            </div>
                          </div>
                        </>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
