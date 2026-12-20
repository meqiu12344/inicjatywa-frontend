'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { BadgeCheck, ChevronLeft, ChevronRight, ExternalLink, History, Search, Unlink, UserRoundCheck } from 'lucide-react';
import { getErrorMessage } from '@/lib/api/client';
import {
  organizerAssignments,
  type AssignmentEvent, type AssignmentFilter, type AssignmentFilters, type AssignmentProfile,
} from '@/lib/api/organizerAssignments';
import { getStatusLabel } from '@/lib/eventUtils';
import type { EventStatus } from '@/types';

const filters: [AssignmentFilter, string][] = [
  ['unassigned', 'Do przypisania'], ['suggested', 'Z podpowiedzią'],
  ['assigned', 'Przypisane'], ['all', 'Wszystkie'],
];
const day = new Intl.DateTimeFormat('pl-PL', { dateStyle: 'medium', timeZone: 'Europe/Warsaw' });
const timestamp = new Intl.DateTimeFormat('pl-PL', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Warsaw' });
const action = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold disabled:opacity-50';
const primary = action + ' bg-indigo-600 text-white hover:bg-indigo-700';
const secondary = action + ' border border-gray-200 text-gray-700 hover:bg-gray-50 bg-white';
const link = 'inline-flex items-center gap-1 font-medium text-indigo-700 hover:underline';
const box = 'min-w-0 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5';

function eventInfo(event: AssignmentEvent) {
  return ['#' + event.id, event.start_date && day.format(new Date(event.start_date)), event.city,
    getStatusLabel(event.status as EventStatus)].filter(Boolean).join(' · ');
}

function Website({ value }: { value: string }) {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return null;
    return (
      <a href={url.href} target="_blank" rel="noopener noreferrer" className={link}>
        {url.hostname} <ExternalLink size={13} aria-hidden />
      </a>
    );
  } catch { return null; }
}

function Profile({ profile }: { profile: AssignmentProfile | null }) {
  if (!profile) return <span className="text-gray-500">Bez profilu organizatora</span>;
  return (
    <div className="space-y-1">
      <div className="font-semibold text-gray-900">
        {profile.active && profile.slug ? (
          <a className={link} href={'/organizatorzy/' + encodeURIComponent(profile.slug)} target="_blank" rel="noopener noreferrer">
            {profile.name} <ExternalLink size={14} className="shrink-0" aria-hidden />
          </a>
        ) : profile.name}
        {profile.verified && <BadgeCheck aria-label="Zweryfikowany" className="ml-1 inline text-emerald-700" size={16} />}
      </div>
      <div className="flex flex-wrap gap-x-2 text-xs text-gray-500">
        <span>Profil #{profile.id}</span>
        {!profile.active && <span className="text-amber-800">Nieaktywny</span>}
        <Website value={profile.website} />
      </div>
    </div>
  );
}

function SearchForm({ profiles, initial = '', onSearch }: {
  profiles?: boolean; initial?: string; onSearch: (term: string) => void;
}) {
  const [term, setTerm] = useState(initial);
  const label = profiles ? 'Szukaj profili' : 'Szukaj wydarzeń';
  return (
    <form className="flex min-w-0 gap-2" onSubmit={e => { e.preventDefault(); onSearch(term.trim()); }}>
      <input type="text" maxLength={500} aria-label={profiles ? 'Szukaj profilu organizatora' : 'Szukaj wydarzenia'}
        placeholder={profiles ? 'Nazwa organizatora' : 'Tytuł, ID lub organizator'}
        className="min-w-0 flex-1 rounded-lg border border-gray-300 bg-white px-3 py-2 text-base text-gray-900 focus:ring-2 focus:ring-indigo-500"
        value={term} onChange={e => setTerm(e.target.value)} />
      <button type="submit" className={primary} aria-label={label} title={label}>
        <Search size={17} aria-hidden /><span className="hidden sm:inline">Szukaj</span>
      </button>
    </form>
  );
}

function Pagination({ page, pages, change }: { page: number; pages: number; change: (page: number) => void }) {
  if (pages <= 1 && page <= 1) return null;
  return (
    <div className="flex items-center justify-between gap-2 py-2">
      <button type="button" className={secondary} aria-label="Poprzednia strona" disabled={page <= 1}
        onClick={() => change(page - 1)}><ChevronLeft size={17} aria-hidden /></button>
      <span className="text-sm text-gray-600">Strona {page} z {pages}</span>
      <button type="button" className={secondary} aria-label="Następna strona" disabled={page >= pages}
        onClick={() => change(page + 1)}><ChevronRight size={17} aria-hidden /></button>
    </div>
  );
}

