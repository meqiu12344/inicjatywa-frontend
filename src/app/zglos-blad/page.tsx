'use client';

import { useState, useEffect } from 'react';
import { useMutation } from '@tanstack/react-query';
import Link from 'next/link';
import { ArrowLeft, FileText, LoaderCircle, Paperclip, Send, X } from 'lucide-react';
import { LightPage, light, account } from '@/components/account/LightPage';
import { apiClient, getErrorMessage } from '@/lib/api/client';
import { useAuthStore } from '@/stores/authStore';
import toast from 'react-hot-toast';

interface FormData {
  name: string;
  email: string;
  description: string;
  attachment: File | null;
}

interface FormErrors {
  name?: string;
  email?: string;
  description?: string;
}

export default function ReportErrorPage() {
  const { user, isAuthenticated } = useAuthStore();
  const [isSuccess, setIsSuccess] = useState(false);
  
  const [formData, setFormData] = useState<FormData>({
    name: '',
    email: '',
    description: '',
    attachment: null,
  });
  
  const [errors, setErrors] = useState<FormErrors>({});

  // Pre-fill user data when authenticated
  useEffect(() => {
    if (isAuthenticated && user) {
      setFormData(prev => ({
        ...prev,
        name: user.first_name && user.last_name 
          ? `${user.first_name} ${user.last_name}` 
          : prev.name,
        email: user.email || prev.email,
      }));
    }
  }, [isAuthenticated, user]);

  const submitMutation = useMutation({
    mutationFn: async (data: FormData) => {
      const formDataObj = new FormData();
      formDataObj.append('name', data.name);
      formDataObj.append('email', data.email);
      formDataObj.append('description', data.description);
      if (data.attachment) {
        formDataObj.append('attachment', data.attachment);
      }
      
      const response = await apiClient.post('/support/report-error/', formDataObj, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      return response.data;
    },
    onSuccess: () => {
      setIsSuccess(true);
    },
    onError: (error: unknown) => {
      toast.error(getErrorMessage(error, 'Nie udało się wysłać zgłoszenia'));
    },
  });

  const validateForm = (): boolean => {
    const newErrors: FormErrors = {};
    
    if (!formData.name.trim()) {
      newErrors.name = 'Imię i nazwisko jest wymagane';
    } else if (/\d/.test(formData.name)) {
      newErrors.name = 'Imię i nazwisko nie może zawierać cyfr';
    }
    
    if (!formData.email.trim()) {
      newErrors.email = 'Email jest wymagany';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
      newErrors.email = 'Podaj prawidłowy adres email';
    }
    
    if (!formData.description.trim()) {
      newErrors.description = 'Opis błędu jest wymagany';
    } else if (formData.description.trim().length < 20) {
      newErrors.description = 'Opis powinien zawierać co najmniej 20 znaków';
    }
    
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (validateForm()) {
      submitMutation.mutate(formData);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    setFormData(prev => ({ ...prev, attachment: file }));
  };

  if (isSuccess) {
    return (
      <LightPage
        title="Dziękujemy za zgłoszenie!"
        description="Otrzymaliśmy Twój opis. Jeśli będziemy potrzebować więcej informacji, napiszemy do Ciebie."
        art="success"
        width="compact"
      >
        <div className={light.actions}>
          <Link href="/" className={account.primary}>
            <ArrowLeft aria-hidden="true" size={18} />
            Powrót na stronę główną
          </Link>
        </div>
      </LightPage>
    );
  }

  return (
    <LightPage
      title="Zgłoś błąd"
      description="Powiedz nam, co nie działa na portalu i na której stronie pojawia się problem."
      art="report"
      width="form"
      back={
        <Link href="/" className={light.link}>
          <ArrowLeft aria-hidden="true" size={16} />
          Powrót na stronę główną
        </Link>
      }
    >
      <form onSubmit={handleSubmit} className={`${light.panel} ${light.form}`} aria-busy={submitMutation.isPending}>
        <div className="grid gap-[18px] sm:grid-cols-2">
          <div>
            <label htmlFor="name" className={light.label}>Imię i nazwisko *</label>
            <input
              type="text"
              id="name"
              autoComplete="name"
              value={formData.name}
              onChange={(e) => setFormData(prev => ({ ...prev, name: e.target.value }))}
              className={light.input}
              aria-required="true"
              aria-invalid={Boolean(errors.name)}
              aria-describedby={errors.name ? 'name-error' : undefined}
              placeholder="Jan Kowalski"
            />
            {errors.name && <p id="name-error" role="alert" className="mt-1.5 text-sm text-rose-800">{errors.name}</p>}
          </div>

          <div>
            <label htmlFor="email" className={light.label}>Adres e-mail *</label>
            <input
              type="email"
              id="email"
              autoComplete="email"
              value={formData.email}
              onChange={(e) => setFormData(prev => ({ ...prev, email: e.target.value }))}
              className={light.input}
              aria-required="true"
              aria-invalid={Boolean(errors.email)}
              aria-describedby={errors.email ? 'email-error' : undefined}
              placeholder="jan@example.com"
            />
            {errors.email && <p id="email-error" role="alert" className="mt-1.5 text-sm text-rose-800">{errors.email}</p>}
          </div>
        </div>

        <div>
          <label htmlFor="description" className={light.label}>Opis błędu *</label>
          <textarea
            id="description"
            value={formData.description}
            onChange={(e) => setFormData(prev => ({ ...prev, description: e.target.value }))}
            rows={6}
            className={light.input}
            aria-required="true"
            aria-invalid={Boolean(errors.description)}
            aria-describedby={errors.description ? 'description-error description-hint' : 'description-hint'}
            placeholder="Co próbujesz zrobić? Co się wtedy dzieje?"
          />
          {errors.description && (
            <p id="description-error" role="alert" className="mt-1.5 text-sm text-rose-800">{errors.description}</p>
          )}
          <div id="description-hint" className={`${light.muted} mt-1 flex flex-wrap justify-between gap-x-3 text-sm`}>
            <span>Minimum 20 znaków</span>
            <span className="tabular-nums">Liczba znaków: {formData.description.trim().length}</span>
          </div>
        </div>

        <div className="min-w-0">
          <p className={light.label}>Załącznik (opcjonalnie)</p>
          {formData.attachment ? (
            <div className="flex items-center gap-3 rounded-xl border border-sky-200 bg-sky-50 p-3">
              <FileText aria-hidden="true" size={24} className="text-[color:var(--link)]" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{formData.attachment.name}</p>
                <p className={light.muted}>{(formData.attachment.size / 1024).toFixed(1)} KB</p>
              </div>
              <button
                type="button"
                aria-label="Usuń załącznik"
                onClick={() => setFormData(prev => ({ ...prev, attachment: null }))}
                className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-slate-600 hover:bg-rose-50 hover:text-rose-800"
              >
                <X aria-hidden="true" size={20} />
              </button>
            </div>
          ) : (
            <label className="relative flex cursor-pointer items-center justify-center gap-3 rounded-xl border border-dashed border-sky-600 bg-sky-50 px-3 py-4 text-sm text-sky-900 transition-colors hover:bg-sky-100 focus-within:ring-2 focus-within:ring-sky-700 focus-within:ring-offset-2">
              <Paperclip aria-hidden="true" size={20} />
              <span>
                <span className="block font-semibold">Dodaj plik</span>
                <span className={light.muted}>Obraz, PDF, TXT lub LOG</span>
              </span>
              <input
                type="file"
                onChange={handleFileChange}
                className="sr-only"
                accept="image/*,.pdf,.txt,.log"
              />
            </label>
          )}
        </div>

        <p className={light.info}>
          Podaj nazwę przeglądarki i opisz, jak odtworzyć błąd. Jeśli dołączasz zrzut ekranu, zasłoń dane osobowe.
        </p>

        <div className={light.actions}>
          <button type="submit" disabled={submitMutation.isPending} className={account.primary}>
            {submitMutation.isPending
              ? <LoaderCircle aria-hidden="true" size={18} className="motion-safe:animate-spin" />
              : <Send aria-hidden="true" size={18} />}
            {submitMutation.isPending ? 'Wysyłanie…' : 'Wyślij zgłoszenie'}
          </button>
        </div>
      </form>
    </LightPage>
  );
}
