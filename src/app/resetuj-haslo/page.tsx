'use client';

import { Suspense, useEffect, useState } from 'react';
import { authHref, orderReturn, rememberedRecovery, rememberRecovery } from '@/lib/auth/returnPath';
import Link from 'next/link';
import { AuthShell, AuthLoading, PasswordRequirements, auth } from '@/components/account/AuthShell';
import { useSearchParams, useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { useMutation } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import {
  KeyRound,
  Lock,
  Loader2,
  Eye,
  EyeOff,
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { authApi } from '@/lib/api/auth';
import { getErrorMessage } from '@/lib/api/client';

interface FormData {
  new_password: string;
  new_password_confirm: string;
}

function ResetPasswordConfirmInner() {
  const router = useRouter();
  const params = useSearchParams();
  const uid = params.get('uid') || '';
  const token = params.get('token') || '';

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [success, setSuccess] = useState(false);
  const [destination, setDestination] = useState('/');
  const login = authHref('/logowanie', destination);
  useEffect(() => {
    setDestination(rememberedRecovery());
  }, []);
  useEffect(() => {
    if (!success || destination !== '/') return;
    const timeout = setTimeout(() => router.replace('/logowanie?reset=success'), 3000);
    return () => clearTimeout(timeout);
  }, [success, destination, router]);

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
    setError,
  } = useForm<FormData>({
    defaultValues: { new_password: '', new_password_confirm: '' },
  });

  const password = watch('new_password');

  const validatePassword = (p: string) => ({
    length: (p || '').length >= 8,
    lowercase: /[a-z]/.test(p || ''),
    uppercase: /[A-Z]/.test(p || ''),
    number: /\d/.test(p || ''),
  });
  const passwordChecks = validatePassword(password);

  const mutation = useMutation({
    mutationFn: (data: { new_password: string }) =>
      authApi.confirmPasswordReset({ uid, token, new_password: data.new_password }),
    onSuccess: () => {
      setSuccess(true);
      toast.success('Hasło zostało zmienione!');
      rememberRecovery('/');
    },
    onError: (error: any) => {
      const data = error?.response?.data;

      // map backend per-field errors
      let mapped = false;
      if (data && typeof data === 'object' && !Array.isArray(data)) {
        if (data.new_password) {
          const msg = Array.isArray(data.new_password) ? data.new_password.join(' ') : String(data.new_password);
          setError('new_password', { message: msg });
          mapped = true;
        }
        if (data.token || data.uid) {
          const msg = 'Link resetujący jest nieprawidłowy lub wygasł. Poproś o nowy link.';
          setError('root', { message: msg });
          toast.error(msg);
          mapped = true;
        }
      }

      if (!mapped) {
        const msg = getErrorMessage(error, 'Nie udało się zmienić hasła. Spróbuj ponownie.');
        setError('root', { message: String(msg) });
        toast.error(String(msg));
      }
    },
  });

  // No uid/token => invalid link
  if (!uid || !token) {
    return (
      <AuthShell title="Nieprawidłowy link">
        <div className={auth.form}>
          <div className={auth.error} role="alert">
            <AlertCircle aria-hidden="true" />
            <p>Link do resetowania hasła jest nieprawidłowy lub niekompletny. Poproś o nowy link.</p>
          </div>
          <Link href={authHref('/reset-hasla', destination)} className={auth.submit}>
            <KeyRound className="w-5 h-5" />
            Poproś o nowy link
          </Link>
        </div>
      </AuthShell>
    );
  }

  if (success) {
    return (
      <AuthShell title="Hasło zmienione!">
        <div className={auth.form}>
          <div className={auth.success} role="status" aria-live="polite">
            <CheckCircle2 aria-hidden="true" />
            <p>{destination === '/' ? 'Twoje hasło zostało zmienione. Za chwilę przejdziesz do strony logowania.'
              : orderReturn(destination) ? 'Zaloguj się na konto użyte do zakupu. Sprawdzimy stan zamówienia bez ponawiania płatności.'
              : destination === '/moje-bilety' ? 'Zaloguj się na konto użyte do zakupu. Możesz też wrócić do karty, z której wysłano prośbę o zmianę hasła.'
              : 'Zaloguj się nowym hasłem, aby kontynuować.'}</p>
          </div>
          <Link href={login} className={auth.submit}>
            <ArrowLeft className="w-4 h-4" />
            {orderReturn(destination) ? 'Wróć do zamówienia' : destination === '/moje-bilety' ? 'Wróć do moich biletów' : 'Przejdź do logowania'}
          </Link>
        </div>
      </AuthShell>
    );
  }

  const onSubmit = (data: FormData) => {
    if (data.new_password !== data.new_password_confirm) {
      setError('new_password_confirm', { message: 'Hasła nie są identyczne' });
      return;
    }
    if (!Object.values(passwordChecks).every(Boolean)) {
      setError('new_password', { message: 'Hasło nie spełnia wymagań bezpieczeństwa' });
      return;
    }
    mutation.mutate({ new_password: data.new_password });
  };

  return (
    <AuthShell title="Ustaw nowe hasło" description="Wpisz nowe hasło, którym będziesz logować się do konta.">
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

        {/* Password */}
        <div>
          <label htmlFor="new_password" className={auth.label}>
            Nowe hasło
          </label>
          <div className="relative">
            <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-500" />
            <input
              type={showPassword ? 'text' : 'password'}
              id="new_password"
              autoComplete="new-password"
              placeholder="••••••••"
              {...register('new_password', { required: 'Hasło jest wymagane' })}
              aria-invalid={!!errors.new_password}
              className={auth.input}
            />
            <button
              type="button"
              onClick={() => setShowPassword((s) => !s)}
              className={auth.toggle}
              aria-label={showPassword ? 'Ukryj hasło' : 'Pokaż hasło'}
            >
              {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
            </button>
          </div>
          {errors.new_password && (
            <p className="mt-2 text-sm text-rose-700">{errors.new_password.message}</p>
          )}
          {password && (
            <PasswordRequirements checks={passwordChecks} />
          )}
        </div>

        {/* Confirm Password */}
        <div>
          <label htmlFor="new_password_confirm" className={auth.label}>
            Powtórz nowe hasło
          </label>
          <div className="relative">
            <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-500" />
            <input
              type={showConfirmPassword ? 'text' : 'password'}
              id="new_password_confirm"
              autoComplete="new-password"
              placeholder="••••••••"
              {...register('new_password_confirm', {
                required: 'Potwierdzenie hasła jest wymagane',
                validate: (v) => v === password || 'Hasła nie są identyczne',
              })}
              aria-invalid={!!errors.new_password_confirm}
              className={auth.input}
            />
            <button
              type="button"
              onClick={() => setShowConfirmPassword((s) => !s)}
              className={auth.toggle}
              aria-label={showConfirmPassword ? 'Ukryj hasło' : 'Pokaż hasło'}
            >
              {showConfirmPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
            </button>
          </div>
          {errors.new_password_confirm && (
            <p className="mt-2 text-sm text-rose-700">{errors.new_password_confirm.message}</p>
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
              <span>Zapisywanie...</span>
            </>
          ) : (
            <>
              <KeyRound className="w-5 h-5" />
              <span>Zmień hasło</span>
            </>
          )}
        </button>
      </form>

      <div className={auth.switch}>
        <Link
          href={login}
          className={auth.link}
        >
          <ArrowLeft className="w-4 h-4" />
          Wróć do logowania
        </Link>
      </div>
    </AuthShell>
  );
}

export default function ResetPasswordConfirmPage() {
  return (
    <Suspense fallback={<AuthLoading />}>
      <ResetPasswordConfirmInner />
    </Suspense>
  );
}