function ProfilePicker({ event, viewer, select }: {
  event: AssignmentEvent; viewer: number; select: (profile: AssignmentProfile) => void;
}) {
  const [search, setSearch] = useState<string>();
  const [page, setPage] = useState(1);
  const results = useQuery({
    queryKey: ['assignment-profiles', viewer, search, page],
    queryFn: ({ signal }) => organizerAssignments.profiles(search ?? '', page, signal),
    enabled: search !== undefined, retry: false, gcTime: 0,
  });

  function option(profile: AssignmentProfile, reasons?: string[]) {
    const current = profile.id === (event.assigned ?? event.owner_profile)?.id;
    return (
      <li key={profile.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-200 p-3">
        <div className="min-w-0 flex-1 basis-44">
          <Profile profile={profile} />
          {!!reasons?.length && <p className="mt-1 text-xs text-indigo-800">{reasons.join(' · ')}</p>}
        </div>
        <button type="button" className={secondary} disabled={current || !profile.active}
          aria-label={(reasons ? 'Wybierz propozycję ' : 'Wybierz profil ') + profile.name}
          onClick={() => select(profile)}>{current ? 'Obecny profil' : 'Wybierz'}</button>
      </li>
    );
  }

  return (
    <>
      {event.suggestions.length > 0 && (
        <div>
          <h4 className="mb-2 font-semibold text-gray-900">Podpowiedzi</h4>
          <ul className="space-y-2">{event.suggestions.map(p => option(p, p.reasons))}</ul>
        </div>
      )}
      <div className="space-y-3">
        <h4 className="font-semibold text-gray-900">Znajdź profil organizatora</h4>
        <SearchForm profiles onSearch={term => { setSearch(term); setPage(1); }} />
        {search !== undefined && (results.isPending ? <p role="status">Szukam profili…</p> : results.isError ? (
          <p role="alert" className="text-red-700">{getErrorMessage(results.error)}{' '}
            <button type="button" className={link} onClick={() => void results.refetch()}>Spróbuj ponownie</button>
          </p>
        ) : (
          <div>
            <p className="mb-2 text-gray-600">{search ? 'Wyniki dla „' + search + '”' : 'Dostępne profile'} ({results.data.count})</p>
            <ul className="space-y-2">{results.data.results.map(p => option(p))}</ul>
            <Pagination page={results.data.page} pages={results.data.pages} change={setPage} />
          </div>
        ))}
      </div>
    </>
  );
}

function EventEditor({ event, viewer, save, busy }: {
  event: AssignmentEvent; viewer: number; save: (profile: AssignmentProfile | null) => void; busy: boolean;
}) {
  // Undefined leaves the picker open. Null explicitly removes the manual link.
  const [choice, setChoice] = useState<AssignmentProfile | null>();
  const current = event.assigned ?? event.owner_profile;
  const canAssign = ['public', 'closed', 'pending', 'ai_draft'].includes(event.status);
  return (
    <article id="assignment-review" tabIndex={-1} className={box + ' scroll-mt-28 space-y-5 text-sm text-gray-700'}>
      <div>
        <div className="mb-1 text-xs text-gray-500">{eventInfo(event)}</div>
        <h3 className="text-xl font-bold text-gray-900">{event.title}</h3>
        <a className={link + ' mt-2'} target="_blank" rel="noopener noreferrer"
          href={'/wydarzenia/' + (event.slug ? encodeURIComponent(event.slug) + '-' : '') + event.id}>
          Podgląd wydarzenia <ExternalLink size={14} aria-hidden />
        </a>
      </div>
      <div className="space-y-2 border-y border-gray-100 py-4">
        <p className="text-xs font-medium text-gray-500">Organizator w opisie wydarzenia</p>
        <div className="flex flex-wrap gap-x-3">
          <span>{event.organizer || 'Nie podano nazwy'}</span><Website value={event.organizer_website} />
        </div>
        {choice === undefined && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <div className="min-w-0">
              <p className="mb-1 text-xs font-medium text-gray-500">{event.assigned ? 'Przypisany profil' : 'Profil autora'}</p>
              <Profile profile={current} />
            </div>
            {event.assigned && (
              <button type="button" className={secondary} onClick={() => setChoice(null)}>
                <Unlink size={15} aria-hidden /> Usuń przypisanie
              </button>
            )}
          </div>
        )}
      </div>
      {choice === undefined ? (
        canAssign ? <ProfilePicker viewer={viewer} event={event} select={setChoice} /> : (
          <p>W tym stanie wydarzenia można tylko usunąć dotychczasowe przypisanie.</p>
        )
      ) : (
        <div role="group" aria-label="Potwierdź zmianę" tabIndex={-1}
          ref={node => {
            if (!node || busy || document.activeElement === node) return;
            node.focus({ preventScroll: true });
            node.scrollIntoView({ block: 'center' });
          }}
          className="scroll-mt-24 space-y-4 rounded-xl border border-indigo-200 bg-indigo-50 p-4 outline-none">
          <h4 className="text-base font-bold text-indigo-950">
            {choice ? 'Przypisać wydarzenie do tego organizatora?' : 'Usunąć ręczne przypisanie?'}
          </h4>
          <div className="grid gap-3 sm:grid-cols-2">
            <div><p className="mb-1 text-xs text-gray-600">Obecnie</p><Profile profile={current} /></div>
            <div><p className="mb-1 text-xs text-gray-600">Po zmianie</p><Profile profile={choice ?? event.owner_profile} /></div>
          </div>
          <p>Zmieni się powiązanie z profilem organizatora. Właściciel wydarzenia i uprawnienia do edycji, zapisów oraz płatności pozostaną bez zmian.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={primary} onClick={() => save(choice)}>
              {busy ? 'Zapisuję…' : choice ? 'Potwierdź przypisanie' : 'Potwierdź usunięcie'}
            </button>
            <button type="button" className={secondary} onClick={() => setChoice(undefined)}>Anuluj</button>
          </div>
        </div>
      )}
      {!!event.history?.length && (
        <details className="border-t border-gray-100 pt-4">
          <summary className="cursor-pointer font-medium"><History size={15} className="mr-1 inline" aria-hidden /> Historia zmian</summary>
          <ul className="mt-2 space-y-2">
            {event.history.map((item, i) => (
              <li key={i}><time dateTime={item.at} className="mr-2 text-xs text-gray-500">{timestamp.format(new Date(item.at))}</time>
                {item.from_name || 'Bez przypisania'} → {item.to_name || 'Bez przypisania'}
              </li>
            ))}
          </ul>
        </details>
      )}
    </article>
  );
}

