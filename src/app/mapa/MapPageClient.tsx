'use client';

import { defaultArea } from '@/lib/areaFilters';

import { useRef, useState, type FormEvent } from 'react';
import { LocateFixed, MapPin, Search, X } from 'lucide-react';
import { useAuthStore, useHydration } from '@/stores/authStore';
import type { Point } from '@/lib/api/eventMap';
import type { Radius } from '@/lib/api/homeDiscovery';
import { EventScopes, RadiusPicker, ViewSwitch } from '@/components/initiative/AreaControls';
import EventExplorer, { MapPending } from '@/components/maps/events/EventExplorer';

function SearchMap({ owner, ready }: { owner?: number; ready: boolean }) {
  const [map, setMap] = useState(true);
  const [scope, setScope] = useState(defaultArea);
  const [draft, setDraft] = useState('');
  const [city, setCity] = useState('');
  const [device, setDevice] = useState<Point | null>(null);
  const [radius, setRadius] = useState<Radius>(25);
  const [locating, setLocating] = useState(false);
  const [problem, setProblem] = useState('');
  const request = useRef(0);

  function choose(name: string) {
    request.current += 1;
    setLocating(false);
    setProblem('');
    setCity(name);
    setDraft(name);
    setDevice(null);
  }

  function search(e: FormEvent) {
    e.preventDefault();
    choose(draft.trim().replace(/\s+/g, ' '));
  }

  function locate() {
    const id = ++request.current;
    setProblem('');
    function fail() {
      if (request.current !== id) return;
      setLocating(false);
      setProblem('Nie udało się odczytać lokalizacji. Wpisz miejscowość lub sprawdź zgodę w przeglądarce.');
    }
    if (!navigator.geolocation) return fail();
    setLocating(true);
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      if (request.current !== id) return;
      setLocating(false);
      setCity('');
      setDraft('');
      setDevice({ lat: coords.latitude, lng: coords.longitude });
    }, fail, { timeout: 10000, maximumAge: 60000 });
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3">
        <form className="flex min-w-0 grow basis-full gap-2 md:basis-96" onSubmit={search}>
          <label className="relative min-w-0 flex-1">
            <MapPin className="pointer-events-none absolute top-3.5 left-3 text-primary-600" size={18} aria-hidden />
            <input type="text" aria-label="Miejscowość" placeholder="Wpisz miejscowość" maxLength={100}
              autoComplete="off" className="h-12 w-full rounded-xl border border-slate-200 bg-white pr-2 pl-9 text-base focus:ring-2 focus:ring-primary-500"
              value={draft} onChange={e => setDraft(e.target.value)} />
          </label>
          <RadiusPicker value={radius} change={setRadius} />
          <button type="submit" disabled={!draft.trim()} aria-label="Szukaj w okolicy" title="Szukaj w okolicy"
            className="inline-flex h-12 min-w-12 items-center justify-center gap-2 rounded-xl bg-primary-700 px-3 font-semibold text-white hover:bg-primary-800 disabled:opacity-60">
            <Search size={18} aria-hidden /><span className="hidden sm:inline">Szukaj</span>
          </button>
        </form>
        <button type="button" disabled={locating} onClick={locate} aria-pressed={!!device}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-primary-200 bg-white px-3 text-sm font-semibold text-primary-700 hover:bg-primary-50 disabled:opacity-60">
          <LocateFixed size={18} aria-hidden /> {locating ? 'Szukam…' : 'Moja lokalizacja'}
        </button>
        <ViewSwitch map={map} change={setMap} />
      </div>
      {(city || device || locating) && (
        <div className="mt-2 flex flex-wrap items-center gap-x-3 text-sm">
          <strong className="min-w-0 break-words text-primary-800">{device ? 'Moja lokalizacja' : city} {(city || device) && '· ' + radius + ' km'}</strong>
          <button type="button" className="inline-flex min-h-10 items-center gap-1 font-semibold text-slate-600 hover:underline" onClick={() => choose('')}>
            <X size={15} aria-hidden /> {locating ? 'Anuluj' : 'Pokaż cały kraj'}
          </button>
        </div>
      )}
      {problem && <p role="alert" className="mt-2 text-sm text-rose-800">{problem}</p>}
      <EventScopes scope={scope} change={setScope} />
      <h2 className="sr-only">Wyniki wyszukiwania wydarzeń</h2>
      {ready ? (
        <EventExplorer owner={owner} map={map} scope={scope} city={city} device={device} radius={radius}
          changeRadius={setRadius} resetScope={() => setScope(defaultArea)} />
      ) : <MapPending map={map} />}
      <p className="mt-4 text-xs leading-relaxed text-slate-500">
        Pokazujemy wydarzenia z podaną lokalizacją. Odległość mierzymy w linii prostej od centrum miejscowości lub wybranego położenia.
        {' '}Po kliknięciu „Moja lokalizacja” odległość obliczy Twoja przeglądarka. Położenia urządzenia nie zapisujemy na koncie.
      </p>
    </>
  );
}

export default function MapPageClient() {
  const hydrated = useHydration();
  const owner = useAuthStore(state => state.isAuthenticated ? state.user?.id : undefined);
  // The controls are public. Mount the personal query only after the account is known.
  const currentOwner = hydrated ? owner : undefined;
  return <SearchMap key={currentOwner ?? 'guest'} owner={currentOwner} ready={hydrated} />;
}
