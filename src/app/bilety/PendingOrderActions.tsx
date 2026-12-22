'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { apiClient, getErrorMessage } from '@/lib/api/client';
import {
  canResumePayment, isAwaitingPayment, latePaymentState, resumeDestination, TICKET_SALES_ENABLED, warsawTime, type ExistingPayment,
} from '@/lib/ticketSales';
import { useTicketDeadlines } from './useTicketDeadlines';

export function PendingOrderActions({ order, dark = false }: {
  order: ExistingPayment & { event: { id: number } }; dark?: boolean;
}) {
  const client = useQueryClient();
  const router = useRouter();
  const [confirm, setConfirm] = useState(false);
  useTicketDeadlines(order.expires_at);
  const waiting = order.payment_review || order.payment_pending || order.status === 'processing';
  const canCancel = !order.payment_pending && order.status === 'pending' && order.can_cancel === true;
  const canResume = canResumePayment(order);
  const deadline = warsawTime(order.expires_at);
  const action = useMutation({
    retry: false,
    mutationFn: async (operation: 'cancel' | 'resume') => {
      const url = '/tickets/order/' + encodeURIComponent(order.order_number) + '/' + operation + '/';
      const { data } = await apiClient.post(url);
      if (operation === 'cancel') {
        if (data?.status !== 'cancelled') throw new Error('Zamówienie zmieniło status.');
        toast.success('Zamówienie anulowane.');
        if (order.email_changed && TICKET_SALES_ENABLED && Number.isSafeInteger(data.rebook_event_id)
            && data.rebook_event_id > 0 && data.rebook_event_id === order.event.id) {
          // Powrót do wyboru, bez automatycznego zakupu i kopiowania danych poprzedniej rezerwacji.
          router.replace(`/bilety/zakup/${order.event.id}`);
        }
      } else {
        const destination = resumeDestination(order, data);
        if (!destination) throw new Error('Nie można potwierdzić sesji płatności.');
        window.location.assign(destination);
      }
    },
    onSettled: async () => {
      setConfirm(false);
      await Promise.all(['my-pending-orders', 'my-tickets', 'order-detail', 'payment-result', 'ticket-catalog']
        .map(key => client.invalidateQueries({ queryKey: [key] })));
    },
  });
  if (latePaymentState(order) || !isAwaitingPayment(order.status)) return null;

  return (
    <div className={dark ? 'mt-4 space-y-3 text-sm text-gray-200' : 'space-y-3 rounded-lg bg-amber-50 p-4 text-sm text-amber-950'}>
      {order.delivery_email && (
        <p>Adres do wysyłki potwierdzenia <strong className="break-all">{order.delivery_email}</strong></p>
      )}
      {order.email_changed && (
        <div role="status" className="space-y-1">
          <p>Adres konta zmienił się po rezerwacji. Nie można wznowić płatności.</p>
          {order.reservation_email && order.reservation_email !== order.delivery_email && (
            <p>Adres z rezerwacji <strong className="break-all">{order.reservation_email}</strong></p>
          )}
          {canCancel && (
            <p>Jeśli pieniądze nie zostały pobrane, anuluj tę rezerwację. Po potwierdzeniu anulowania możesz ponownie wybrać bilety z nowym, potwierdzonym adresem, o ile będą dostępne.</p>
          )}
        </div>
      )}
      {order.payment_review && !canCancel ? (
        <p role="status">Płatność wymaga wyjaśnienia. Nie opłacaj jej ponownie. W razie pytań podaj obsłudze numer zamówienia.</p>
      ) : waiting && !canCancel ? (
        <p role="status">Czekamy na potwierdzenie płatności. Nie opłacaj jej ponownie.</p>
      ) : (
        <>
          {deadline && <p>Termin rezerwacji <strong>{deadline}</strong> (czas polski)</p>}
          {!canCancel && !canResume && <p>Sprawdzamy status zamówienia. Nie ponawiaj zakupu.</p>}
        </>
      )}
      {action.isError && <p role="alert" className={dark ? 'text-red-200' : 'text-red-800'}>
        {getErrorMessage(action.error, 'Nie udało się potwierdzić operacji. Sprawdź status zamówienia.')}
      </p>}
      {(canCancel || canResume) && (
        <div className="flex flex-wrap items-center gap-3">
          {confirm && canCancel ? (
            <>
              <p className="w-full">Anulowanie zwolni wszystkie miejsca z tego zamówienia.</p>
              <button type="button" className="rounded-lg bg-red-700 px-3 py-2 font-semibold text-white" disabled={action.isPending}
                onClick={() => action.mutate('cancel')}>{action.isPending ? 'Anulowanie…' : 'Potwierdź anulowanie'}</button>
              <button type="button" className="underline" disabled={action.isPending} onClick={() => setConfirm(false)}>Wróć</button>
            </>
          ) : (
            <>
              {canResume && (
                <button type="button" className="rounded-lg bg-amber-400 px-3 py-2 font-semibold text-gray-900" disabled={action.isPending}
                  onClick={() => action.mutate('resume')}>{action.isPending ? 'Sprawdzanie…' : 'Wznów płatność'}</button>
              )}
              {canCancel && (
                <button type="button" className="py-2 underline" disabled={action.isPending}
                  onClick={() => setConfirm(true)}>Anuluj zamówienie</button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
