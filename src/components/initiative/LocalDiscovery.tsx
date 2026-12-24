'use client';

import { defaultArea } from '@/lib/areaFilters';

import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { EventScopes, RadiusPicker, ViewSwitch } from './AreaControls';
import { ArrowRight, MapPin, Pencil, Trash2 } from 'lucide-react';
import { useNearby } from '@/lib/api/initiative';
import { localEvents, radii, type Radius } from '@/lib/api/homeDiscovery';
import { getErrorMessage } from '@/lib/api/client';
import { DiscoveryCards } from './DiscoveryCards';

const EventExplorer = dynamic(() => import('@/components/maps/events/EventExplorer'), {
  loading: () => <p role="status" className="py-5 text-slate-600">Wczytuję mapę…</p>,
});
const guestKey = 'ik.home.guest.city';
const radiusKey = (owner?: number) => 'ik.home.radius.' + (owner ?? 'guest');

function readSetting(key: string) {
  try { return localStorage.getItem(key) || ''; } catch { return ''; }
}

function storeSetting(key: string, value: string) {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch { /* The visitor can still use the current page with storage disabled. */ }
}

type Props = { owner?: number; savedCity: string };

// Mounted only after hydration. Account names are never copied into guest storage.
export function LocalDiscovery({ owner, savedCity }: Props) {
  const client = useQueryClient();
  const [guestCity, setGuestCity] = useState(() => owner ? '' : readSetting(guestKey).slice(0, 100));
  const city = owner ? savedCity : guestCity;
  const [radius, setRadius] = useState<Radius>(() => radii.find(km => km === Number(readSetting(radiusKey(owner)))) ?? 25);
  const [scope, setScope] = useState(defaultArea);
  const [draft, setDraft] = useState(city);
  const [draftRadius, setDraftRadius] = useState(radius);
  const [editing, setEditing] = useState(false);
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState('');
  const { save } = useNearby('');
  const [map, setMap] = useState(false);
  const showForm = (!city && !map) || editing;
  const area = useQuery({ ...localEvents(owner, city, radius, scope), enabled: !showForm && !map });

  function selectRadius(km: Radius) {
    setRadius(km);
    storeSetting(radiusKey(owner), String(km));
  }

  async function apply(name: string) {
    if (pending) return;
    setPending(true);
    setProblem('');
    try {
      if (owner) {
        // Use the same validated city as Moja Inicjatywa, never the guest preference.
        if (name !== city) await save.mutateAsync(name);
      } else {
        const confirmed = name
          ? (await client.fetchQuery(localEvents(undefined, name, draftRadius, defaultArea))).city
          : '';
        storeSetting(guestKey, confirmed);
        setGuestCity(confirmed);
      }
      if (name) selectRadius(draftRadius);
      else {
        storeSetting(radiusKey(owner), '');
        setRadius(25);
        setDraftRadius(25);
        client.removeQueries({ queryKey: ['home-local', owner ?? 'guest'] });
      }
      setDraft(name);
      setScope(defaultArea);
      setEditing(false);
    } catch (error) {
      setProblem(getErrorMessage(error, 'Nie udało się zmienić miejscowości. Spróbuj ponownie.'));
    } finally {
      setPending(false);
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    const name = draft.trim().replace(/\s+/g, ' ');
    if (name) void apply(name);
  }

  return (
    <div className="rounded-3xl border border-primary-100 bg-gradient-to-br from-primary-50 via-white to-sky-50 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
          <MapPin className="shrink-0 text-primary-600" aria-hidden /> W Twojej okolicy
        </h2>
        {!editing && <ViewSwitch map={map} change={setMap} />}
      </div>
      <div className="mt-2">
        {!showForm && (
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
            <strong className="break-words max-w-full text-primary-800">{city || 'Cała Polska'}</strong>
            {city && <RadiusPicker value={radius} change={selectRadius} />}
            <button type="button" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-primary-700 hover:underline"
              aria-label="Zmień miejscowość" disabled={pending}
              onClick={() => { setDraft(city); setDraftRadius(radius); setProblem(''); setEditing(true); }}>
              <Pencil size={14} aria-hidden /> {city ? 'Zmień miejscowość' : 'Wybierz miejscowość'}
            </button>
            {city && <button type="button" aria-label="Usuń miejscowość" title={owner ? 'Usuń miejscowość również z Mojej Inicjatywy' : 'Usuń miejscowość z przeglądarki'}
              disabled={pending} onClick={() => void apply('')}
              className="inline-flex size-11 items-center justify-center rounded-full text-slate-500 hover:bg-rose-50 hover:text-rose-700">
              <Trash2 size={17} aria-hidden />
            </button>}
          </div>
        )}
      </div>
      {showForm ? (
        <form onSubmit={submit} className="mt-2">
          <p className="text-sm text-slate-600">Wybierz miejscowość i sprawdź, co dzieje się dziś, w weekend lub z bezpłatnym wstępem.</p>
          <fieldset disabled={pending} className="mt-4 flex min-w-0 flex-col gap-2 sm:flex-row">
            <div className="flex min-w-0 flex-1 gap-2">
              <input aria-label="Miejscowość" placeholder="Miejscowość" type="text" maxLength={100} required autoComplete="off"
                className="w-full min-w-0 flex-1 rounded-xl border border-primary-200 bg-white px-3 py-2.5 text-base focus:ring-2 focus:ring-primary-500"
                value={draft} onChange={e => { setDraft(e.target.value); setProblem(''); }} />
              <RadiusPicker value={draftRadius} change={setDraftRadius} />
            </div>
            <button type="submit" disabled={!draft.trim() || pending}
              className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary-600 px-5 py-2.5 font-semibold text-white hover:bg-primary-700 disabled:opacity-60">
              {pending ? 'Szukam…' : 'Pokaż wydarzenia'} <ArrowRight size={17} aria-hidden />
            </button>
            {(city || map) && <button type="button" onClick={() => { setEditing(false); setProblem(''); }}
              className="min-h-11 px-2 text-sm font-semibold text-slate-600">Anuluj</button>}
          </fieldset>
          <p className="mt-2 text-xs leading-relaxed text-slate-500">
            {owner ? 'Miejscowość zapiszemy też w Mojej Inicjatywie. Promień dotyczy strony głównej na tym urządzeniu.'
              : 'Wybór zapamiętamy w tej przeglądarce. Nie korzystamy z GPS.'}
          </p>
        </form>
      ) : (
        <>
          <EventScopes scope={scope} change={setScope} />
          {map ? (
            <>
              <EventExplorer owner={owner} city={city} radius={radius} scope={scope} map
                changeRadius={selectRadius} resetScope={() => setScope(defaultArea)} />
              <Link href="/mapa" className="mt-2 inline-flex items-center gap-1.5 min-h-10 text-sm font-semibold text-primary-700 hover:underline">
                Otwórz pełną mapę i użyj mojej lokalizacji <ArrowRight size={16} aria-hidden />
              </Link>
            </>
          ) : area.isPending ? (
            <p role="status" className="py-4 text-sm text-slate-600">Szukam wydarzeń w pobliżu…</p>
          ) : area.isError ? (
            <p role="alert" className="text-sm text-rose-800">
              {getErrorMessage(area.error)} <button type="button" className="font-semibold underline" onClick={() => void area.refetch()}>Spróbuj ponownie</button>
            </p>
          ) : area.data.events.length ? (
            <>
              <DiscoveryCards key={[city, radius, scope.period, scope.free, scope.newest].join('/')} events={area.data.events} />
              <p className="mt-2 text-xs text-slate-500">Odległość w linii prostej od centrum miejscowości.</p>
            </>
          ) : (
            <div className="rounded-xl bg-white py-4 px-3 text-sm text-slate-600" role="status">
              <p>Nie znaleźliśmy wydarzeń spełniających te warunki w promieniu {radius} km.</p>
              {radius < 100 && <button type="button" onClick={() => selectRadius(radii[radii.indexOf(radius) + 1])}
                className="min-h-10 font-semibold text-primary-700 hover:underline">Zwiększ promień do {radii[radii.indexOf(radius) + 1]} km</button>}
              {radius === 100 && (scope.period !== 'all' || scope.free || scope.newest
                ? <button type="button" onClick={() => setScope(defaultArea)} className="min-h-10 font-semibold text-primary-700">Wyczyść filtry</button>
                : <a className="inline-flex min-h-10 items-center font-semibold text-primary-700" href="/szukaj">Zobacz wydarzenia w całej Polsce</a>)}
            </div>
          )}
        </>
      )}
      {problem && <p role="alert" className="mt-3 text-sm font-medium text-rose-800">{problem}</p>}
    </div>
  );
}
