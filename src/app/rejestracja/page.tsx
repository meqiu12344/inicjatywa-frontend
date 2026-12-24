'use client';

import { Suspense, useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { AuthShell, AuthLoading, PasswordRequirements, auth } from '@/components/account/AuthShell';
import { useRouter, useSearchParams } from 'next/navigation';
import { useForm, Controller } from 'react-hook-form';
import {
  Eye,
  EyeOff,
  Mail,
  Lock,
  User,
  UserPlus,
  Loader2,
  Phone,
  Building2,
  Globe,
  FileText,
  Upload,
  X,
  AlertCircle,
} from 'lucide-react';
import ReCAPTCHA from 'react-google-recaptcha';
import { useAuth } from '@/hooks/useAuth';
import { authHref, authReturnPath, isPaymentReturn, organizerIntent, rememberActivation } from '@/lib/auth/returnPath';
import toast from 'react-hot-toast';

/** Map fields between backend (snake_case from DRF) and our form */
const FIELD_MAP: Record<string, keyof RegisterFormData | 'root'> = {
  email: 'email',
  username: 'username',
  password: 'password',
  password_confirm: 'password_confirm',
  first_name: 'first_name',
  last_name: 'last_name',
  phone_number: 'phone_number',
  organization_name: 'organization_name',
  organization_id: 'organization_nip',
  official_website: 'organization_website',
  description: 'organization_description',
  motivation: 'organizer_motivation',
};

const LOGO_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];

function joinErr(val: any): string {
  if (Array.isArray(val)) return val.map(String).join(' ');
  if (typeof val === 'string') return val;
  return '';
}

interface RegisterFormData {
  first_name: string;
  last_name: string;
  username: string;
  email: string;
  phone_number: string;
  password: string;
  password_confirm: string;
  want_organizer_role: boolean;
  organization_name: string;
  organization_nip: string;
  organization_website: string;
  organization_description: string;
  organizer_motivation: string;
}

export default function RegisterPage() {
  return (
    <Suspense fallback={<AuthLoading />}>
      <RegisterContent />
    </Suspense>
  );
}

