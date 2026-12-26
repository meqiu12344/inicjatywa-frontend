'use client';

import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { ArrowRight, MapPin, Search } from 'lucide-react';
import { eventsApi } from '@/lib/api/events';

export function HomeSearch() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState('');
  const [open, setOpen] = useState(false);
  const [lookup, setLookup] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const term = value.trim();

  useEffect(() => {
    const timer = setTimeout(() => setLookup(term), 250);
    return () => clearTimeout(timer);
  }, [term]);

  const { data, isFetching, isError } = useQuery({
    queryKey: ['event-cities', lookup],
    queryFn: () => eventsApi.getCities(lookup),
    enabled: open && lookup === term && lookup.length >= 2,
    staleTime: 120_000,
    retry: false,
  });
  const cities = term.length >= 2 && lookup === term && Array.isArray(data)
    ? [...new Set(data.filter(city => typeof city === 'string' && city.trim()).map(city => city.trim()))] : [];
  const exact = cities.find(city => city.toLocaleLowerCase('pl') === term.toLocaleLowerCase('pl'));
  const word = term ? '/szukaj?q=' + encodeURIComponent(term) : '/szukaj';
  const cityPath = (city: string) => '/szukaj?city=' + encodeURIComponent(city);

  // Po szybkim naciśnięciu Enter zaczekaj na dopasowanie właśnie wpisanej nazwy.
  useEffect(() => {
    if (!submitted || (term.length >= 2 && (lookup !== term || isFetching))) return;
    setSubmitted(false);
    setOpen(false);
    router.push(exact ? cityPath(exact) : word);
  }, [submitted, term, lookup, isFetching, exact, word, router]);

  function close() {
    setOpen(false);
    setSubmitted(false);
  }

  return (
    <div className="pointer-events-auto max-w-xl">
      <form className="space-y-2" role="search"
        onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) close(); }}
        onKeyDown={e => { if (e.key === 'Escape') { input.current?.focus(); close(); } }}
        onSubmit={e => { e.preventDefault(); setLookup(term); setOpen(true); setSubmitted(true); }}>
        <div className="flex items-stretch gap-2">
          <div className="relative min-w-0 flex-1">
            <Search className="absolute left-3 top-1/2 size-5 -translate-y-1/2 text-slate-300 pointer-events-none" aria-hidden />
            <input ref={input} value={value} aria-label="Szukaj wydarzeń..." placeholder="Miasto lub słowo"
              type="search" autoComplete="off" maxLength={150}
              onChange={event => { setSubmitted(false); setValue(event.target.value); setOpen(true); }}
              onFocus={() => setOpen(true)} onClick={() => setOpen(true)}
              className="h-full min-h-12 w-full rounded-xl border border-white/30 bg-white/10 py-3 pl-10 pr-2 text-base text-white placeholder-slate-300 backdrop-blur-md focus:ring-2 focus:ring-primary-300" />
          </div>
          <button type="submit" aria-label="Szukaj" onMouseDown={e => e.preventDefault()}
            className="inline-flex min-w-12 items-center justify-center gap-2 rounded-xl bg-primary-700 px-3 py-3 font-semibold text-white hover:bg-primary-800 sm:px-6">
            <span className="hidden min-[380px]:inline">Szukaj</span>
            <Search className="size-5 min-[380px]:hidden" aria-hidden />
            <ArrowRight className="hidden size-5 sm:block" aria-hidden />
          </button>
        </div>
        {open && term && (
          <div role="group" aria-label="Sposób wyszukiwania" onMouseDown={e => e.preventDefault()}
            className="divide-y divide-slate-100 rounded-xl bg-white px-2 text-left text-sm text-slate-800 shadow-xl">
            {(exact ? [exact] : cities.slice(0, 3)).map(city => (
              <button key={city} type="button" onClick={() => { close(); router.push(cityPath(city)); }}
                className="flex min-h-11 w-full items-center gap-2 rounded-lg px-2 text-left hover:bg-primary-50 focus:bg-primary-50">
                <MapPin size={16} aria-hidden /> Miasto · {city}
              </button>
            ))}
            {isFetching && <span role="status" className="block p-2 text-slate-600">Sprawdzam miejscowości…</span>}
            {lookup === term && isError && <p role="status" className="p-2">Podpowiedzi miast są niedostępne. Możesz szukać po słowie.</p>}
            <button type="button" onClick={() => { close(); router.push(word); }}
              className="flex min-h-11 w-full items-center gap-2 rounded-lg px-2 text-left hover:bg-primary-50 focus:bg-primary-50">
              <Search size={16} className="shrink-0" aria-hidden /> <span className="truncate">Szukaj słowa „{term}”</span>
            </button>
          </div>
        )}
      </form>
      <a href="#okolica" className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-lg text-sm font-semibold text-primary-100 underline-offset-4 hover:text-white hover:underline">
        <MapPin className="size-4" aria-hidden /> W pobliżu <span className="font-normal">· miasto i promień</span>
      </a>
    </div>
  );
}
