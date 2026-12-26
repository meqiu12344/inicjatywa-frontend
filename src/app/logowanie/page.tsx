'use client';

import { Suspense, useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import { AuthShell, AuthLoading, auth } from '@/components/account/AuthShell';
import { useRouter, useSearchParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { Eye, EyeOff, Mail, Lock, LogIn, Loader2, AlertCircle, CheckCircle2, MailWarning } from 'lucide-react';
import ReCAPTCHA from 'react-google-recaptcha';
import { useAuth } from '@/hooks/useAuth';
import { isAxiosError } from 'axios';
import { currentSession } from '@/hooks/useEmailVerification';
import { authApi } from '@/lib/api/auth';
import { activationDestination, authHref, authReturnPath, isPaymentReturn, organizerIntent, recoveryDestination, rememberActivation } from '@/lib/auth/returnPath';
import { getErrorMessage } from '@/lib/api/client';
import toast from 'react-hot-toast';

interface LoginFormData {
  email: string;
  password: string;
}

/** Pull a human-friendly message out of any DRF/axios error shape */
function extractErrorMessage(error: unknown): string {
  return getErrorMessage(error, 'Nie udało się zalogować. Spróbuj ponownie.');
}

function ExpiredVerification({ owner, email, verified, destination }: {
  owner: number;
  email: string;
  verified: boolean;
  destination: string;
}) {
  const [state, setState] = useState<'ready' | 'sending' | 'sent' | 'error' | 'limited'>('ready');

  async function resend() {
    if (!currentSession(owner)) return setState('error');
    setState('sending');
    try {
      await authApi.resendVerification();
      if (currentSession(owner)) setState('sent');
    } catch (error) {
      setState(isAxiosError(error) && error.response?.status === 429 ? 'limited' : 'error');
    }
  }

  return (
    <AuthShell variant="login" title={verified ? 'Adres e-mail jest już potwierdzony' : 'Link weryfikacyjny wygasł'}>
      <div className={auth.form}>
        <p className="break-words">
          Adres zalogowanego konta to <strong>{email}</strong>. Jeśli wiadomość dotyczy innego konta,
          wyloguj się i otwórz link ponownie.
        </p>
        {!verified && (state === 'sent' ? (
          <p role="status" className={auth.success}>Sprawdź pocztę i folder Spam. Otwórz link z najnowszej wiadomości.</p>
        ) : (
          <>
            {state === 'limited' && <p role="alert" className={auth.warning}>Osiągnięto limit wysyłek. Spróbuj ponownie później.</p>}
            {state === 'error' && <p role="alert" className={auth.error}>Nie udało się wysłać linku. Spróbuj ponownie.</p>}
            <button type="button" className={auth.submit} disabled={state === 'sending' || state === 'limited'} onClick={resend}>
              {state === 'sending' ? 'Wysyłanie…' : 'Wyślij nowy link'}
            </button>
          </>
        ))}
        <Link className={auth.alt} href={destination === '/' ? '/profil' : destination}>
          {destination === '/' ? 'Przejdź do profilu' : 'Kontynuuj'}
        </Link>
      </div>
    </AuthShell>
  );
}

function LoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, profile, login, isLoggingIn, isAuthenticated, isLoading } = useAuth();
  const recaptchaSiteKey = process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY;
  const isRecaptchaEnabled = Boolean(recaptchaSiteKey);

  const [showPassword, setShowPassword] = useState(false);
  const [recaptchaToken, setRecaptchaToken] = useState<string | null>(null);
  const [recaptchaError, setRecaptchaError] = useState<string | null>(null);
  const [emailNotVerified, setEmailNotVerified] = useState(false);
  const recaptchaRef = useRef<ReCAPTCHA | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors },
    setError,
    clearErrors,
  } = useForm<LoginFormData>({
    defaultValues: {
      email: '',
      password: '',
    },
  });

  const explicit = authReturnPath(searchParams);
  const verified = searchParams.get('verified');
  const registered = searchParams.get('registered');
  const reason = searchParams.get('reason');
  const [activation, setActivation] = useState<string | null>(null);
  const fromEmail = verified === 'success' && explicit === '/';
  const expired = verified === 'expired';
  const redirectUrl = fromEmail ? activation ?? '/' : explicit;
  const registrationHref = authHref('/rejestracja', redirectUrl);
  const isAddEventRedirect = organizerIntent(redirectUrl);

  useEffect(() => {
    if (fromEmail) setActivation(activationDestination());
  }, [fromEmail]);

  useEffect(() => {
    if (isAuthenticated && !isLoading && !expired && (!fromEmail || activation !== null)) {
      if (isAddEventRedirect) rememberActivation('/');
      router.replace(redirectUrl);
    }
  }, [isAuthenticated, isLoading, router, redirectUrl, fromEmail, activation, isAddEventRedirect, expired]);

  // Show toast for email verification & registration status (only once per arrival)
  useEffect(() => {
    if (verified === 'success' && !isAuthenticated) {
      toast.success('Twój adres e-mail został zweryfikowany! Możesz się teraz zalogować.');
    } else if (verified === 'failed') {
      toast.error('Link weryfikacyjny jest nieprawidłowy lub został już użyty.');
    }
    if (registered === 'true') {
      toast.success('Konto utworzone! Sprawdź swoją skrzynkę e-mail, aby je aktywować.', { duration: 6000 });
    }
    if (reason === 'session-expired') {
      toast('Sesja wygasła. Zaloguj się ponownie.', { icon: '🔒' });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const resetRecaptcha = () => {
    try {
      recaptchaRef.current?.reset();
    } catch {
      /* ignore */
    }
    setRecaptchaToken(null);
  };

  const onRecaptchaChange = useCallback((token: string | null) => {
    setRecaptchaToken(token);
    if (token) setRecaptchaError(null);
  }, []);

  const onRecaptchaExpired = useCallback(() => {
    setRecaptchaToken(null);
  }, []);

  const onSubmit = (data: LoginFormData) => {
    // Clear previous errors
    clearErrors();
    setEmailNotVerified(false);

    // Validate reCAPTCHA
    if (isRecaptchaEnabled && !recaptchaToken) {
      setRecaptchaError('Proszę potwierdzić, że nie jesteś robotem');
      return;
    }

    login(
      { ...data },
      {
        onError: (error: any) => {
          const status = error?.response?.status;
          const message = extractErrorMessage(error);

          // Reset reCAPTCHA after any failed attempt
          if (isRecaptchaEnabled) resetRecaptcha();

          // 403 - email not verified
          if (status === 403) {
            setEmailNotVerified(true);
            setError('root', { message });
            toast.error('Konto nie zostało jeszcze zweryfikowane.');
            return;
          }

          // 401 - bad credentials
          if (status === 401) {
            setError('root', { message: message || 'Nieprawidłowy email lub hasło.' });
            toast.error('Nieprawidłowy email lub hasło.');
            return;
          }

          // Generic / 500
          setError('root', { message });
          toast.error(message);
        },
      }
    );
  };

  // Show loading state while checking authentication
  if (isLoading) {
    return <AuthLoading />;
  }

  if (expired && isAuthenticated && user) {
    return <ExpiredVerification key={user.id} owner={user.id} email={user.email}
      verified={profile?.email_verified === true} destination={redirectUrl} />;
  }

  if (isAuthenticated) {
    return null;
  }

  return (
    <AuthShell
      variant="login"
      title={isAddEventRedirect ? 'Zaloguj się, aby dodać wydarzenie' : 'Zaloguj się'}
      description={isPaymentReturn(redirectUrl)
        ? 'Zaloguj się na konto użyte do zakupu. Sprawdzimy status płatności bez ponawiania zamówienia.'
        : isAddEventRedirect
          ? 'Wydarzenia dodają zatwierdzeni organizatorzy. Po zalogowaniu otworzymy formularz wydarzenia, wniosek lub jego status.'
          : 'Witaj ponownie! Zaloguj się do swojego konta.'}
    >
      {isAddEventRedirect && !expired && (
        <nav className="mb-5 grid gap-2 sm:grid-cols-2" aria-label="Konto organizatora">
          <button type="button" className={auth.submit} aria-current="page"
            onClick={() => document.getElementById('email')?.focus()}>
            Mam już konto
          </button>
          <Link href={registrationHref} className={auth.alt}>Chcę zgłosić organizację</Link>
        </nav>
      )}
      <form onSubmit={handleSubmit(onSubmit)} className={auth.form} noValidate>
        {/* Verification Status banners */}
        {verified === 'success' && (
          <div role="status" className={auth.success}>
            <CheckCircle2 aria-hidden="true" />
            <p className="text-sm">
              Twój adres e-mail został zweryfikowany! Możesz się teraz zalogować.
            </p>
          </div>
        )}
        {expired && (
          <div role="status" className={auth.warning}>
            <AlertCircle aria-hidden="true" />
            <p className="text-sm">
              Link weryfikacyjny wygasł. Zaloguj się na istniejące konto, aby wysłać nowy link na swój adres e-mail.
            </p>
          </div>
        )}
        {verified === 'failed' && (
          <div role="alert" className={auth.error}>
            <AlertCircle aria-hidden="true" />
            <p className="text-sm">
              Link weryfikacyjny jest nieprawidłowy lub został już użyty.
            </p>
          </div>
        )}
        {registered === 'true' && (
          <div role="status" className={auth.info}>
            <MailWarning aria-hidden="true" />
            <div className="text-sm">
              <p className="font-semibold mb-1">Konto utworzone pomyślnie!</p>
              <p>
                Wysłaliśmy link aktywacyjny na Twój adres e-mail. Sprawdź skrzynkę (oraz folder
                Spam), aby aktywować konto.
              </p>
              {redirectUrl !== '/' && <p>Po aktywacji wróć do tej karty, aby kontynuować.</p>}
            </div>
          </div>
        )}

        {/* Email-not-verified specific banner (after attempted login) */}
        {emailNotVerified && (
          <div role="alert" aria-live="polite" className={auth.warning}>
            <MailWarning aria-hidden="true" />
            <div className="text-sm">
              <p className="font-semibold mb-1">Adres e-mail nie został potwierdzony</p>
              <p>
                Sprawdź swoją skrzynkę pocztową (i folder Spam) i kliknij link aktywacyjny,
                który wysłaliśmy podczas rejestracji.
              </p>
            </div>
          </div>
        )}

        {/* Global Error (only shown when not the email-verification case) */}
        {errors.root && !emailNotVerified && (
          <div role="alert" aria-live="polite" className={auth.error}>
            <AlertCircle aria-hidden="true" />
            <p className="text-sm">{errors.root.message}</p>
          </div>
        )}

        {/* Email/Username Field */}
        <div>
          <label htmlFor="email" className={auth.label}>
            E-mail lub nazwa użytkownika
          </label>
          <div className="relative">
            <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-500" />
            <input
              type="text"
              id="email"
              autoComplete="username"
              placeholder="np. jan_kowalski"
              aria-invalid={!!errors.email}
              {...register('email', {
                required: 'Podaj email lub nazwę użytkownika',
              })}
              className={auth.input}
            />
          </div>
          {errors.email && (
            <p role="alert" className="mt-2 text-sm text-rose-700">{errors.email.message}</p>
          )}
        </div>

        {/* Password Field */}
        <div>
          <label htmlFor="password" className={auth.label}>
            Hasło
          </label>
          <div className="relative">
            <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-500" />
            <input
              type={showPassword ? 'text' : 'password'}
              id="password"
              autoComplete="current-password"
              placeholder="••••••••"
              aria-invalid={!!errors.password}
              {...register('password', {
                required: 'Podaj hasło',
                minLength: {
                  value: 6,
                  message: 'Hasło musi mieć co najmniej 6 znaków',
                },
              })}
              className={auth.input}
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className={auth.toggle}
              aria-label={showPassword ? 'Ukryj hasło' : 'Pokaż hasło'}
            >
              {showPassword ? (
                <EyeOff className="w-5 h-5" />
              ) : (
                <Eye className="w-5 h-5" />
              )}
            </button>
          </div>
          {errors.password && (
            <p role="alert" className="mt-2 text-sm text-rose-700">{errors.password.message}</p>
          )}
        </div>

        {/* Forgot Password Link */}
        <div className="flex justify-end">
          <Link
            href={authHref('/reset-hasla', recoveryDestination(redirectUrl))}
            className={auth.link}
          >
            Zapomniałeś hasła?
          </Link>
        </div>

        {/* reCAPTCHA */}
        {isRecaptchaEnabled && (
          <div className={auth.captcha}>
            <ReCAPTCHA
              ref={recaptchaRef}
              sitekey={recaptchaSiteKey as string}
              onChange={onRecaptchaChange}
              onExpired={onRecaptchaExpired}
              theme="light"
            />
            {recaptchaError && (
              <p role="alert" className="mt-2 text-sm text-rose-700">{recaptchaError}</p>
            )}
          </div>
        )}

        {/* Submit Button */}
        <button
          type="submit"
          disabled={isLoggingIn}
          className={auth.submit}
        >
          {isLoggingIn ? (
            <>
              <Loader2 className="w-5 h-5 animate-spin" />
              <span>Logowanie...</span>
            </>
          ) : (
            <>
              <LogIn className="w-5 h-5" />
              <span>Zaloguj się</span>
            </>
          )}
        </button>
      </form>
      {!expired && (
        <div className={auth.switch}>
          Nie masz konta?{' '}
          <Link href={registrationHref} className={auth.link}>
            Stwórz je teraz
          </Link>
        </div>
      )}
    </AuthShell>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<AuthLoading />}>
      <LoginContent />
    </Suspense>
  );
}
