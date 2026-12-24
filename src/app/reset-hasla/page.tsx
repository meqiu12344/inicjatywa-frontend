'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { useMutation } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import {
  Mail,
  Loader2,
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { AuthShell, auth } from '@/components/account/AuthShell';
import { authApi } from '@/lib/api/auth';
import { getErrorMessage } from '@/lib/api/client';

interface FormData {
  email: string;
}

export default function ResetPasswordRequestPage() {
  const [submittedEmail, setSubmittedEmail] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors },
    setError,
  } = useForm<FormData>({ defaultValues: { email: '' } });

  const mutation = useMutation({
    mutationFn: (email: string) => authApi.requestPasswordReset(email),
    onSuccess: (_data, email) => {
      setSubmittedEmail(email);
      toast.success('Sprawdź skrzynkę email');
    },
    onError: (error: any) => {
      const data = error?.response?.data;
      const fieldErr = Array.isArray(data?.email) ? data.email.join(' ') : data?.email;
      if (fieldErr) {
        setError('email', { message: String(fieldErr) });
        toast.error(String(fieldErr));
        return;
      }
      const msg = getErrorMessage(error, 'Nie udało się wysłać linku. Spróbuj ponownie.');
      toast.error(String(msg));
      setError('root', { message: String(msg) });
    },
  });

  const onSubmit = (data: FormData) => {
    mutation.mutate(data.email.trim());
  };

  // Success screen
  if (submittedEmail) {
    return (
      <AuthShell title="Sprawdź swoją skrzynkę">
        <div className={auth.form}>
          <div className={auth.success} role="status" aria-live="polite">
            <CheckCircle2 aria-hidden="true" />
            <p>
              Jeśli istnieje konto z adresem <strong>{submittedEmail}</strong>, wysłaliśmy na ten adres
              link do ustawienia nowego hasła. Link wygaśnie po 24 godzinach.
            </p>
          </div>
          <p className="text-sm text-slate-600">Nie widzisz wiadomości? Sprawdź folder SPAM lub poczekaj kilka minut.</p>
          <div className={auth.actions}>
            <Link href="/logowanie" className={auth.submit}>
              <ArrowLeft className="w-4 h-4" />
              Wróć do logowania
            </Link>
            <button type="button" onClick={() => setSubmittedEmail(null)} className={auth.alt}>
              Spróbuj z innym adresem
            </button>
          </div>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Reset hasła" description="Podaj adres e-mail powiązany z kontem. Wyślemy na niego link do ustawienia nowego hasła.">
      <form onSubmit={handleSubmit(onSubmit)} className={auth.form}>
        {errors.root && (
          <div
            role="alert"
            className={auth.error}
          >
            <AlertCircle aria-hidden="true" />
            <p className="text-sm">{errors.root.message}</p>
          </div>
        )}

        <div>
          <label htmlFor="email" className={auth.label}>
            Adres e-mail
          </label>
          <div className="relative">
            <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-500" />
            <input
              type="email"
              id="email"
              autoComplete="email"
              placeholder="twoj@email.pl"
              {...register('email', {
                required: 'Email jest wymagany',
                pattern: {
                  value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
                  message: 'Niepoprawny format adresu email',
                },
              })}
              aria-invalid={!!errors.email}
              className={auth.input}
            />
          </div>
          {errors.email && (
            <p className="mt-2 text-sm text-rose-700">{errors.email.message}</p>
          )}
        </div>

        <button
          type="submit"
          disabled={mutation.isPending}
          className={auth.submit}
        >
          {mutation.isPending ? (
            <>
              <Loader2 className="w-5 h-5 animate-spin" />
              <span>Wysyłanie...</span>
            </>
          ) : (
            <>
              <Mail className="w-5 h-5" />
              <span>Wyślij link resetujący</span>
            </>
          )}
        </button>
      </form>

      <div className={auth.switch}>
        <Link
          href="/logowanie"
          className={auth.link}
        >
          <ArrowLeft className="w-4 h-4" />
          Wróć do logowania
        </Link>
      </div>
    </AuthShell>
  );
}
