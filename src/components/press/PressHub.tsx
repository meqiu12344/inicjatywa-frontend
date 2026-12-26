'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import {
  Archive,
  ArrowRight,
  AudioLines,
  BarChart3,
  Bell,
  Bookmark,
  CalendarDays,
  ChevronRight,
  FileText,
  KeyRound,
  LayoutDashboard,
  PieChart,
  Radio,
  Settings2,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { useAuthStore, useHydration } from '@/stores/authStore';
import { apiClient } from '@/lib/api/client';
import { pressError, pressExtendedFeaturesEnabled, pressPartnerToolsEnabled, PressAccess } from '@/lib/api/press';
import { Application } from './AccessApplication';
import { Library } from './MaterialLibrary';
import { Administration } from './PressAdministration';
import { Feedback } from './PressFeedback';
import { Dashboard, IntegrationsPanel } from './WorkspacePanels';
import { PartnerPreferences } from './PartnerPreferences';
import { PressReports } from './PressReports';
import { PressCalendar } from './PressCalendar';
import './press.css';
import './press-forms.css';
import './press-library.css';

type AccessState = { is_staff: boolean; can_submit: boolean; access: PressAccess | null };

function PartnerWorkspace({
  userId,
  allowed,
  canSubmit,
  partner,
  organizer,
  application,
}: {
  userId: number;
  allowed: boolean;
  canSubmit: boolean;
  partner: boolean;
  organizer: boolean;
  application: React.ReactNode;
}) {
  const searchParams = useSearchParams();
  const items = allowed
    ? [
        { key: 'materials', label: 'Biblioteka', icon: FileText },
        { key: 'calendar', label: 'Kalendarz', icon: CalendarDays },
        ...(partner ? [
          { key: 'saved', label: 'Zapisane', icon: Bookmark },
          { key: 'preferences', label: 'Powiadomienia i zainteresowania', icon: Settings2 },
          { key: 'stats', label: 'Moje statystyki', icon: PieChart },
        ] : []),
        ...(partner && pressPartnerToolsEnabled ? [{ key: 'dashboard', label: 'Pulpit', icon: LayoutDashboard }] : []),
        ...(pressExtendedFeaturesEnabled ? [
          { key: 'program', label: 'Oto Nadchodzi', icon: Archive },
          { key: 'alerts', label: 'Media Alert', icon: Bell },
          { key: 'integrations', label: 'API i RSS', icon: KeyRound },
        ] : []),
      ]
    : [{ key: 'access', label: 'Dostęp dla mediów', icon: ShieldCheck }];
  if (canSubmit) items.push({ key: 'mine', label: 'Moje zgłoszenia', icon: Upload });
  if (organizer) items.push({ key: 'reports', label: 'Raporty', icon: BarChart3 });
  const requested = searchParams.get('pressTab');
  const tab = items.find(item => item.key === requested)?.key ??
    (allowed ? 'materials' : canSubmit ? 'mine' : 'access');

  function selectTab(key: string) {
    if (key === tab && !(tab === 'calendar' && searchParams.has('material'))) return;
    const url = new URL(window.location.href);
    url.searchParams.delete('material');
    if (tab === 'calendar' && key !== tab) {
      for (const field of ['month', 'day', 'kind']) url.searchParams.delete(field);
    }
    if (key === 'materials') url.searchParams.delete('pressTab');
    else url.searchParams.set('pressTab', key);
    // Keep the previous material link intact when moving to preferences or saved items.
    window.history.pushState(null, '', url);
  }
  return (
    <div className="press-workspace">
      <nav className="press-sidebar" aria-label="Panel partnera">
        {items.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            aria-current={tab === key ? 'page' : undefined}
            onClick={() => selectTab(key)}
          >
            <Icon size={18} />
            <span style={{ overflowWrap: 'anywhere' }}>{label}</span>
          </button>
        ))}
      </nav>
      <div className="press-workspace-content">
        {pressPartnerToolsEnabled && tab === 'dashboard' && allowed && <Dashboard userId={userId} />}
        {allowed && tab === 'calendar' && <PressCalendar userId={userId} partner={partner} />}
        {partner && tab === 'preferences' && <PartnerPreferences userId={userId} />}
        {partner && tab === 'stats' && <PressReports userId={userId} scope="partner" />}
        {organizer && tab === 'reports' && <PressReports userId={userId} scope="organizer" />}
        {pressExtendedFeaturesEnabled && tab === 'integrations' && allowed && <IntegrationsPanel userId={userId} />}
        {[
          'materials',
          ...(partner ? ['saved'] : []),
          ...(pressExtendedFeaturesEnabled ? ['program', 'alerts'] : []),
        ].includes(tab) &&
          allowed && (
            <Library
              key={tab}
              admin={false}
              partner={partner}
              userId={userId}
              saved={tab === 'saved'}
              initialKind={tab === 'program' ? 'program' : ''}
              urgent={tab === 'alerts'}
            />
          )}
        {tab === 'mine' && canSubmit && <Library admin={false} userId={userId} mine />}
        {tab === 'access' && searchParams.has('material') && (
          <Feedback error="Do otwarcia materiału potrzebny jest aktywny dostęp dla mediów." />
        )}
        {tab === 'access' && application}
      </div>
    </div>
  );
}

