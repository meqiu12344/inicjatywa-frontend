'use client';

import { use, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, LoaderCircle, Send } from 'lucide-react';
import { LightPage, light, account } from '@/components/account/LightPage';
import { useEvent } from '@/hooks/useEvents';
import { apiClient, getErrorMessage } from '@/lib/api/client';
import { useAuthStore } from '@/stores/authStore';
import toast from 'react-hot-toast';

interface ReportErrorPageProps {
  params: Promise<{ slug: string }>;
}

const ERROR_TYPES = [
  { value: 'wrong_date', label: 'Błędna data lub godzina' },
  { value: 'wrong_location', label: 'Błędna lokalizacja' },
  { value: 'wrong_info', label: 'Błędne informacje o wydarzeniu' },
  { value: 'outdated', label: 'Wydarzenie nieaktualne' },
  { value: 'spam', label: 'Spam lub nieodpowiednia treść' },
  { value: 'duplicate', label: 'Duplikat innego wydarzenia' },
  { value: 'other', label: 'Inny problem' },
];

export default function ReportErrorPage({ params }: ReportErrorPageProps) {
  const resolvedParams = use(params);
  const slug = resolvedParams.slug;
  const { user } = useAuthStore();

  const { data: event, isLoading } = useEvent(slug);
  
  const [errorType, setErrorType] = useState('');
  const [description, setDescription] = useState('');
  const [email, setEmail] = useState(user?.email || '');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!errorType) {
      toast.error('Wybierz rodzaj błędu');
      return;
    }
    
    if (!description.trim()) {
      toast.error('Opisz problem');
      return;
    }

    setIsSubmitting(true);
    
    try {
      await apiClient.post(`/events/${event?.id}/report-error/`, {
        error_type: errorType,
        description: description.trim(),
        reporter_email: email || undefined,
      });
      
      setIsSuccess(true);
      toast.success('Zgłoszenie zostało wysłane');
    } catch (error: any) {
      toast.error(getErrorMessage(error, 'Nie udało się wysłać zgłoszenia'));
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading) {
    return (
      <div role="status" className={light.loading}>
        <LoaderCircle aria-hidden="true" size={32} className="motion-safe:animate-spin text-sky-700" />
        <span className="sr-only">Wczytywanie wydarzenia…</span>
      </div>
    );
  }

  if (!event) {
    return (
      <LightPage
        title="Nie znaleźliśmy wydarzenia"
        description="Nie możemy otworzyć formularza dla tego wydarzenia. Sprawdź adres strony lub wróć na stronę główną."
        art="error"
        width="compact"
      >
        <div className={light.actions}>
          <Link href="/" className={account.primary}>
            <ArrowLeft aria-hidden="true" size={18} />
            Wróć do strony głównej
          </Link>
        </div>
      </LightPage>
    );
  }

  if (isSuccess) {
    return (
      <LightPage
        title="Dziękujemy za zgłoszenie!"
        description="Otrzymaliśmy Twoje zgłoszenie. Nasz zespół sprawdzi informacje o wydarzeniu."
        art="success"
        width="compact"
      >
        <div className={light.actions}>
          <Link href={`/wydarzenia/${slug}`} className={account.primary}>
            <ArrowLeft aria-hidden="true" size={18} />
            Wróć do wydarzenia
          </Link>
          <Link href="/" className={account.secondary}>Strona główna</Link>
        </div>
      </LightPage>
    );
  }

  return (
    <LightPage
      title="Zgłoś błąd"
      description={event.title}
      art="report"
      width="form"
      back={
        <Link href={`/wydarzenia/${slug}`} className={light.link}>
          <ArrowLeft aria-hidden="true" size={16} />
          Powrót do wydarzenia
        </Link>
      }
    >
      <form onSubmit={handleSubmit} className={`${light.panel} ${light.form}`} aria-busy={isSubmitting}>
        <fieldset className="min-w-0">
          <legend className={light.label}>Rodzaj problemu *</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {ERROR_TYPES.map((type) => (
              <label
                key={type.value}
                className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border px-3 py-2 text-sm transition-colors sm:last:odd:col-span-2 ${
                  errorType === type.value
                    ? 'border-sky-700 bg-sky-50 font-semibold text-sky-900'
                    : 'border-[color:var(--line)] hover:border-sky-400 hover:bg-sky-50'
                }`}
              >
                <input
                  type="radio"
                  name="errorType"
                  value={type.value}
                  checked={errorType === type.value}
                  onChange={(e) => setErrorType(e.target.value)}
                  className="h-4 w-4 shrink-0 accent-[#036d9e]"
                />
                <span>{type.label}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <div>
          <label htmlFor="description" className={light.label}>Opis problemu *</label>
          <textarea
            id="description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={5}
            placeholder="Co wymaga poprawy? Jeśli znasz prawidłowe informacje, wpisz je tutaj."
            className={light.input}
            required
          />
        </div>

        <div>
          <label htmlFor="email" className={light.label}>Twój email (opcjonalnie)</label>
          <input
            type="email"
            id="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="email@example.com"
            className={light.input}
            aria-describedby="email-hint"
          />
          <p id="email-hint" className={`${light.muted} mt-1.5 text-sm`}>
            Podaj adres e-mail, jeśli chcesz otrzymać informację o statusie zgłoszenia.
          </p>
        </div>

        <div className={light.actions}>
          <button
            type="submit"
            disabled={isSubmitting || !errorType || !description.trim()}
            className={account.primary}
          >
            {isSubmitting
              ? <LoaderCircle aria-hidden="true" size={18} className="motion-safe:animate-spin" />
              : <Send aria-hidden="true" size={18} />}
            {isSubmitting ? 'Wysyłanie…' : 'Wyślij zgłoszenie'}
          </button>
          <p className={`${light.muted} text-sm`}>Nasz zespół sprawdza każde zgłoszenie.</p>
        </div>
      </form>
    </LightPage>
  );
}