export function OrganizerAssignmentsPanel({ viewer, initialEventId }: { viewer: number; initialEventId?: number }) {
  const client = useQueryClient();
  const [params, setParams] = useState<AssignmentFilters>({
    status: initialEventId ? 'all' : 'unassigned', search: '', page: 1, event_id: initialEventId,
  });
  const [selectedId, setSelectedId] = useState<number>();
  const events = useQuery({
    queryKey: ['organizer-assignments', viewer, params],
    queryFn: ({ signal }) => organizerAssignments.events(params, signal),
    retry: false, gcTime: 0,
  });
  const rows = events.data?.results ?? [];
  const selected = rows.find(row => row.id === selectedId) ?? rows[0];
  const mutation = useMutation({
    mutationFn: organizerAssignments.save,
    onSuccess: async () => {
      await Promise.all(['organizer-assignments', 'events', 'pending-events', 'organizers', 'organizer',
        'organizer-events', 'initiative', 'home-local'].map(key => client.invalidateQueries({ queryKey: [key] })));
    },
    onError: async error => {
      if (isAxiosError(error) && error.response?.status === 409) {
        await client.invalidateQueries({ queryKey: ['organizer-assignments'] });
      }
    },
  });

  function change(next: AssignmentFilters) {
    if (params.event_id !== next.event_id) {
      window.history.replaceState(null, '', '/admin/wydarzenia?tab=przypisania' + (next.event_id ? '&event=' + next.event_id : ''));
    }
    mutation.reset();
    setSelectedId(undefined);
    setParams(next);
  }

  return (
    <section aria-label="Przypisania organizatorów" className="text-gray-800 [overflow-wrap:anywhere]">
      <fieldset disabled={mutation.isPending} className="min-w-0 space-y-4">
        <div className={box + ' space-y-4'}>
          <div>
            <h2 className="flex items-center gap-2 text-xl font-bold">
              <UserRoundCheck className="shrink-0 text-indigo-600" aria-hidden /> Przypisywanie organizatorów
            </h2>
            <p className="mt-1 text-sm text-gray-600">Sprawdź dane wydarzenia i wybierz właściwy profil. Każde przypisanie wymaga potwierdzenia.</p>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1">
              {filters.map(([value, name]) => (
                <button key={value} type="button" aria-pressed={params.status === value}
                  className={action + (params.status === value ? ' bg-indigo-100 text-indigo-800' : ' text-gray-600 hover:bg-gray-100')}
                  onClick={() => change({ status: value, search: params.search, page: 1 })}>
                  {name}
                </button>
              ))}
            </div>
            <div className="min-w-0 flex-1 basis-72">
              <SearchForm key={params.event_id ?? params.search} initial={params.event_id?.toString() ?? params.search}
                onSearch={search => change({ status: params.status, search, page: 1 })} />
            </div>
          </div>
          {(params.search || params.event_id) && (
            <p className="text-sm text-gray-600">Wyszukiwanie „{params.event_id ?? params.search}” ·{' '}
              <button type="button" className={link} onClick={() => change({ status: params.status, search: '', page: 1 })}>
                Wyczyść
              </button>
            </p>
          )}
        </div>

        {mutation.isSuccess && (
          <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
            <strong>{mutation.data.assigned ? 'Przypisanie zapisane.' : 'Przypisanie usunięte.'}</strong>{' '}
            {mutation.data.title} {mutation.data.assigned && ' · ' + mutation.data.assigned.name}{' '}
            <button type="button" className="font-semibold underline" onClick={() => change({
              status: 'all', search: '', page: 1, event_id: mutation.data.id,
            })}>Pokaż wydarzenie</button>
          </div>
        )}
        {mutation.isError && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">
          {getErrorMessage(mutation.error, 'Nie udało się zmienić przypisania.')}
        </p>}

        {events.isPending ? <p role="status" className={box}>Wczytuję wydarzenia…</p> : events.isError ? (
          <div role="alert" className={box}>
            {getErrorMessage(events.error, 'Nie udało się pobrać wydarzeń.')}{' '}
            <button type="button" className={link} onClick={() => void events.refetch()}>Spróbuj ponownie</button>
          </div>
        ) : (
          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
            <div className={box}>
              <h3 className="mb-3 font-semibold">Wydarzenia ({events.data.count})</h3>
              {!rows.length && <p className="text-sm text-gray-600">Brak wydarzeń dla wybranych kryteriów.</p>}
              <ul className="max-h-64 space-y-2 overflow-y-auto lg:max-h-[65vh]">
                {rows.map(event => (
                  <li key={event.id}>
                    <button type="button" aria-label={'Wybierz wydarzenie ' + event.title} aria-pressed={event.id === selected?.id}
                      onClick={() => {
                        mutation.reset();
                        setSelectedId(event.id);
                        // On small screens the editor follows the entire results list.
                        if (window.matchMedia('(max-width: 1023px)').matches) {
                          requestAnimationFrame(() => {
                            const panel = document.getElementById('assignment-review');
                            panel?.focus({ preventScroll: true });
                            panel?.scrollIntoView({ block: 'start' });
                          });
                        }
                      }}
                      className={'w-full rounded-xl border p-3 text-left text-sm ' + (event.id === selected?.id
                        ? 'border-indigo-300 bg-indigo-50 text-indigo-950' : 'border-gray-100 hover:border-gray-300')}>
                      <span className="block font-semibold">{event.title}</span>
                      <span className="mt-1 block text-xs text-gray-500">{eventInfo(event)}</span>
                      {event.assigned ? (
                        <span className="mt-1 block text-xs font-medium text-indigo-800">{event.assigned.name}</span>
                      ) : event.suggestions.length > 0 && (
                        <span className="mt-1 block text-xs font-medium text-emerald-700">Podpowiedzi ({event.suggestions.length})</span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
              <Pagination page={events.data.page} pages={events.data.pages} change={page => change({ ...params, page })} />
            </div>
            {selected && (
              <EventEditor key={selected.id + '-' + selected.revision} viewer={viewer} event={selected} busy={mutation.isPending}
                save={profile => mutation.mutate({ id: selected.id, revision: selected.revision, organizerId: profile?.id ?? null })} />
            )}
          </div>
        )}
      </fieldset>
    </section>
  );
}
