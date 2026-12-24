'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import Image from 'next/image';
import {
  ArrowLeft, ArrowRight, BarChart3, Calendar, CheckCircle, ChevronRight, Eye,
  Lightbulb, List, Loader2, Mail, Plus, Trophy, UserCheck, Users,
} from 'lucide-react';
import { LightPage, light, account } from '@/components/account/LightPage';
import { get } from '@/lib/api/client';
import { useAuth } from '@/hooks/useAuth';
import { EVENT_FORMS, pluralPl } from '@/lib/utils/polish';

interface OrganizerStats {
  event_count: number;
  total_views: number;
  total_registrations: number;
}

interface RecentEvent {
  id: number;
  title: string;
  slug: string;
  start_date: string | null;
  views: number;
  registrations: number;
}

interface TopOrganizer {
  id: number;
  slug: string;
  organization_name: string;
  logo: string | null;
  event_count: number;
  is_verified: boolean;
}

interface Tip {
  number: number;
  title: string;
  description: string;
}

interface CommunityData {
  is_organizer: boolean;
  user_stats: OrganizerStats | null;
  recent_events: RecentEvent[];
  top_organizers: TopOrganizer[];
  tips: Tip[];
}

const resources = [
  {
    href: '/wydarzenia/dodaj',
    icon: Plus,
    title: 'Dodaj wydarzenie',
    description: 'Przygotuj opis, plakat i terminy nowego wydarzenia.',
  },
  {
    href: '/moje-wydarzenia/statystyki',
    icon: BarChart3,
    title: 'Statystyki i analityka',
    description: 'Sprawdź, ile osób ogląda wydarzenia i zapisuje się na nie.',
  },
  {
    href: '/moje-wydarzenia',
    icon: List,
    title: 'Zarządzaj wydarzeniami',
    description: 'Przeglądaj i edytuj swoje wydarzenia.',
  },
  {
    href: '/organizatorzy',
    icon: Users,
    title: 'Poznaj innych organizatorów',
    description: 'Zobacz, co organizują inne wspólnoty i parafie.',
  },
];

