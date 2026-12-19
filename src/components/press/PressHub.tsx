'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import {
  Archive,
  BarChart3,
  Bell,
  Bookmark,
  ChevronRight,
  FileText,
  KeyRound,
  LayoutDashboard,
  PieChart,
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
import './press.css';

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
    if (key === tab) return;
    const url = new URL(window.location.href);
    url.searchParams.delete('material');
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

export default function PressHub({ admin = false }: { admin?: boolean }) {
  const query = useSearchParams().toString();
  const redirect = encodeURIComponent((admin ? '/admin/prasa' : '/dla-mediow') + (query ? `?${query}` : ''));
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
  return (
    <div className="press-hub">
      <header className="press-header">
        <div>
          <span className="press-eyebrow">INICJATYWA KATOLICKA / DLA MEDIÓW</span>
          <h1>IK Media Hub</h1>
          <p>{admin ? 'Panel redakcyjny' : 'Strefa prasowa'}</p>
        </div>
        {session.data?.is_staff && (
          <Link href={admin ? '/dla-mediow' : '/admin/prasa'}>
            {admin ? 'Strefa prasowa' : 'Panel redakcyjny'}
            <ChevronRight size={18} />
          </Link>
        )}
      </header>
      {!hydrated ? (
        <p role="status">Ładowanie…</p>
      ) : !isAuthenticated || !user ? (
        <section className="press-section">
          <h2>Dostęp dla mediów</h2>
          <div className="press-actions">
            <Link className="press-primary" href={`/dla-mediow/logowanie?redirect=${redirect}`}>
              Zaloguj się
            </Link>
            <Link href={`/dla-mediow/rejestracja?redirect=${redirect}`}>
              Utwórz konto
            </Link>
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