function GuestActions({ admin, query = '' }: { admin: boolean; query?: string }) {
  const redirect = encodeURIComponent((admin ? '/admin/prasa' : '/dla-mediow') + (query ? '?' + query : ''));
  return (
    <div className="press-actions">
      <Link className="press-primary" href={`/dla-mediow/logowanie?redirect=${redirect}`}>
        Zaloguj się <ArrowRight size={17} aria-hidden />
      </Link>
      <Link href={`/dla-mediow/rejestracja?redirect=${redirect}`}>Utwórz konto</Link>
    </div>
  );
}

// Only the return link needs browser search parameters. Keep the public page in the initial HTML.
function GuestActionsWithQuery({ admin }: { admin: boolean }) {
  const query = useSearchParams();
  return <GuestActions admin={admin} query={query.toString()} />;
}

export default function PressHub({ admin = false }: { admin?: boolean }) {
  const hydrated = useHydration();
  const { user, isAuthenticated } = useAuthStore();
  const session = useQuery({
    queryKey: ['press', user?.id, 'access'],
    queryFn: async () => (await apiClient.get<AccessState>('/press/access/')).data,
    enabled: hydrated && isAuthenticated,
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: 'always',
  });
  const allowed = session.data?.is_staff || session.data?.access?.status === 'approved';
  const guest = hydrated ? !isAuthenticated || !user : !admin;
  return (
    <div className={guest ? 'press-hub press-guest' : 'press-hub'}>
      <header className="press-header">
        <div className="press-heading">
          <span className="press-eyebrow"><Radio size={17} aria-hidden />{admin ? 'Panel redakcyjny' : 'Strefa prasowa'}</span>
          <h1>IK Media Hub</h1>
          {guest && <>
            <p>Komunikaty, zdjęcia i nagrania z wydarzeń katolickich. Wybierz temat i pobierz materiały dla swojej redakcji.</p>
            {hydrated ? <GuestActionsWithQuery admin={admin} /> : <GuestActions admin={admin} />}
          </>}
        </div>
        {!guest && session.data?.is_staff && (
          <Link href={admin ? '/dla-mediow' : '/admin/prasa'}>
            {admin ? 'Strefa prasowa' : 'Panel redakcyjny'}
            <ChevronRight size={18} />
          </Link>
        )}
      </header>
      {!hydrated && admin ? (
        <p role="status">Ładowanie…</p>
      ) : !hydrated || !isAuthenticated || !user ? (
        <section className="press-welcome">
          <h2>Dostęp dla mediów</h2>
          <p>Masz już konto na portalu? Zaloguj się i złóż wniosek. Jeśli dopiero dołączasz, utwórz konto i potwierdź adres e-mail.</p>
          <ul>
            <li><span><FileText aria-hidden /></span><div><h3>Materiały prasowe</h3>
              <p>Znajdź komunikaty i zdjęcia według tematu, regionu lub daty.</p></div></li>
            <li><span><AudioLines aria-hidden /></span><div><h3>Pakiety radiowe</h3>
              <p>Odsłuchaj nagrania i pobierz je z tekstem do emisji oraz warunkami wykorzystania.</p></div></li>
            <li><span><Bell aria-hidden /></span><div><h3>Powiadomienia</h3>
              <p>Wybierz interesujące Cię tematy i zdecyduj, jak często chcesz dostawać wiadomości.</p></div></li>
          </ul>
          <div className="press-cooperation">
            <div>
              <h3>Jak uzyskać dostęp?</h3>
              <p>We wniosku podaj nazwę redakcji, link do publikacji lub profilu autora i opisz, jak wykorzystasz materiały.
                Po zatwierdzeniu wniosku przez redakcję IK otworzysz bibliotekę w menu konta pod nazwą „Strefa prasowa”.</p>
              <p>Pytania o współpracę? <a href="mailto:media@inicjatywakatolicka.pl">media@inicjatywakatolicka.pl</a></p>
            </div>
            <div>
              <h3>Przed publikacją lub emisją</h3>
              <p>Sprawdź licencję materiału i każdego pliku. Zwróć uwagę na dozwolone media, termin embarga i wymagany podpis autora.</p>
              <details>
                <summary>Co zawiera przykładowy pakiet radiowy?</summary>
                <p>Do zapowiedzi koncertu redakcja może przygotować krótki tekst do odczytania, wypowiedź organizatora
                  w MP3 i zdjęcie z podpisem. Przy materiale znajdziesz warunki wykorzystania i kontakt.</p>
              </details>
            </div>
          </div>
        </section>
      ) : session.isPending ? (
        <p role="status">Sprawdzanie dostępu…</p>
      ) : session.isError ? (
        <>
          <Feedback error={pressError(session.error)} />
          <button onClick={() => void session.refetch()}>Spróbuj ponownie</button>
        </>
      ) : admin ? (
        session.data?.is_staff ? (
          <Administration userId={user.id} />
        ) : (
          <Feedback error="Panel jest dostępny tylko dla administratorów." />
        )
      ) : (
        <PartnerWorkspace
          key={`${user.id}-${allowed}-${session.data?.is_staff}`}
          userId={user.id}
          allowed={!!allowed}
          canSubmit={!!session.data?.can_submit}
          organizer={!!session.data?.can_submit && !session.data.is_staff}
          partner={!session.data?.is_staff && session.data?.access?.status === 'approved'}
          application={<Application access={session.data?.access ?? null} onDone={() => void session.refetch()} />}
        />
      )}
    </div>
  );
}
