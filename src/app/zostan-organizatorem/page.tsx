'use client';

import { useState, useRef, ChangeEvent } from 'react';
import { useQuery, useMutation } from '@tanstack/react-query';
import Link from 'next/link';
import Image from 'next/image';
import {
  AlertCircle, ArrowLeft, BarChart3, Calendar, CheckCircle, Heart, Loader2,
  Send, Shield, Ticket, Upload, Users, X,
} from 'lucide-react';
import { LightPage, light, account } from '@/components/account/LightPage';
import { useAuth } from '@/hooks/useAuth';
import ImageCropper from '@/components/ImageCropper';
import { get, getErrorMessage, post } from '@/lib/api/client';
import toast from 'react-hot-toast';

interface OrganizerRequestCheck {
  has_pending: boolean;
  request?: {
    id: number;
    organization_name: string;
    status: string;
    created_at: string;
  };
}

interface OrganizerRequestForm {
  organization_name: string;
  organization_id: string;
  official_website: string;
  description: string;
  motivation: string;
  phone_number: string;
}

interface FormErrors {
  organization_name?: string;
  description?: string;
  motivation?: string;
  phone_number?: string;
  logo?: string;
}

const benefits = [
  {
    icon: Calendar,
    title: 'Publikuj wydarzenia',
    description: 'Twórz i publikuj wydarzenia katolickie, które dotrą do tysięcy wiernych w całej Polsce.'
  },
  {
    icon: Users,
    title: 'Zarządzaj uczestnikami',
    description: 'Pełna kontrola nad listą uczestników, eksport danych i komunikacja z zapisanymi osobami.'
  },
  {
    icon: Ticket,
    title: 'Sprzedawaj bilety',
    description: 'Zintegrowany system sprzedaży biletów z bezpiecznym procesowaniem płatności.'
  },
  {
    icon: BarChart3,
    title: 'Analizuj statystyki',
    description: 'Szczegółowe raporty i analityka pomagające w lepszym planowaniu wydarzeń.'
  },
  {
    icon: Shield,
    title: 'Weryfikowany profil',
    description: 'Oznaczenie zweryfikowanego organizatora buduje zaufanie wśród uczestników.'
  },
  {
    icon: Heart,
    title: 'Wsparcie społeczności',
    description: 'Dołącz do sieci organizatorów katolickich i wymieniaj się doświadczeniami.'
  }
];

const requirements = [
  'Zarejestrowane konto na platformie',
  'Nazwa organizacji lub wspólnoty',
  'Opis działalności związanej z Kościołem katolickim',
  'Uzasadnienie chęci zostania organizatorem'
];

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="flex items-start gap-1.5 text-sm text-[#a3203a]">
      <AlertCircle size={16} className="mt-0.5" aria-hidden /> {message}
    </p>
  );
}

