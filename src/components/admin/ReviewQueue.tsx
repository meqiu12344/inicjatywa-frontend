'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { ArrowLeft, CheckCircle, XCircle } from 'lucide-react';
import { getErrorMessage } from '@/lib/api/client';

// Keep only the identity of the selection. All displayed fields and actions
// must come from the current queue, including after a background refresh.
export function useReviewQueue<T extends { id: number; status: string }>(
  rows: T[] | undefined,
  filter: string,
  active: boolean,
) {
  const [choice, setChoice] = useState<{ id: number; filter: string } | null>(null);
  const source = useRef<HTMLButtonElement | null>(null);
  const back = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const selected = active && choice?.filter === filter
    ? rows?.find(row => row.id === choice.id && (filter === 'all' || row.status === filter))
    : undefined;

  useEffect(() => {
    if (!selected && choice) setChoice(null);
  }, [choice, selected]);

  useEffect(() => {
    if (!choice) return;
    back.current?.focus({ preventScroll: true });
    back.current?.scrollIntoView({ block: window.innerWidth < 1024 ? 'start' : 'nearest' });
  }, [choice]);

  function returnToRow() {
    setChoice(null);
    source.current?.focus({ preventScroll: true });
    source.current?.scrollIntoView({ block: 'center' });
  }

  return {
    selected,
    panelId,
    clear: () => setChoice(null),
    rowProps: (id: number) => ({
      type: 'button' as const,
      'aria-expanded': selected?.id === id,
      'aria-controls': panelId,
      className: 'block max-w-full truncate text-left after:absolute after:inset-0 focus-visible:outline-none',
      onClick: (event: React.MouseEvent<HTMLButtonElement>) => {
        source.current = event.currentTarget;
        setChoice({ id, filter });
      },
    }),
    backButton: (
      <button ref={back} type="button" onClick={returnToRow}
        className="mb-3 inline-flex min-h-11 scroll-mt-32 items-center gap-2 rounded-lg px-2 text-sm font-medium text-indigo-700 hover:bg-indigo-50 focus-visible:outline focus-visible:outline-2">
        <ArrowLeft size={17} aria-hidden /> Wróć do listy
      </button>
    ),
  };
}

type DecisionProps = {
  kind: 'event' | 'organizer';
  name: string;
  busy: boolean;
  approve: () => void;
  reject: (reason: string) => Promise<unknown>;
};

export function ReviewDecision({ kind, name, busy, approve, reject }: DecisionProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const nameId = useId();
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const organizer = kind === 'organizer';
  const rejectLabel = organizer ? 'Odrzuć wniosek' : 'Odrzuć wydarzenie';

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy || (organizer && !reason.trim())) return;
    setError('');
    try {
      await reject(reason);
    } catch (failure) {
      setError(getErrorMessage(failure, organizer ? 'Nie udało się odrzucić wniosku' : 'Nie udało się odrzucić wydarzenia'));
    }
  }

  return (
    <div className="border-t border-gray-200 pt-4">
      <p className="mb-1 text-sm text-gray-600">{organizer ? 'Wniosek organizacji' : 'Wydarzenie'}</p>
      <p id={nameId} className="mb-3 font-semibold text-gray-900 [overflow-wrap:anywhere]">{name}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={approve} aria-describedby={nameId}
          className="flex min-h-11 flex-auto items-center justify-center gap-2 rounded-lg bg-green-700 px-3 py-2 text-white hover:bg-green-800 disabled:opacity-50">
          <CheckCircle size={18} aria-hidden /> Zatwierdź
        </button>
        <button type="button" disabled={busy} onClick={() => dialog.current?.showModal()} aria-describedby={nameId}
          className="flex min-h-11 flex-auto items-center justify-center gap-2 rounded-lg border border-red-200 px-3 py-2 text-red-700 hover:bg-red-50 disabled:opacity-50">
          <XCircle size={18} aria-hidden /> Odrzuć
        </button>
      </div>
      <dialog ref={dialog} aria-labelledby={titleId} aria-describedby={nameId}
        className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-md overflow-auto rounded-xl bg-white p-5 text-gray-900 backdrop:bg-black/50"
        onCancel={event => { if (busy) event.preventDefault(); }}
        onClose={() => { setError(''); setReason(''); }}>
        <form onSubmit={submit}>
          <h3 id={titleId} className="text-lg font-semibold">{rejectLabel}</h3>
          <p className="my-3 font-medium [overflow-wrap:anywhere]">{name}</p>
          <label className="block text-sm">
            Powód odrzucenia{!organizer && ' (opcjonalnie)'}
            <textarea required={organizer} value={reason} disabled={busy} onChange={event => setReason(event.target.value)}
              className="mt-2 w-full rounded-lg border border-gray-300 p-3 text-base focus:ring-2 focus:ring-indigo-500"
              rows={4} placeholder="Wpisz powód odrzucenia..." />
          </label>
          {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
          <div className="mt-4 flex flex-wrap gap-3">
            <button type="button" disabled={busy} onClick={() => dialog.current?.close()}
              className="min-h-11 flex-auto rounded-lg bg-gray-100 px-4 py-2 text-gray-700 hover:bg-gray-200">
              Anuluj
            </button>
            <button type="submit" disabled={busy || (organizer && !reason.trim())}
              className="min-h-11 flex-auto rounded-lg bg-red-700 px-4 py-2 text-white hover:bg-red-800 disabled:opacity-50">
              {rejectLabel}
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
