'use client';

import { QueueCount } from '@/components/admin/QueueCount';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { 
  Shield, 
  Users, 
  Calendar, 
  FileText,
  Clock,
  CheckCircle,
  BarChart3,
  Link2,
  Megaphone,
  Bot
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { adminApi } from '@/lib/api/admin';
import { AFFILIATE_TEST_ENABLED } from '@/lib/affiliate';

export default function AdminDashboard() {
  const { user, isAuthenticated, isLoading: authLoading } = useAuth();
  
  const requestStats = useQuery({
    queryKey: ['organizer-request-stats'],
    queryFn: () => adminApi.getOrganizerRequestStats(),
    enabled: isAuthenticated && user?.is_staff && !authLoading,
  });
  
  const eventStats = useQuery({
    queryKey: ['pending-event-stats'],
    queryFn: () => adminApi.getPendingEventStats(),
    enabled: isAuthenticated && user?.is_staff && !authLoading,
  });

  const organizerStats = useQuery({
    queryKey: ['organizer-contact-stats'],
    queryFn: () => adminApi.getOrganizerContactStats(),
    enabled: isAuthenticated && user?.is_staff && !authLoading,
  });

  if (authLoading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-indigo-600"></div>
      </div>
    );
  }

  if (!isAuthenticated || !user?.is_staff) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <Shield className="h-16 w-16 text-gray-400 mx-auto mb-4" />
          <h1 className="text-2xl font-bold text-gray-900 mb-2">Brak dostępu</h1>
          <p className="text-gray-600 mb-4">Ta strona jest dostępna tylko dla administratorów.</p>
          <Link href="/" className="text-indigo-600 hover:text-indigo-800">
            Wróć do strony głównej
          </Link>
        </div>
      </div>
    );
  }

  const adminModules = [
    {
      title: 'IK Media Hub',
      description: 'Dostęp dla mediów, materiały prasowe i historia pobrań',
      href: '/admin/prasa',
      icon: FileText,
      stats: null,
      color: 'bg-cyan-600',
    },
    {
      title: 'Wnioski organizatorów',
      description: 'Zarządzaj wnioskami o rolę organizatora',
      href: '/admin/wnioski-organizatorow',
      icon: Users,
      stats: <QueueCount query={requestStats} value={requestStats.data?.pending} empty="Brak oczekujących" suffix="oczekujących" />,
      color: 'bg-blue-500',
    },
    {
      title: 'Zatwierdzanie wydarzeń',
      description: 'Przeglądaj i zatwierdzaj nowe wydarzenia',
      href: '/admin/wydarzenia',
      icon: Calendar,
      stats: <QueueCount query={eventStats} value={eventStats.data?.pending} empty="Brak oczekujących" suffix="oczekujących" />,
      color: 'bg-green-500',
    },
    {
      title: 'Wydarzenia znalezione przez AI',
      description: 'Szkice od asystenta AI — sprawdź źródło i opublikuj',
      href: '/admin/wydarzenia?tab=ai',
      icon: Bot,
      stats: <QueueCount query={eventStats} value={eventStats.data?.ai_draft} empty="Brak oczekujących" suffix="oczekujących" />,
      color: 'bg-violet-600',
    },
    {
      title: 'Organizatorzy do kontaktu',
      description: 'Wyślij organizatorom link do ich wydarzenia i zaproś do założenia konta',
      href: '/admin/wydarzenia?tab=organizatorzy',
      icon: Users,
      stats: <QueueCount query={organizerStats} value={organizerStats.data?.to_contact} empty="Brak do kontaktu" suffix="do kontaktu" />,
      color: 'bg-indigo-600',
    },
    {
      title: 'Statystyki',
      description: 'Przeglądaj statystyki platformy',
      href: '/admin/statystyki',
      icon: BarChart3,
      stats: null,
      color: 'bg-purple-500',
    },
    ...(AFFILIATE_TEST_ENABLED ? [{
      title: 'Afiliacja',
      description: 'Połącz Tradedoubler i Awin, sprawdź prowizje lub przetestuj zakup w symulatorze',
      href: '/admin/afiliacja',
      icon: Link2,
      stats: null,
      color: 'bg-teal-600',
    }] : []),
    {
      title: 'Newsletter',
      description: 'Zarządzaj newsletterem i subskrybentami',
      href: '/admin/newsletter',
      icon: FileText,
      stats: null,
      color: 'bg-orange-500',
    },
    {
      title: 'Reklamy',
      description: 'Zarządzaj reklamami i miejscami reklamowymi',
      href: '/admin/reklamy',
      icon: Megaphone,
      stats: null,
      color: 'bg-rose-500',
    },
  ];

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <Shield className="h-8 w-8 text-indigo-600" />
            <h1 className="text-3xl font-bold text-gray-900">Panel administracyjny</h1>
          </div>
          <p className="text-gray-600">
            Witaj, {user.first_name || user.username}! Zarządzaj platformą z tego miejsca.
          </p>
        </div>

        {/* Quick Stats */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-8">
          <div className="bg-white rounded-xl shadow-sm p-6 border border-gray-200">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500">Wnioski oczekujące</p>
                <p className="text-2xl font-bold text-gray-900"><QueueCount query={requestStats} value={requestStats.data?.pending} empty="Brak oczekujących" /></p>
              </div>
              <div className="bg-yellow-100 p-3 rounded-full">
                <Clock className="h-6 w-6 text-yellow-600" />
              </div>
            </div>
          </div>
          
          <div className="bg-white rounded-xl shadow-sm p-6 border border-gray-200">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500">Wydarzenia do zatwierdzenia</p>
                <p className="text-2xl font-bold text-gray-900"><QueueCount query={eventStats} value={eventStats.data?.pending} empty="Brak oczekujących" /></p>
              </div>
              <div className="bg-blue-100 p-3 rounded-full">
                <Calendar className="h-6 w-6 text-blue-600" />
              </div>
            </div>
          </div>
          
          <div className="bg-white rounded-xl shadow-sm p-6 border border-gray-200">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500">Zatwierdzeni organizatorzy</p>
                <p className="text-2xl font-bold text-gray-900"><QueueCount query={requestStats} value={requestStats.data?.approved} /></p>
              </div>
              <div className="bg-green-100 p-3 rounded-full">
                <CheckCircle className="h-6 w-6 text-green-600" />
              </div>
            </div>
          </div>
          
          <div className="bg-white rounded-xl shadow-sm p-6 border border-gray-200">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500">Publiczne wydarzenia</p>
                <p className="text-2xl font-bold text-gray-900"><QueueCount query={eventStats} value={eventStats.data?.public} /></p>
              </div>
              <div className="bg-purple-100 p-3 rounded-full">
                <FileText className="h-6 w-6 text-purple-600" />
              </div>
            </div>
          </div>
        </div>

        {/* Admin Modules */}
        <h2 className="text-xl font-semibold text-gray-900 mb-4">Moduły administracyjne</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {adminModules.map((module) => (
            <div
              key={module.href}
              className="relative bg-white rounded-xl shadow-sm border border-gray-200 p-6 hover:shadow-md transition-shadow"
            >
              <div className={`${module.color} w-12 h-12 rounded-lg flex items-center justify-center mb-4`}>
                <module.icon className="h-6 w-6 text-white" />
              </div>
              <h3 className="text-lg font-semibold text-gray-900 mb-2">
                <Link href={module.href} className="after:absolute after:inset-0">{module.title}</Link>
              </h3>
              <p className="text-sm text-gray-600 mb-3">{module.description}</p>
              {module.stats !== null && (
                <div className="text-sm font-semibold text-indigo-800">{module.stats}</div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
