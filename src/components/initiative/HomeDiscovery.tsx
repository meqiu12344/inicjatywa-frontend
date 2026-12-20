'use client';

import Link from 'next/link';
import { ArrowRight, Heart, UsersRound } from 'lucide-react';
import { useAuthStore, useHydration } from '@/stores/authStore';
import { useHomeFeed } from '@/lib/api/homeDiscovery';
import { DiscoveryCards } from './DiscoveryCards';
import { LocalDiscovery } from './LocalDiscovery';

const link = 'inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-primary-700 hover:underline';
const title = 'flex items-center gap-2 text-xl font-bold tracking-tight text-slate-900 sm:text-2xl';

function PersonalSections({ owner }: { owner?: number }) {
  const home = useHomeFeed(owner);
  if (!owner) {
    return (
      <>
        <LocalDiscovery savedCity="" />
        <p className="mt-2 text-sm text-slate-600">
          <Link className={link} href="/logowanie?redirect=%2F%23okolica">Zaloguj się</Link>
          {' '}i dobierz wydarzenia według zainteresowań oraz obserwowanych organizatorów.
        </p>
      </>
    );
  }
  if (home.isPending) return <Loading />;
  if (home.isError) {
    return (
      <div role="alert" className="rounded-2xl border border-slate-200 bg-white p-5 text-slate-700">
        Nie udało się wczytać Twoich propozycji.{' '}
        <button type="button" className={link} onClick={() => void home.refetch()}>Spróbuj ponownie</button>
      </div>
    );
  }
  const { city, recommended, following, organizer_count: count, has_preferences: interests } = home.data;
  return (
    <>
      <LocalDiscovery savedCity={city} owner={owner} />
      <section className="mt-6">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-x-4">
          <h2 className={title}><Heart aria-hidden className="shrink-0 text-rose-500" /> Polecane dla Ciebie</h2>
          <Link className={link} href="/profil/zainteresowania">
            {interests ? 'Zmień zainteresowania' : 'Wybierz zainteresowania'} <ArrowRight size={15} aria-hidden />
          </Link>
        </div>
        {recommended.length ? <DiscoveryCards events={recommended} /> : (
          <p className="text-sm text-slate-600">{interests
            ? 'Na razie nie ma nowych wydarzeń dopasowanych do Twoich zainteresowań.'
            : 'Zaznacz, co Cię interesuje, a tutaj zobaczysz pasujące wydarzenia.'}</p>
        )}
      </section>
      <section className="mt-6">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-x-4">
          <h2 className={title}><UsersRound aria-hidden className="shrink-0 text-primary-600" /> Od obserwowanych organizatorów</h2>
          <Link className={link} href={count ? '/moja-inicjatywa#organizatorzy' : '/organizatorzy'}>
            {count ? 'Moje obserwacje' : 'Znajdź organizatora'} <ArrowRight size={15} aria-hidden />
          </Link>
        </div>
        {following.length ? <DiscoveryCards events={following} /> : (
          <p className="text-sm text-slate-600">{count
            ? 'Obserwowani organizatorzy nie zapowiedzieli jeszcze kolejnych wydarzeń.'
            : 'Obserwuj ulubioną parafię lub wspólnotę, aby widzieć tutaj jej najbliższe spotkania.'}</p>
        )}
      </section>
    </>
  );
}

function Loading() {
  return <div className="min-h-36 rounded-3xl border border-primary-100 bg-primary-50 p-6 text-slate-600" role="status">Wczytuję wydarzenia w okolicy…</div>;
}

export function HomeDiscovery() {
  const hydrated = useHydration();
  const owner = useAuthStore(state => state.isAuthenticated ? state.user?.id : undefined);
  // Shared home HTML contains no location or account data. Discard drafts on account changes.
  return (
    <section id="okolica" aria-label="Wydarzenia dla Ciebie" className="mt-6 mb-8 scroll-mt-24">
      {hydrated ? <PersonalSections key={owner ?? 'guest'} owner={owner} /> : <Loading />}
    </section>
  );
}