function RegisterContent() {
  const router = useRouter();
  const { register: registerUser, isRegistering, isAuthenticated, isLoading } = useAuth();
  const recaptchaSiteKey = process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY;
  const isRecaptchaEnabled = Boolean(recaptchaSiteKey);

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [recaptchaToken, setRecaptchaToken] = useState<string | null>(null);
  const [recaptchaError, setRecaptchaError] = useState<string | null>(null);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [logoError, setLogoError] = useState<string | null>(null);
  const redirectUrl = authReturnPath(useSearchParams());
  const isAddEventRedirect = organizerIntent(redirectUrl);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const recaptchaRef = useRef<ReCAPTCHA | null>(null);

  const resetRecaptcha = () => {
    try {
      recaptchaRef.current?.reset();
    } catch {
      /* ignore */
    }
    setRecaptchaToken(null);
  };

  const {
    register,
    handleSubmit,
    control,
    watch,
    formState: { errors },
    setError,
    setValue,
  } = useForm<RegisterFormData>({
    defaultValues: {
      first_name: '',
      last_name: '',
      username: '',
      email: '',
      phone_number: '',
      password: '',
      password_confirm: '',
      want_organizer_role: isAddEventRedirect,
      organization_name: '',
      organization_nip: '',
      organization_website: '',
      organization_description: '',
      organizer_motivation: '',
    },
  });

  const wantOrganizerRole = watch('want_organizer_role');
  const password = watch('password');

  // Redirect if already logged in
  useEffect(() => {
    if (isAuthenticated && !isLoading) {
      router.replace(redirectUrl);
    }
  }, [isAuthenticated, isLoading, router, redirectUrl]);

  const onRecaptchaChange = useCallback((token: string | null) => {
    setRecaptchaToken(token);
    if (token) {
      setRecaptchaError(null);
    }
  }, []);

  const onRecaptchaExpired = useCallback(() => {
    setRecaptchaToken(null);
  }, []);

  const validatePassword = (password: string) => {
    return {
      length: password.length >= 8,
      lowercase: /[a-z]/.test(password),
      uppercase: /[A-Z]/.test(password),
      number: /\d/.test(password),
    };
  };

  const passwordChecks = validatePassword(password || '');

  const handleLogoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setLogoError(null);

    if (!file) {
      setLogoFile(null);
      setLogoPreview(null);
      return;
    }

    // Validate file type (backend opens the logo with Pillow — SVG/HEIC are rejected there)
    if (!LOGO_TYPES.includes(file.type)) {
      setLogoError('Dozwolone są tylko pliki JPG, PNG, GIF lub WebP');
      return;
    }

    // Validate file size (max 5MB)
    if (file.size > 5 * 1024 * 1024) {
      setLogoError('Maksymalny rozmiar pliku to 5MB');
      return;
    }

    setLogoFile(file);

    // Create preview
    const reader = new FileReader();
    reader.onloadend = () => {
      setLogoPreview(reader.result as string);
    };
    reader.readAsDataURL(file);
  };

  const removeLogo = () => {
    setLogoFile(null);
    setLogoPreview(null);
    setLogoError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const onSubmit = (data: RegisterFormData) => {
    // Validate reCAPTCHA
    if (isRecaptchaEnabled && !recaptchaToken) {
      setRecaptchaError('Proszę potwierdzić, że nie jesteś robotem');
      return;
    }

    // Validate password requirements
    if (!Object.values(passwordChecks).every(Boolean)) {
      setError('password', { message: 'Hasło nie spełnia wymagań bezpieczeństwa' });
      return;
    }

    // Validate organizer fields if checkbox is checked
    if (data.want_organizer_role) {
      if (!data.organization_name) {
        setError('organization_name', { message: 'Nazwa organizacji jest wymagana' });
        return;
      }
      if (!data.organization_description) {
        setError('organization_description', { message: 'Opis działalności jest wymagany' });
        return;
      }
      if (!data.organizer_motivation) {
        setError('organizer_motivation', { message: 'Uzasadnienie jest wymagane' });
        return;
      }
    }

    // Prepare registration data (map frontend keys to backend keys)
    const baseData: Record<string, any> = {
      email: data.email,
      username: data.username,
      password: data.password,
      password_confirm: data.password_confirm,
      first_name: data.first_name,
      last_name: data.last_name,
      phone_number: data.phone_number,
      want_organizer_role: data.want_organizer_role,
    };

    if (isRecaptchaEnabled && recaptchaToken) {
      baseData.recaptcha_token = recaptchaToken;
    }

    // Map organizer fields to backend-expected keys
    if (data.want_organizer_role) {
      baseData.organization_name = data.organization_name;
      // backend expects `organization_id` rather than `organization_nip`
      baseData.organization_id = data.organization_nip;
      // backend expects `official_website`
      baseData.official_website = data.organization_website;
      // backend expects `description` and `motivation`
      baseData.description = data.organization_description;
      baseData.motivation = data.organizer_motivation;
    }

    // If there's a logo file, use FormData for multipart upload
    let payload: any = baseData;
    let config: any = undefined;
    if (logoFile) {
      const form = new FormData();
      Object.entries(baseData).forEach(([key, value]) => {
        if (value === undefined || value === null) return;
        // Booleans should be sent as strings for multipart/form-data
        if (typeof value === 'boolean') {
          form.append(key, value ? 'true' : 'false');
        } else {
          form.append(key, String(value));
        }
      });
      form.append('organization_logo', logoFile);
      payload = form;
      // apiClient defaults to application/json, which makes axios serialize FormData
      // to JSON (the file becomes {} and the backend answers 400). Asking for
      // multipart lets axios hand the FormData to the browser, which adds the boundary.
      config = { headers: { 'Content-Type': 'multipart/form-data' } };
    }

    registerUser(payload, {
      onSuccess: () => {
        rememberActivation(redirectUrl);
        router.replace(authHref('/logowanie', redirectUrl, true));
      },
      onError: (error: any) => {
        if (isRecaptchaEnabled) resetRecaptcha();
        const data = error?.response?.data;
        let mappedAny = false;
        // Messages without a matching form field (non_field_errors, detail, unknown keys)
        // go to the global alert — never fall back to axios' "Request failed with status code …".
        const generalMessages: string[] = [];

        if (data && typeof data === 'object' && !Array.isArray(data)) {
          for (const [backendField, val] of Object.entries(data)) {
            const msg = joinErr(val);
            if (!msg) continue;
            if (backendField === 'organization_logo') {
              setLogoError(msg);
              mappedAny = true;
            } else if (backendField === 'recaptcha_token') {
              setRecaptchaError(msg);
              mappedAny = true;
            } else if (FIELD_MAP[backendField] && FIELD_MAP[backendField] !== 'root') {
              setError(FIELD_MAP[backendField] as any, { message: msg });
              mappedAny = true;
            } else {
              generalMessages.push(msg);
            }
          }
        }

        if (generalMessages.length) {
          setError('root', { message: generalMessages.join(' ') });
        }

        if (mappedAny) {
          toast.error('Sprawdź formularz i popraw oznaczone pola.');
        } else {
          const fallback = generalMessages.length
            ? generalMessages.join(' ')
            : error?.response
              ? 'Nie udało się utworzyć konta. Spróbuj ponownie za chwilę.'
              : 'Brak połączenia z serwerem. Sprawdź połączenie z internetem i spróbuj ponownie.';
          setError('root', { message: fallback });
          toast.error(fallback);
        }
      },
    }, config);
  };

  // Show loading state while checking authentication
  if (isLoading) {
    return <AuthLoading />;
  }

  // Don't render form if authenticated (will redirect)
  if (isAuthenticated) {
    return null;
  }

  const organizerChoice = (
    <Controller
      name="want_organizer_role"
      control={control}
      render={({ field }) => (
        <label className={auth.choice}>
          <input
            id="organizer-choice" type="checkbox"
            checked={field.value}
            onChange={field.onChange}
          />
          <span>Chcę zostać organizatorem i dodawać wydarzenia</span>
        </label>
      )}
    />
  );

  return (
    <AuthShell
      variant="register"
      title={isAddEventRedirect ? 'Stwórz konto, aby dodać wydarzenie' : 'Stwórz konto'}
      description={isPaymentReturn(redirectUrl)
        ? 'Zakup jest przypisany do konta, na którym złożono zamówienie. Aby go sprawdzić, zaloguj się na tamto konto.'
        : isAddEventRedirect
          ? 'Dodawanie wydarzeń wymaga zatwierdzenia organizatora przez IK. Załóż konto i zgłoś organizację w tym samym formularzu.'
          : 'Dołącz do nas i odkrywaj wydarzenia katolickie.'}
    >
      {isAddEventRedirect && (
        <nav className="mb-5 grid gap-2 sm:grid-cols-2" aria-label="Konto organizatora">
          <Link href={authHref('/logowanie', redirectUrl)} className={auth.alt}>Mam już konto</Link>
          <button type="button" className={auth.submit} aria-current="page"
            onClick={() => {
              setValue('want_organizer_role', true);
              document.getElementById('organizer-choice')?.focus();
            }}>
            Chcę zgłosić organizację
          </button>
        </nav>
      )}
      <form onSubmit={handleSubmit(onSubmit)} className={auth.form}>
        {isAddEventRedirect && organizerChoice}
        {/* Global Error */}
        {errors.root && (
          <div className={auth.error}>
            <p className="text-sm">{errors.root.message}</p>
          </div>
        )}

        {/* Name row */}
        <div className={auth.pair}>
          <div>
            <label htmlFor="first_name" className={auth.label}>
              Imię
            </label>
            <div className="relative">
              <User className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-500" />
              <input
                type="text"
                id="first_name"
                placeholder="Jan"
                {...register('first_name')}
                aria-invalid={!!errors.first_name}
                className={auth.input}
              />
            </div>
            <FieldError message={errors.first_name?.message} />
          </div>
          <div>
            <label htmlFor="last_name" className={auth.label}>
              Nazwisko
            </label>
            <div className="relative">
              <User className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-500" />
              <input
                type="text"
                id="last_name"
                placeholder="Kowalski"
                {...register('last_name')}
                aria-invalid={!!errors.last_name}
                className={auth.input}
              />
            </div>
            <FieldError message={errors.last_name?.message} />
          </div>
        </div>

        <div className={auth.pair}>
          {/* Username */}
          <div>
            <label htmlFor="username" className={auth.label}>
              Nazwa użytkownika *
            </label>
            <div className="relative">
              <User className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-500" />
              <input
                type="text"
                id="username"
                placeholder="jan_kowalski"
                {...register('username', {
                  required: 'Nazwa użytkownika jest wymagana',
                  minLength: {
                    value: 3,
                    message: 'Nazwa użytkownika musi mieć co najmniej 3 znaki',
                  },
                })}
                aria-invalid={!!errors.username}
                className={auth.input}
              />
            </div>
            {errors.username && (
              <p className="mt-2 text-sm text-rose-700">{errors.username.message}</p>
            )}
          </div>

          {/* Email */}
          <div>
            <label htmlFor="email" className={auth.label}>
              Adres e-mail *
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
        </div>

        {/* Phone */}
        <div>
          <label htmlFor="phone_number" className={auth.label}>
            Telefon kontaktowy
          </label>
          <div className="relative">
            <Phone className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-500" />
            <input
              type="tel"
              id="phone_number"
              autoComplete="tel"
              placeholder="+48 123 456 789"
              {...register('phone_number')}
              aria-invalid={!!errors.phone_number}
              className={auth.input}
            />
          </div>
          <FieldError message={errors.phone_number?.message} />
        </div>

        <div className={auth.pair}>
          {/* Password */}
          <div>
            <label htmlFor="password" className={auth.label}>
              Hasło *
            </label>
            <div className="relative">
              <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-500" />
              <input
                type={showPassword ? 'text' : 'password'}
                id="password"
                autoComplete="new-password"
                placeholder="••••••••"
                {...register('password', {
                  required: 'Hasło jest wymagane',
                })}
                aria-invalid={!!errors.password}
                className={auth.input}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className={auth.toggle}
                aria-label={showPassword ? 'Ukryj hasło' : 'Pokaż hasło'}
              >
                {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
              </button>
            </div>
            {errors.password && (
              <p className="mt-2 text-sm text-rose-700">{errors.password.message}</p>
            )}

            {/* Password requirements */}
            {password && (
              <PasswordRequirements checks={passwordChecks} />
            )}
          </div>

          {/* Confirm Password */}
          <div>
            <label htmlFor="password_confirm" className={auth.label}>
              Powtórz hasło *
            </label>
            <div className="relative">
              <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-500" />
              <input
                type={showConfirmPassword ? 'text' : 'password'}
                id="password_confirm"
                autoComplete="new-password"
                placeholder="••••••••"
                {...register('password_confirm', {
                  required: 'Potwierdzenie hasła jest wymagane',
                  validate: (value) => value === password || 'Hasła nie są identyczne',
                })}
                aria-invalid={!!errors.password_confirm}
                className={auth.input}
              />
              <button
                type="button"
                onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                className={auth.toggle}
                aria-label={showConfirmPassword ? 'Ukryj hasło' : 'Pokaż hasło'}
              >
                {showConfirmPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
              </button>
            </div>
            {errors.password_confirm && (
              <p className="mt-2 text-sm text-rose-700">{errors.password_confirm.message}</p>
            )}
          </div>
        </div>

        {!isAddEventRedirect && organizerChoice}

        {/* Organizer Fields - Conditionally Rendered */}
        {wantOrganizerRole && (
          <div className={auth.form}>
            <h3 className="text-lg font-semibold">
              Dodatkowe informacje o organizatorze
            </h3>

            {/* Organization Name */}
            <div>
              <label htmlFor="organization_name" className={auth.label}>
                Nazwa organizacji *
              </label>
              <div className="relative">
                <Building2 className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-500" />
                <input
                  type="text"
                  id="organization_name"
                  placeholder="Parafia św. Jana"
                  {...register('organization_name')}
                  aria-invalid={!!errors.organization_name}
                  className={auth.input}
                />
              </div>
              {errors.organization_name && (
                <p className="mt-2 text-sm text-rose-700">{errors.organization_name.message}</p>
              )}
            </div>

            {/* Logo Upload */}
            <div>
              <label className={auth.label} htmlFor="logo-upload">
                Logo organizacji
              </label>
              <div className="flex items-start gap-4">
                {/* Preview */}
                {logoPreview ? (
                  <div className="relative w-20 h-20 rounded-xl overflow-hidden bg-sky-50 flex-shrink-0">
                    <Image
                      src={logoPreview}
                      alt="Podgląd logo organizacji"
                      fill
                      className="object-cover"
                    />
                    <button
                      type="button"
                      onClick={removeLogo}
                      aria-label="Usuń logo"
                      className="absolute top-1 right-1 w-7 h-7 bg-red-600 rounded-full flex items-center justify-center hover:bg-red-700 transition-colors"
                    >
                      <X className="w-4 h-4 text-white" />
                    </button>
                  </div>
                ) : (
                  <div className="w-20 h-20 rounded-xl bg-sky-50 border border-slate-200 flex items-center justify-center flex-shrink-0">
                    <Building2 className="w-8 h-8 text-slate-600" />
                  </div>
                )}

                {/* Upload Button */}
                <div className={auth.upload}>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept={LOGO_TYPES.join(',')}
                    onChange={handleLogoChange}
                    className="sr-only"
                    id="logo-upload"
                  />
                  <label
                    htmlFor="logo-upload"
                    className={auth.alt}
                  >
                    <Upload className="w-5 h-5" />
                    <span>Wybierz plik</span>
                  </label>
                  <p className="mt-2 text-xs text-slate-500">
                    JPG, PNG, GIF lub WebP. Maks. 5 MB.
                  </p>
                  {logoError && (
                    <p className="mt-2 text-sm text-rose-700">{logoError}</p>
                  )}
                </div>
              </div>
            </div>

            {/* NIP/KRS */}
            <div>
              <label htmlFor="organization_nip" className={auth.label}>
                Numer identyfikacyjny (NIP/KRS)
                <span className="text-slate-500 font-normal ml-2">opcjonalne</span>
              </label>
              <div className="relative">
                <FileText className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-500" />
                <input
                  type="text"
                  id="organization_nip"
                  placeholder="1234567890"
                  {...register('organization_nip')}
                  aria-invalid={!!errors.organization_nip}
                  className={auth.input}
                />
              </div>
              <FieldError message={errors.organization_nip?.message} />
            </div>

            {/* Website */}
            <div>
              <label htmlFor="organization_website" className={auth.label}>
                Strona internetowa
                <span className="text-slate-500 font-normal ml-2">opcjonalne</span>
              </label>
              <div className="relative">
                <Globe className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-500" />
                <input
                  type="text" inputMode="url"
                  id="organization_website"
                  autoComplete="url"
                  placeholder="www.przyklad.pl"
                  {...register('organization_website')}
                  aria-invalid={!!errors.organization_website}
                  className={auth.input}
                />
              </div>
              <FieldError message={errors.organization_website?.message} />
            </div>

            {/* Organization Description */}
            <div>
              <label htmlFor="organization_description" className={auth.label}>
                Opis działalności organizacji *
              </label>
              <textarea
                id="organization_description"
                rows={3}
                placeholder="Opisz swoją organizację i jej działalność..."
                {...register('organization_description')}
                aria-invalid={!!errors.organization_description}
                className={auth.input}
              />
              {errors.organization_description && (
                <p className="mt-2 text-sm text-rose-700">{errors.organization_description.message}</p>
              )}
            </div>

            {/* Motivation */}
            <div>
              <label htmlFor="organizer_motivation" className={auth.label}>
                Dlaczego chcesz zostać organizatorem? *
              </label>
              <textarea
                id="organizer_motivation"
                rows={3}
                placeholder="Opisz, dlaczego chcesz zostać organizatorem wydarzeń..."
                {...register('organizer_motivation')}
                aria-invalid={!!errors.organizer_motivation}
                className={auth.input}
              />
              {errors.organizer_motivation && (
                <p className="mt-2 text-sm text-rose-700">{errors.organizer_motivation.message}</p>
              )}
            </div>
          </div>
        )}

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
              <p className="mt-2 text-sm text-rose-700">{recaptchaError}</p>
            )}
          </div>
        )}

        {/* Submit Button */}
        <button
          type="submit"
          disabled={isRegistering}
          className={auth.submit}
        >
          {isRegistering ? (
            <>
              <Loader2 className="w-5 h-5 animate-spin" />
              <span>Tworzenie konta...</span>
            </>
          ) : (
            <>
              <UserPlus className="w-5 h-5" />
              <span>Stwórz konto</span>
            </>
          )}
        </button>
      </form>

      <div className={auth.switch}>
        Masz już konto?{' '}
        <Link href={authHref('/logowanie', redirectUrl)} className={auth.link}>
          Zaloguj się
        </Link>
      </div>
    </AuthShell>
  );
}

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return <p className="mt-2 text-sm text-rose-700">{message}</p>;
}
