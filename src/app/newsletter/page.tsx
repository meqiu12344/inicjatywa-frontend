'use client';

import { useState } from 'react';
import { useQuery, useMutation } from '@tanstack/react-query';
import { Mail, Check, Bell, Calendar, BookOpen, ArrowRight, Loader2 } from 'lucide-react';
import Link from 'next/link';
import { LightPage, account, light } from '@/components/account/LightPage';
import { useClassification } from '@/hooks/useEvents';
import { ClassificationPicker } from '@/components/events/ClassificationPicker';
import { emptyChoice } from '@/lib/classification';
import type { ClassificationChoice, ClassificationField } from '@/types';
import { newsletterApi, NewsletterApiError, NEWSLETTER_ARCHIVE_PATH } from '@/lib/api/newsletter';
import { NewsletterArchiveList } from '@/components/newsletter/NewsletterArchiveList';
import toast from 'react-hot-toast';

// „Dla kogo?” na początku; bez żadnego wyboru subskrybent dostaje wszystkie wydarzenia.
const NEWSLETTER_FIELDS: ClassificationField[] = ['audiences', 'event_types', 'topics'];

export default function NewsletterPage() {
  const [email, setEmail] = useState('');
  const [choice, setChoice] = useState<ClassificationChoice>(emptyChoice);
  const [step, setStep] = useState<'form' | 'success'>('form');

  const classificationQuery = useClassification();

  const { data: archiveData, isPending: isArchivePending, isError: isArchiveError } = useQuery({
    queryKey: ['newsletter-archive'],
    queryFn: () => newsletterApi.archive(),
  });

  const subscribeMutation = useMutation({
    mutationFn: (data: { email: string } & Partial<ClassificationChoice>) =>  
      newsletterApi.subscribe(data),
    onSuccess: () => {
      setStep('success');
      toast.success('Sprawdź swoją skrzynkę e-mail!');
    },
    onError: (error: unknown) => {
      toast.error(error instanceof NewsletterApiError ? error.message : 'Nie udało się zapisać do newslettera');
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) {
      toast.error('Podaj adres e-mail');
      return;
    }
    subscribeMutation.mutate({
      email, event_types: choice.event_types, audiences: choice.audiences, topics: choice.topics,
    });
  };

  if (step === 'success') {
    return (
      <LightPage title="Prawie gotowe!" art="newsletter" width="compact" description="Potwierdź swój adres e-mail, aby otrzymywać kolejne wydania.">
        <section className={`${light.panel} ${light.stack}`} role="status">
          <div className={light.success}>
            <Check size={20} aria-hidden="true" />
            <p>Wysłaliśmy wiadomość na adres <strong>{email}</strong>. Kliknij w niej link potwierdzający.</p>
          </div>
          <p className={light.muted}>Nie widzisz wiadomości? Sprawdź folder ze spamem.</p>
          <Link href={NEWSLETTER_ARCHIVE_PATH} className={account.secondary}>Czytaj archiwum newsletterów</Link>
        </section>
      </LightPage>
    );
  }

  return (
    <LightPage
      title="Newsletter Wydarzenia Katolickie"
      art="newsletter"
      description="Raz w tygodniu wyślemy Ci przegląd nadchodzących wydarzeń. Wybierz, o czym chcesz czytać."
      actions={
        <Link href={NEWSLETTER_ARCHIVE_PATH} className={account.secondary}>
          <BookOpen size={17} aria-hidden="true" /> Czytaj poprzednie wydania
        </Link>
      }
    >
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <form onSubmit={handleSubmit} className={`${light.panel} ${light.form}`}>
          <h2 className="text-xl font-bold">Zapisz się do newslettera</h2>
          <div>
            <label htmlFor="newsletter-email" className={light.label}>Adres e-mail</label>
            <input
              id="newsletter-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={light.input}
              placeholder="twoj@email.pl"
              required
            />
          </div>
          <div className="border-t border-slate-200 pt-5">
            <h3 className="font-semibold">Co Cię interesuje?</h3>
            <p className={`mt-1 mb-5 ${light.muted}`}>
              Bez zaznaczeń otrzymasz wszystkie wydarzenia. Jeśli coś wybierzesz, wystarczy, że wydarzenie pasuje do jednej z zaznaczonych opcji.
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
              className="space-y-5"
            />
          </div>
          <p className={light.muted}>
            Zapisując się, wyrażasz zgodę na otrzymywanie newslettera.
            Możesz się wypisać w każdej chwili.
          </p>
          <button type="submit" disabled={subscribeMutation.isPending} className={account.primary}>
            {subscribeMutation.isPending
              ? <><Loader2 size={18} className="animate-spin" aria-hidden="true" /> Zapisywanie...</>
              : <><Mail size={18} aria-hidden="true" /> Zapisz się</>}
          </button>
        </form>
        <aside className={light.stack}>
          <section aria-label="Archiwum newsletterów" className={`${light.panel} ${light.stack}`}>
            <div>
              <h2 className="mb-1 text-xl font-bold">Archiwum newsletterów</h2>
              <p className={light.muted}>Dostępne dla wszystkich, bez logowania i subskrypcji.</p>
            </div>
            {isArchivePending ? <p role="status" className={light.muted}>Ładowanie wydań…</p>
              : isArchiveError ? <p role="alert" className={light.error}>Nie udało się pobrać listy wydań. Spróbuj otworzyć archiwum ponownie.</p>
              : archiveData?.newsletters.length ? <NewsletterArchiveList newsletters={archiveData.newsletters.slice(0, 5)} />
              : <p className={light.info}>Pierwsze wydanie pojawi się po wysyłce newslettera.</p>}
            <Link href={NEWSLETTER_ARCHIVE_PATH} className={account.secondary}>
              Zobacz całe archiwum <ArrowRight size={17} aria-hidden="true" />
            </Link>
          </section>
          <section className={`${light.panel} ${light.stack}`}>
            <h2 className="text-xl font-bold">Co otrzymasz?</h2>
            <ul className="space-y-4 text-sm leading-relaxed">
              <li className="flex items-start gap-3"><Calendar size={20} className="text-sky-700" aria-hidden="true" />Przegląd wydarzeń na nadchodzący tydzień</li>
              <li className="flex items-start gap-3"><Bell size={20} className="text-sky-700" aria-hidden="true" />Nowości w wybranych kategoriach</li>
              <li className="flex items-start gap-3"><BookOpen size={20} className="text-sky-700" aria-hidden="true" />Propozycje dopasowane do Twoich zainteresowań</li>
            </ul>
          </section>
        </aside>
      </div>
    </LightPage>
  );
}
