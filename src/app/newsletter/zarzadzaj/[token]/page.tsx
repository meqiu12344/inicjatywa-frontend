'use client';

import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Loader2, Mail, MailX, Save } from 'lucide-react';
import { LightPage, light, account } from '@/components/account/LightPage';
import { get, put, post, getErrorMessage } from '@/lib/api/client';
import { useClassification } from '@/hooks/useEvents';
import { ClassificationPicker } from '@/components/events/ClassificationPicker';
import { choiceFromIds, emptyChoice } from '@/lib/classification';
import type { ClassificationChoice, ClassificationField } from '@/types';
import toast from 'react-hot-toast';

// Wybory w nowym podziale przychodzą jako ID wartości; zapisujemy slugi.
type ManageResponse = Partial<Record<ClassificationField, number[]>> & {
  email: string;
  is_active: boolean;
};

const NEWSLETTER_FIELDS: ClassificationField[] = ['audiences', 'event_types', 'topics'];

export default function ManageNewsletterPage() {
  const params = useParams();
  const token = params.token as string;

  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [errorMessage, setErrorMessage] = useState('');

  const [email, setEmail] = useState('');
  const [isActive, setIsActive] = useState(true);
  const classificationQuery = useClassification();
  const [savedIds, setSavedIds] = useState<ManageResponse | null>(null);
  const [choice, setChoice] = useState<ClassificationChoice>(emptyChoice);

  const [isSaving, setIsSaving] = useState(false);
  const [isUnsubscribing, setIsUnsubscribing] = useState(false);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const response = await get<ManageResponse>(`/newsletter/manage/${token}/`);
        setEmail(response.email);
        setIsActive(response.is_active);
        setSavedIds(response);
        setStatus('ready');
      } catch (error) {
        setStatus('error');
        setErrorMessage(getErrorMessage(error, 'Nie udało się pobrać ustawień subskrypcji. Spróbuj otworzyć link ponownie.'));
      }
    };

    if (token) {
      fetchData();
    }
  }, [token]);

  useEffect(() => {
    if (savedIds && classificationQuery.data) setChoice(choiceFromIds(savedIds, classificationQuery.data));
  }, [savedIds, classificationQuery.data]);

  const selectedCount = useMemo(
    () => NEWSLETTER_FIELDS.reduce((sum, field) => sum + choice[field].length, 0), [choice],
  );

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await put<{ message: string }>(`/newsletter/manage/${token}/`, {
        is_active: isActive,
        event_types: choice.event_types,
        audiences: choice.audiences,
        topics: choice.topics,
      });
      toast.success('Zmiany zostały zapisane');
    } catch (error) {
      toast.error(getErrorMessage(error, 'Nie udało się zapisać zmian'));
    } finally {
      setIsSaving(false);
    }
  };

  const handleUnsubscribe = async () => {
    setIsUnsubscribing(true);
    try {
      const response = await post<{ message: string }>(`/newsletter/unsubscribe/${token}/`, {});
      setIsActive(false);
      toast.success(response.message || 'Wypisano z newslettera');
    } catch (error) {
      toast.error(getErrorMessage(error, 'Nie udało się wypisać z newslettera'));
    } finally {
      setIsUnsubscribing(false);
    }
  };

  if (status === 'loading') {
    return (
      <LightPage title="Ustawienia newslettera" art="waiting" width="compact">
        <p role="status" className={light.info}>
          <Loader2 aria-hidden="true" size={20} className="motion-safe:animate-spin" />
          Wczytujemy Twoje preferencje…
        </p>
      </LightPage>
    );
  }

  if (status === 'error') {
    return (
      <LightPage
        title="Nie można otworzyć ustawień"
        description={<span role="alert">{errorMessage}</span>}
        art="error"
        width="compact"
      >
        <div className={light.actions}>
          <Link href="/newsletter" className={account.primary}>
            <ArrowLeft aria-hidden="true" size={18} />
            Wróć do newslettera
          </Link>
        </div>
      </LightPage>
    );
  }

  return (
    <LightPage
      title="Zarządzaj subskrypcją"
      description={
        <span className="flex items-center gap-2">
          <Mail aria-hidden="true" size={17} />
          <span className="min-w-0">{email}</span>
        </span>
      }
      art="newsletter"
      width="form"
    >
      <div className={`${light.panel} ${light.stack}`}>
        <label className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-colors ${
          isActive ? 'border-sky-200 bg-sky-50' : 'border-[color:var(--line)] bg-slate-50'
        }`}>
          <input
            type="checkbox"
            checked={isActive}
            onChange={(e) => setIsActive(e.target.checked)}
            aria-labelledby="subscription-label"
            aria-describedby="subscription-hint"
            className="mt-0.5 h-5 w-5 shrink-0 rounded accent-[#036d9e]"
          />
          <span>
            <span id="subscription-label" className="block font-semibold">Aktywna subskrypcja</span>
            <span id="subscription-hint" className={`${light.muted} mt-1 block`}>
              Odznacz tę opcję i zapisz preferencje, aby wstrzymać wysyłkę. Zachowamy Twoje wybory.
            </span>
          </span>
        </label>

        <section aria-labelledby="newsletter-preferences">
          <h2 id="newsletter-preferences" className="mb-1 text-xl font-bold">Co Cię interesuje?</h2>
          <p aria-live="polite" className={`${light.muted} mb-5`}>
            {selectedCount === 0
              ? 'Bez zaznaczonych opcji newsletter obejmuje wszystkie wydarzenia.'
              : 'W newsletterze znajdziesz wydarzenia pasujące do co najmniej jednej zaznaczonej opcji.'}
          </p>
          <ClassificationPicker
            dimensions={classificationQuery.data}
            loading={classificationQuery.isFetching}
            error={classificationQuery.isError}
            onRetry={() => void classificationQuery.refetch()}
            value={choice}
            onChange={setChoice}
            fields={NEWSLETTER_FIELDS}
            mode="preferences"
            className="space-y-5 [&_button]:min-h-10"
          />
        </section>

        <div className={`${light.actions} border-t border-[color:var(--line)] pt-5`}>
          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving}
            aria-busy={isSaving}
            className={account.primary}
          >
            {isSaving
              ? <Loader2 aria-hidden="true" size={18} className="motion-safe:animate-spin" />
              : <Save aria-hidden="true" size={18} />}
            Zapisz preferencje
          </button>
          <button
            type="button"
            onClick={handleUnsubscribe}
            disabled={isUnsubscribing}
            aria-busy={isUnsubscribing}
            className={account.danger}
          >
            {isUnsubscribing
              ? <Loader2 aria-hidden="true" size={18} className="motion-safe:animate-spin" />
              : <MailX aria-hidden="true" size={18} />}
            Wypisz mnie z newslettera
          </button>
        </div>
      </div>
    </LightPage>
  );
}