export default function BecomeOrganizerPage() {
  const { profile, isAuthenticated, isLoading: authLoading } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [formData, setFormData] = useState<OrganizerRequestForm>({
    organization_name: '',
    organization_id: '',
    official_website: '',
    description: '',
    motivation: '',
    phone_number: '',
  });

  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [logoCropSrc, setLogoCropSrc] = useState<string | null>(null);
  const [logoCropName, setLogoCropName] = useState<string>('organization-logo.jpg');
  const [errors, setErrors] = useState<FormErrors>({});
  const [isSubmitted, setIsSubmitted] = useState(false);

  const { data: requestCheck, isLoading: checkLoading } = useQuery({
    queryKey: ['organizer-request-check'],
    queryFn: () => get<OrganizerRequestCheck>('/auth/organizer-request/'),
    enabled: isAuthenticated && !authLoading,
  });

  const submitMutation = useMutation({
    mutationFn: async (data: FormData) => {
      return post('/auth/organizer-request/', data, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      });
    },
    onSuccess: () => {
      setIsSubmitted(true);
      toast.success('Wniosek został złożony pomyślnie!');
    },
    onError: (error: unknown) => {
      toast.error(getErrorMessage(error, 'Nie udało się złożyć wniosku. Spróbuj ponownie za chwilę.'));
    },
  });

  const handleLogoChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      // Validate file type
      if (!file.type.startsWith('image/')) {
        setErrors(prev => ({ ...prev, logo: 'Wybierz plik graficzny (JPG, PNG, GIF)' }));
        return;
      }

      // Validate file size (max 5MB)
      if (file.size > 5 * 1024 * 1024) {
        setErrors(prev => ({ ...prev, logo: 'Plik jest za duży. Maksymalny rozmiar to 5MB' }));
        return;
      }

      setLogoCropName(file.name || 'organization-logo.jpg');
      setErrors(prev => ({ ...prev, logo: undefined }));

      const reader = new FileReader();
      reader.onloadend = () => {
        setLogoCropSrc(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleLogoCropCancel = () => {
    setLogoCropSrc(null);
    setLogoCropName('organization-logo.jpg');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleLogoCropComplete = (blob: Blob, dataUrl?: string) => {
    const croppedFile = new File([blob], logoCropName || 'organization-logo.jpg', {
      type: blob.type || 'image/jpeg',
    });

    setLogoFile(croppedFile);
    setLogoPreview(dataUrl || URL.createObjectURL(blob));
    setLogoCropSrc(null);

    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const removeLogo = () => {
    setLogoFile(null);
    setLogoPreview(null);
    setLogoCropSrc(null);
    setLogoCropName('organization-logo.jpg');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const validateForm = (): boolean => {
    const newErrors: FormErrors = {};

    if (!formData.organization_name.trim()) {
      newErrors.organization_name = 'Nazwa organizacji jest wymagana';
    } else if (formData.organization_name.length < 3) {
      newErrors.organization_name = 'Nazwa organizacji musi mieć co najmniej 3 znaki';
    }

    if (!formData.description.trim()) {
      newErrors.description = 'Opis działalności jest wymagany';
    } else if (formData.description.length < 50) {
      newErrors.description = 'Opis powinien zawierać co najmniej 50 znaków';
    }

    if (!formData.motivation.trim()) {
      newErrors.motivation = 'Motywacja jest wymagana';
    } else if (formData.motivation.length < 30) {
      newErrors.motivation = 'Motywacja powinna zawierać co najmniej 30 znaków';
    }

    if (formData.phone_number && !/^[+]?[\d\s-]{9,15}$/.test(formData.phone_number.replace(/\s/g, ''))) {
      newErrors.phone_number = 'Podaj prawidłowy numer telefonu';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (!validateForm()) {
      toast.error('Popraw błędy w formularzu');
      return;
    }

    const formDataToSend = new FormData();
    formDataToSend.append('organization_name', formData.organization_name);
    formDataToSend.append('organization_id', formData.organization_id);
    formDataToSend.append('official_website', formData.official_website);
    formDataToSend.append('description', formData.description);
    formDataToSend.append('motivation', formData.motivation);
    formDataToSend.append('phone_number', formData.phone_number);

    if (logoFile) {
      formDataToSend.append('organization_logo', logoFile);
    }

    submitMutation.mutate(formDataToSend);
  };

  if (authLoading || checkLoading) {
    return (
      <div role="status" className={light.loading}>
        <Loader2 className="animate-spin" size={22} aria-hidden /> Ładowanie...
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <LightPage title="Zaloguj się, aby kontynuować" art="participants" width="form">
        <div className={`${light.panel} ${light.stack}`}>
          <p>Aby złożyć wniosek o status organizatora, musisz być zalogowany na swoje konto.</p>
          <div className={light.actions}>
            <Link href="/logowanie?redirect=/wydarzenia/dodaj" className={account.primary}>Mam już konto</Link>
            <Link href="/rejestracja?redirect=/wydarzenia/dodaj" className={account.secondary}>Chcę zgłosić organizację</Link>
          </div>
        </div>
      </LightPage>
    );
  }

  const isOrganizer = profile?.role === 'organizer' || profile?.is_organizer;

  if (isOrganizer) {
    return (
      <LightPage title="Jesteś już organizatorem!" art="success" width="form">
        <div className={`${light.panel} ${light.stack}`}>
          <p>Możesz już tworzyć wydarzenia i zarządzać listą uczestników.</p>
          <div className={light.actions}>
            <Link href="/wydarzenia/dodaj" className={account.primary}>
              <Calendar size={17} aria-hidden /> Dodaj wydarzenie
            </Link>
            <Link href="/profil" className={account.secondary}>Mój profil</Link>
          </div>
        </div>
      </LightPage>
    );
  }

  if (requestCheck?.has_pending || isSubmitted) {
    const pending = requestCheck?.has_pending;
    return (
      <LightPage
        title={pending ? 'Wniosek w trakcie rozpatrywania' : 'Wniosek został złożony!'}
        art={pending ? 'waiting' : 'success'}
        width="form"
      >
        <div className={`${light.panel} ${light.stack}`}>
          {pending ? (
            <p>
              Sprawdzamy Twój wniosek{requestCheck.request?.organization_name && (
                <> dla organizacji <strong>{requestCheck.request.organization_name}</strong></>
              )}. O decyzji poinformujemy Cię mailowo, zwykle w ciągu 2–3 dni roboczych.
            </p>
          ) : (
            <>
              <p role="status">
                Dziękujemy za złożenie wniosku o status organizatora. Sprawdzimy Twoje zgłoszenie
                i poinformujemy Cię mailowo o decyzji w ciągu 2–3 dni roboczych.
              </p>
              <div className={light.success}>
                <CheckCircle size={18} className="mt-0.5" aria-hidden />
                <p><strong>Co dalej?</strong> Sprawdzaj swoją skrzynkę mailową, w tym folder spam.</p>
              </div>
            </>
          )}
          <div className={light.actions}>
            <Link href="/profil" className={account.secondary}>
              <ArrowLeft size={17} aria-hidden /> Wróć do profilu
            </Link>
          </div>
        </div>
      </LightPage>
    );
  }

  return (
    <LightPage
      title="Zostań organizatorem wydarzeń"
      description="Przedstaw swoją organizację lub wspólnotę, aby publikować wydarzenia w Inicjatywie Katolickiej."
      art="participants"
      width="wide"
      back={
        <Link href="/profil" className={light.link}>
          <ArrowLeft size={17} aria-hidden /> Powrót do profilu
        </Link>
      }
    >
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)]">
        <form onSubmit={handleSubmit} className={`${light.panel} ${light.form}`}>
          <div>
            <h2 className="mb-1 text-xl font-bold">Formularz zgłoszeniowy</h2>
            <p className={light.muted}>Pola oznaczone gwiazdką <span className="text-[#a3203a]">*</span> są wymagane.</p>
          </div>

          <div>
            <label htmlFor="organization-name" className={light.label}>
              Nazwa organizacji <span className="text-[#a3203a]">*</span>
            </label>
            <input
              id="organization-name"
              type="text"
              value={formData.organization_name}
              onChange={(e) => {
                setFormData({ ...formData, organization_name: e.target.value });
                if (errors.organization_name) setErrors({ ...errors, organization_name: undefined });
              }}
              className={light.input}
              aria-required="true"
              aria-invalid={!!errors.organization_name}
              aria-describedby={errors.organization_name ? 'name-error' : undefined}
              placeholder="np. Parafia św. Jana Pawła II"
            />
            <FieldError id="name-error" message={errors.organization_name} />
          </div>

          <div>
            <label htmlFor="organization-logo" className={light.label}>
              Logo organizacji <span className="font-normal text-[#506782]">(opcjonalne)</span>
            </label>
            <div className="flex items-center gap-4">
              {logoPreview ? (
                <div className="relative shrink-0">
                  <Image
                    src={logoPreview}
                    alt="Podgląd logo organizacji"
                    width={96}
                    height={96}
                    className="h-20 w-20 rounded-xl border border-[#dce7f1] object-cover sm:h-24 sm:w-24"
                  />
                  <button
                    type="button"
                    onClick={removeLogo}
                    aria-label="Usuń logo"
                    className="absolute -right-2 -top-2 rounded-full bg-[#a3203a] p-2 text-white hover:bg-[#871531]"
                  >
                    <X size={16} aria-hidden />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex h-20 w-20 shrink-0 flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-[#8cb5cf] bg-[#f5faff] text-xs font-medium text-[#036998] hover:bg-[#e6f4fc] sm:h-24 sm:w-24"
                  aria-describedby="logo-help"
                >
                  <Upload size={20} aria-hidden /> Dodaj logo
                </button>
              )}
              <div className="min-w-0">
                <input
                  id="organization-logo"
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleLogoChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className={account.secondary}
                  aria-describedby={errors.logo ? 'logo-help logo-error' : 'logo-help'}
                >
                  {logoPreview ? 'Zmień logo' : 'Wybierz plik'}
                </button>
                <p id="logo-help" className="mt-2 text-sm text-[#506782]">JPG, PNG lub GIF do 5 MB. Zalecamy 200 × 200 px.</p>
              </div>
            </div>
            <FieldError id="logo-error" message={errors.logo} />
          </div>

          {logoCropSrc && (
            <ImageCropper
              src={logoCropSrc}
              aspect={1}
              onCancel={handleLogoCropCancel}
              onComplete={handleLogoCropComplete}
            />
          )}

          <div>
            <label htmlFor="organization-id" className={light.label}>
              NIP / KRS / REGON <span className="font-normal text-[#506782]">(opcjonalne)</span>
            </label>
            <input
              id="organization-id"
              type="text"
              value={formData.organization_id}
              onChange={(e) => setFormData({ ...formData, organization_id: e.target.value })}
              className={light.input}
              placeholder="Numer identyfikacyjny"
              aria-describedby="organization-id-help"
            />
            <p id="organization-id-help" className="mt-1 text-sm text-[#506782]">Podanie numeru przyspiesza weryfikację wniosku.</p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="website" className={light.label}>
                Strona internetowa <span className="font-normal text-[#506782]">(opcjonalne)</span>
              </label>
              <input
                id="website"
                type="text"
                inputMode="url"
                value={formData.official_website}
                onChange={(e) => setFormData({ ...formData, official_website: e.target.value })}
                className={light.input}
                autoComplete="url"
                placeholder="www.przyklad.pl"
              />
            </div>
            <div>
              <label htmlFor="phone" className={light.label}>
                Numer telefonu <span className="font-normal text-[#506782]">(opcjonalne)</span>
              </label>
              <input
                id="phone"
                type="tel"
                value={formData.phone_number}
                onChange={(e) => {
                  setFormData({ ...formData, phone_number: e.target.value });
                  if (errors.phone_number) setErrors({ ...errors, phone_number: undefined });
                }}
                className={light.input}
                aria-invalid={!!errors.phone_number}
                aria-describedby={errors.phone_number ? 'phone-error phone-help' : 'phone-help'}
                placeholder="+48 123 456 789"
              />
              <FieldError id="phone-error" message={errors.phone_number} />
              <p id="phone-help" className="mt-1 text-sm text-[#506782]">Numer służy wyłącznie do weryfikacji. Nie będzie publikowany.</p>
            </div>
          </div>

          {([
            {
              field: 'description',
              label: 'Opis działalności organizacji',
              rows: 5,
              minimum: 50,
              placeholder: 'Opisz czym zajmuje się Twoja organizacja, jakie wydarzenia organizuje, jak długo działa...',
            },
            {
              field: 'motivation',
              label: 'Dlaczego chcesz zostać organizatorem?',
              rows: 4,
              minimum: 30,
              placeholder: 'Opisz jakie wydarzenia chcesz organizować, dlaczego wybrałeś naszą platformę, jak chcesz służyć wspólnocie...',
            },
          ] as const).map(({ field, label, rows, minimum, placeholder }) => (
            <div key={field}>
              <label htmlFor={field} className={light.label}>
                {label} <span className="text-[#a3203a]">*</span>
              </label>
              <textarea
                id={field}
                value={formData[field]}
                onChange={(e) => {
                  setFormData({ ...formData, [field]: e.target.value });
                  if (errors[field]) setErrors({ ...errors, [field]: undefined });
                }}
                className={light.input}
                aria-required="true"
                aria-invalid={!!errors[field]}
                aria-describedby={`${field}-hint`}
                rows={rows}
                placeholder={placeholder}
              />
              <div id={`${field}-hint`} className="mt-1 flex flex-wrap items-start justify-between gap-1 text-sm text-[#506782]">
                {errors[field] ? (
                  <FieldError id={`${field}-error`} message={errors[field]} />
                ) : (
                  <span>Minimum {minimum} znaków</span>
                )}
                <span className={formData[field].length >= minimum ? 'text-[#116047]' : undefined}>
                  {formData[field].length} / {minimum}
                </span>
              </div>
            </div>
          ))}

          <div className={light.info}>
            <Shield size={20} className="mt-0.5" aria-hidden />
            <div>
              <h3 className="mb-1 font-semibold">Informacje o weryfikacji</h3>
              <p>Wniosek rozpatrzymy w ciągu 2–3 dni roboczych. Decyzję otrzymasz e-mailem. Twoje dane są bezpieczne i nie będą udostępniane.</p>
            </div>
          </div>

          <button type="submit" disabled={submitMutation.isPending} className={account.primary}>
            {submitMutation.isPending ? (
              <><Loader2 size={18} className="animate-spin" aria-hidden /> Wysyłanie wniosku...</>
            ) : (
              <><Send size={17} aria-hidden /> Złóż wniosek</>
            )}
          </button>

          <p className="text-center text-sm text-[#506782]">
            Składając wniosek, akceptujesz{' '}
            <Link href="/regulamin" className={light.link}>regulamin platformy</Link>
            {' '}oraz{' '}
            <Link href="/polityka-prywatnosci" className={light.link}>politykę prywatności</Link>.
          </p>
        </form>

        <aside className={light.stack}>
          <section className={light.panel}>
            <h2 className="mb-4 text-xl font-bold">Wymagania</h2>
            <ul className="space-y-3">
              {requirements.map((req) => (
                <li key={req} className="flex items-start gap-2 text-sm leading-relaxed">
                  <CheckCircle size={17} className="mt-0.5 text-[#116047]" aria-hidden />
                  {req}
                </li>
              ))}
            </ul>
          </section>

          <section className={light.panel}>
            <h2 className="mb-5 text-xl font-bold">Co zyskujesz jako organizator?</h2>
            <ul className={light.stack}>
              {benefits.map(({ icon: Icon, title, description }) => (
                <li key={title} className="flex items-start gap-3">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#e6f4fc] text-[#036998]">
                    <Icon size={18} aria-hidden />
                  </span>
                  <div>
                    <h3 className="mb-1 font-semibold">{title}</h3>
                    <p className={light.muted}>{description}</p>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </LightPage>
  );
}
