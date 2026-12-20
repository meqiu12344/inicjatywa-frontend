'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { isAxiosError } from 'axios';
import { GraduationCap } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useQuery } from '@tanstack/react-query';
import { apiClient } from '@/lib/api/client';
import { ReportIdentityError, useOrganizerReport } from '../statystyki/useOrganizerReport';
import { academy, lessonHref } from './guide';
import { course, type LessonId } from './lessons';
import { Academy } from './Academy';

const loading = <p role="status" className="p-8 text-center text-slate-600">Wczytuję Akademię…</p>;
const action = 'inline-flex min-h-11 items-center rounded-xl bg-primary-700 px-5 text-sm font-bold text-white hover:bg-primary-800';

function Access({ guest, current }: { guest: boolean; current?: LessonId }) {
  const login = '/logowanie?redirect=' + encodeURIComponent(current ? lessonHref(current) : academy);
  return (
    <div className="mx-auto my-12 max-w-lg rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
      <GraduationCap className="mx-auto mb-4 text-primary-700" size={40} aria-hidden />
      <h1 className="text-2xl font-bold text-slate-950">{guest ? 'Akademia organizatora' : 'Brak dostępu'}</h1>
      <p className="my-4 text-slate-600">{guest ? 'Zaloguj się jako organizator, aby otworzyć lekcje i ćwiczenia.' : 'Akademia jest dostępna dla zatwierdzonych organizatorów.'}</p>
      <Link href={guest ? login : '/zostan-organizatorem'} className={action}>{guest ? 'Zaloguj się' : 'Zostań organizatorem'}</Link>
    </div>
  );
}

type MemberProps = { owner: number; current?: LessonId };

function Lessons({ owner, current }: MemberProps) {
  const report = useOrganizerReport(owner, 30, 'academy');
  const status = isAxiosError(report.error) ? report.error.response?.status : undefined;
  if (status === 401 || status === 403 || report.error instanceof ReportIdentityError) {
    return <Access guest={status === 401} current={current} />;
  }
  return <Academy owner={owner} current={current} data={report.isError ? undefined : report.data}
    retry={report.isError ? () => void report.refetch() : undefined} />;
}

function Member({ owner, current }: MemberProps) {
  const query = useQuery({
    queryKey: ['organizer-academy-access', owner],
    queryFn: async ({ signal }) => {
      const { data } = await apiClient.get<{ owner_id: number }>('/statistics/organizer/academy-access/', {
        signal, timeout: 12_000,
      });
      if (data.owner_id !== owner) throw new ReportIdentityError('Zmieniono konto.');
      return data.owner_id;
    },
    retry: false,
    gcTime: 0,
  });
  const status = isAxiosError(query.error) ? query.error.response?.status : undefined;
  if (status === 401 || status === 403 || query.error instanceof ReportIdentityError) return <Access guest={status === 401} current={current} />;
  if (query.isPending) return loading;
  if (query.isError) return <div role="alert" className="mx-auto max-w-lg p-6 text-center">
    <p className="mb-4">Nie udało się otworzyć Akademii. Sprawdź połączenie i spróbuj ponownie.</p>
    <button className={action} onClick={() => void query.refetch()}>Spróbuj ponownie</button>
  </div>;
  return <Lessons owner={owner} current={current} />;
}

function Entry() {
  const { isAuthenticated, isLoading, user } = useAuth();
  const raw = useSearchParams().get('lekcja');
  const current = course.find(item => item.id === raw)?.id;
  if (isLoading) return loading;
  if (!isAuthenticated || !user?.id) return <Access guest current={current} />;
  return <Member key={user.id} owner={user.id} current={current} />;
}

export default function AcademyPage() {
  return <Suspense fallback={loading}><Entry /></Suspense>;
}