export default function OrganizerCommunityPage() {
  const { isAuthenticated, isLoading: authLoading } = useAuth();

  const { data, isLoading, error } = useQuery({
    queryKey: ['organizer-community'],
    queryFn: () => get<CommunityData>('/auth/organizer-community/'),
    enabled: isAuthenticated,
  });

  if (authLoading || (isAuthenticated && isLoading)) {
    return (
      <div role="status" className={light.loading}>
        <Loader2 className="animate-spin" size={22} aria-hidden /> Ładowanie...
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <LightPage title="Społeczność organizatorów" art="community" width="form">
        <div className={`${light.panel} ${light.stack}`}>
          <p>Zaloguj się, aby uzyskać dostęp do zasobów dla organizatorów.</p>
          <div className={light.actions}>
            <Link href="/logowanie" className={account.primary}>
              Zaloguj się <ArrowRight size={17} aria-hidden />
            </Link>
          </div>
        </div>
      </LightPage>
    );
  }

  if (error || !data) {
    return (
      <LightPage title="Społeczność organizatorów" art="error" width="form">
        <div className={`${light.panel} ${light.stack}`}>
          <p className={light.error} role="alert">Nie udało się załadować danych</p>
          <div className={light.actions}>
            <Link href="/" className={account.secondary}>
              <ArrowLeft size={17} aria-hidden /> Wróć do strony głównej
            </Link>
          </div>
        </div>
      </LightPage>
    );
  }

  const stats = data.is_organizer && data.user_stats;
  const hasOrganizers = data.top_organizers.length > 0;
  const hasTips = data.tips.length > 0;

  return (
    <LightPage
      title="Społeczność organizatorów"
      description="Poznaj innych organizatorów i skorzystaj z porad przy planowaniu wydarzeń."
      art="community"
      width="wide"
    >
      <div className={light.stack}>
        {stats && (
          <section className={light.panel}>
            <h2 className="mb-4 text-xl font-bold">Twoje statystyki</h2>
            <dl className="grid gap-3 md:grid-cols-3">
              {[
                { icon: Calendar, label: 'Opublikowanych wydarzeń', value: stats.event_count },
                { icon: Eye, label: 'Łącznych wyświetleń', value: stats.total_views },
                { icon: UserCheck, label: 'Zapisanych uczestników', value: stats.total_registrations },
              ].map(({ icon: Icon, label, value }) => (
                <div key={label} className="flex items-center justify-between gap-2 rounded-xl bg-[#f1f8fd] px-4 py-3 md:flex-col md:items-start">
                  <dt className="flex items-center gap-2 text-sm text-[#355976]">
                    <Icon size={18} className="text-[#036998]" aria-hidden /> {label}
                  </dt>
                  <dd className="text-xl font-bold tabular-nums md:text-2xl">{value.toLocaleString('pl-PL')}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}

        <section className={light.panel}>
          <h2 className="mb-4 text-xl font-bold">Zasoby dla organizatorów</h2>
          <div className="grid gap-3 md:grid-cols-2">
            {resources.map(({ href, title, description, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                className="group flex items-center gap-3 rounded-xl border border-[#dce7f1] p-3 transition-colors hover:border-[#94c5df] hover:bg-[#f5faff] sm:p-4"
              >
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#e6f4fc] text-[#036998]">
                  <Icon size={21} aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <h3 className="font-semibold group-hover:text-[#036998]">{title}</h3>
                  <p className={light.muted}>{description}</p>
                </div>
                <ChevronRight className="text-[#036998]" size={17} aria-hidden />
              </Link>
            ))}
          </div>
        </section>

        {(hasOrganizers || hasTips) && (
          <div className={`grid gap-4 ${hasOrganizers && hasTips ? 'lg:grid-cols-[2fr_3fr]' : 'grid-cols-1'}`}>
            {hasOrganizers && (
              <section className={light.panel}>
                <h2 className="mb-3 flex items-center gap-2 text-xl font-bold">
                  <Trophy size={20} className="text-[#036998]" aria-hidden /> Najaktywniejsi organizatorzy
                </h2>
                <ul className="divide-y divide-[#e3ecf4]">
                  {data.top_organizers.map((org) => (
                    <li key={org.id}>
                      <Link
                        href={`/organizatorzy/${org.slug}`}
                        className="group flex items-center gap-3 rounded-lg py-3 hover:bg-[#f5faff]"
                      >
                        <span className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-full bg-[#e6f4fc] text-lg font-bold text-[#036998]" aria-hidden>
                          {org.logo ? (
                            <Image src={org.logo} alt="" width={48} height={48} className="h-full w-full object-cover" />
                          ) : org.organization_name.charAt(0).toUpperCase()}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 font-semibold group-hover:text-[#036998]">
                            <span>{org.organization_name}</span>
                            {org.is_verified && (
                              <span className="text-[#036998]">
                                <CheckCircle size={16} aria-hidden />
                                <span className="sr-only">Zweryfikowany organizator</span>
                              </span>
                            )}
                          </div>
                          <p className={light.muted}>{org.event_count} {pluralPl(org.event_count, EVENT_FORMS)}</p>
                        </div>
                        <ChevronRight className="text-[#036998]" size={17} aria-hidden />
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {hasTips && (
              <section className={light.panel}>
                <h2 className="mb-5 flex items-center gap-2 text-xl font-bold">
                  <Lightbulb size={21} className="text-[#036998]" aria-hidden /> Porady dla skutecznych wydarzeń
                </h2>
                <ol className={light.stack}>
                  {data.tips.map((tip) => (
                    <li key={tip.number} className="flex gap-3">
                      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#e6f4fc] text-sm font-bold text-[#036998]">
                        {tip.number}
                      </span>
                      <div>
                        <h3 className="mb-1 font-semibold">{tip.title}</h3>
                        <p className={light.muted}>{tip.description}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              </section>
            )}
          </div>
        )}

        <section className={`${light.panel} flex flex-col gap-4 md:flex-row md:items-center md:justify-between`}>
          <div>
            <h2 className="mb-1 text-xl font-bold">
              {data.is_organizer ? 'Gotowy na nowe wydarzenie?' : 'Zostań organizatorem'}
            </h2>
            <p className={light.muted}>
              {data.is_organizer ? 'Zaproś swoją społeczność na kolejne spotkanie.' : 'Dołącz do organizatorów i publikuj wydarzenia swojej wspólnoty.'}
            </p>
          </div>
          <div className={light.actions}>
            <Link href={data.is_organizer ? '/wydarzenia/dodaj' : '/zostan-organizatorem'} className={account.primary}>
              <Plus size={18} aria-hidden /> {data.is_organizer ? 'Dodaj wydarzenie' : 'Złóż wniosek'}
            </Link>
          </div>
        </section>

        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 px-2 py-1 text-sm">
          <span>Potrzebujesz pomocy?</span>
          <a href="mailto:media@inicjatywakatolicka.pl" className={light.link}>
            <Mail size={16} aria-hidden /> media@inicjatywakatolicka.pl
          </a>
        </div>
      </div>
    </LightPage>
  );
}
