'use client';

import type { ComponentProps } from 'react';
import { useRouter } from 'next/navigation';
import { Bell, BellRing, Heart, LoaderCircle, RefreshCw } from 'lucide-react';
import { clsx } from 'clsx';
import toast from 'react-hot-toast';
import { TrackedEventLink } from '@/components/events/TrackedEventLink';
import { getErrorMessage } from '@/lib/api/client';
import { useInitiativeState, useWatchToggle } from '@/lib/api/initiative';
import { isEventExpired } from '@/lib/eventUtils';
import { useAuthStore, useHydration } from '@/stores/authStore';
import type { EventListItem } from '@/types';

type Target =
  | { kind: 'event'; id: number; slug: string; compactTitle?: string }
  | { kind: 'organizer'; slug: string; compactTitle?: never };

export function WatchButton(target: Target) {
  const router = useRouter();
  const hydrated = useHydration();
  const userId = useAuthStore(state => state.isAuthenticated ? state.user?.id : undefined);
  const state = useInitiativeState();
  const toggle = useWatchToggle();
  const signedIn = hydrated && !!userId;
  const event = target.kind === 'event';
  const compact = !!target.compactTitle;
  const following = signedIn && (event
    ? state.data?.event_ids.includes(target.id)
    : state.data?.organizers.includes(target.slug)) === true;
  const failed = signedIn && state.isError && !state.data;
  const busy = !hydrated || (signedIn && (toggle.isPending || (state.isFetching && !state.data)));
  const label = failed
    ? 'Sprawdź ponownie stan obserwacji'
    : (following ? 'Przestań obserwować ' : 'Obserwuj ') + (event ? 'wydarzenie' : 'organizatora');
  const Icon = hydrated && busy ? LoaderCircle : failed ? RefreshCw : event ? Heart : following ? BellRing : Bell;

  function handleClick() {
    if (!signedIn) {
      const path = event
        ? '/wydarzenia/' + (target.slug ? encodeURIComponent(target.slug) + '-' : '') + target.id
        : '/organizatorzy/' + encodeURIComponent(target.slug);
      router.push('/logowanie?redirect=' + encodeURIComponent(path));
      return;
    }
    if (!state.data) {
      void state.refetch().then(result => {
        if (result.isError) toast.error('Nie udało się sprawdzić obserwacji. Spróbuj ponownie.');
      });
      return;
    }
    toggle.mutate({
      kind: target.kind, key: event ? target.id : target.slug, follow: !following,
    }, {
      onSuccess: () => toast.success(following
        ? 'Usunięto z obserwowanych.'
        : 'Dodano do obserwowanych w sekcji „Moja Inicjatywa”.'),
      onError: error => toast.error(getErrorMessage(error, 'Nie udało się zmienić obserwacji. Spróbuj ponownie.')),
    });
  }

  return (
    <button
      type="button"
      data-watch-kind={target.kind}
      data-watch-key={event ? target.id : target.slug}
      disabled={busy}
      onClick={handleClick}
      aria-label={compact ? label + ' „' + target.compactTitle + '”' : label}
      aria-pressed={failed ? undefined : following}
      aria-busy={busy}
      title={!signedIn && hydrated ? 'Zaloguj się, aby obserwować' : label}
      className={clsx(
        'inline-flex items-center justify-center gap-2 border font-semibold text-sm transition-colors',
        'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-500 disabled:cursor-wait',
        compact
          ? 'absolute bottom-2.5 right-2.5 h-10 w-10 rounded-full'
          : 'min-h-11 max-w-full rounded-xl px-4 py-2',
        following
          ? 'bg-rose-50 border-rose-200 text-rose-700 hover:bg-rose-100'
          : 'bg-white border-slate-200 text-slate-700 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200',
      )}
    >
      <Icon aria-hidden="true" className={clsx('h-5 w-5 shrink-0', hydrated && busy && 'animate-spin', following && event && !busy && 'fill-current')} />
      {!compact && label}
    </button>
  );
}

// The heart is a sibling of the tracked link. Saving does not navigate or count as a card click.
type WatchableProps = ComponentProps<typeof TrackedEventLink> & {
  event: EventListItem;
  containerClassName?: string;
};

export function WatchableEventLink({ event, containerClassName, ...props }: WatchableProps) {
  return (
    <div className={clsx('relative', containerClassName)}>
      <TrackedEventLink event={event} {...props} />
      {(!event.status || event.status === 'public') && !isEventExpired(event) && (
        <WatchButton kind="event" id={event.id} slug={event.slug} compactTitle={event.title} />
      )}
    </div>
  );
}
