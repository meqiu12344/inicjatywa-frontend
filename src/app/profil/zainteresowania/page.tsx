'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Save, ArrowLeft, Loader2 } from 'lucide-react';
import Link from 'next/link';
import { LightPage, account, light } from '@/components/account/LightPage';
import toast from 'react-hot-toast';
import { useAuth } from '@/hooks/useAuth';
import { useClassification } from '@/hooks/useEvents';
import { authApi } from '@/lib/api/auth';
import { getErrorMessage } from '@/lib/api/client';
import { useQueryClient } from '@tanstack/react-query';
import { ClassificationPicker } from '@/components/events/ClassificationPicker';
import { choiceFromIds, emptyChoice } from '@/lib/classification';
import type { ClassificationChoice, ClassificationField } from '@/types';

// „Dla kogo?” na początku — tak użytkownik najłatwiej opisuje siebie (np. Single, Rodziny, Seniorzy).
const INTEREST_FIELDS: ClassificationField[] = ['audiences', 'event_types', 'topics'];

export default function InterestsPage() {
  const router = useRouter();
  const { isAuthenticated, user, isLoading: authLoading } = useAuth();
  const queryClient = useQueryClient();
  const classificationQuery = useClassification();

  const [choice, setChoice] = useState<ClassificationChoice>(emptyChoice);
  const [savedIds, setSavedIds] = useState<Partial<Record<ClassificationField, number[]>> | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      router.push('/logowanie?redirect=/profil/zainteresowania');
      return;
    }

    if (isAuthenticated) {
      authApi.getInterests()
        .then(data => setSavedIds(data))
        .catch(error => toast.error(getErrorMessage(error, 'Nie udało się załadować zainteresowań')))
        .finally(() => setIsLoading(false));
    }
  }, [isAuthenticated, authLoading, router]);

  // Preferencje przychodzą jako ID — zamieniamy je na slugi, gdy słowniki są już pobrane.
  useEffect(() => {
    if (savedIds && classificationQuery.data) setChoice(choiceFromIds(savedIds, classificationQuery.data));
  }, [savedIds, classificationQuery.data]);

  const selectedCount = INTEREST_FIELDS.reduce((sum, field) => sum + choice[field].length, 0);

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await authApi.updateInterests({
        event_types: choice.event_types, audiences: choice.audiences, topics: choice.topics,
      });
      toast.success('Zainteresowania zostały zapisane!');
      queryClient.invalidateQueries({ queryKey: ['initiative', user?.id, 'home'] });
      router.push('/');
    } catch (error) {
      toast.error(getErrorMessage(error, 'Nie udało się zapisać zainteresowań'));
    } finally {
      setIsSaving(false);
    }
  };

  if (authLoading || isLoading) {
    return (
      <div className={light.loading} role="status">
        <Loader2 className="animate-spin" size={22} aria-hidden="true" /> Ładowanie zainteresowań…
      </div>
    );
  }

  return (
    <LightPage
      art="interests"
      width="medium"
      title="Twoje zainteresowania"
      description="Wybierz, dla kogo szukasz wydarzeń i co Cię interesuje. Na stronie głównej polecimy Ci wydarzenia pasujące do co najmniej jednej wybranej opcji."
      back={<Link href="/profil" className={light.link}><ArrowLeft size={17} aria-hidden="true" /> Powrót do profilu</Link>}
    >
      <div className={`${light.panel} ${light.stack}`}>
        <ClassificationPicker
          dimensions={classificationQuery.data}
          loading={classificationQuery.isFetching}
          error={classificationQuery.isError}
          onRetry={() => void classificationQuery.refetch()}
          value={choice}
          onChange={setChoice}
          fields={INTEREST_FIELDS}
          mode="preferences"
          hints={{
            audiences: 'Na przykład dla rodzin, singli, małżeństw lub seniorów.',
            event_types: 'Jakie wydarzenia lubisz — rekolekcje, koncerty, warsztaty…',
            topics: 'Tematy, które są Ci bliskie.',
          }}
        />
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-5">
          <p role="status" className={light.muted}>Wybrane opcje <strong className="ml-1 rounded-full bg-sky-50 px-3 py-1 text-sky-800">{selectedCount}</strong></p>
          <button type="button" onClick={handleSave} disabled={isSaving || classificationQuery.isError || !classificationQuery.data} className={account.primary}>
            {isSaving
              ? <><Loader2 className="animate-spin" size={17} aria-hidden="true" /> Zapisywanie...</>
              : <><Save size={17} aria-hidden="true" /> Zapisz zainteresowania</>}
          </button>
        </div>
      </div>
    </LightPage>
  );
}
