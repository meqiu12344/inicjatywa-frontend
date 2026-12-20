'use client';

import { Suspense, useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import ImageCropper from '@/components/ImageCropper';
import { 
  ArrowLeft, Save, Upload, Loader2, Building2, 
  Globe, Mail, Phone, Facebook, Instagram, Youtube, Twitter
} from 'lucide-react';
import { apiClient, getErrorMessage } from '@/lib/api/client';
import { bustCache } from '@/lib/utils/media';
import { useAuth } from '@/hooks/useAuth';
import toast from 'react-hot-toast';

interface OrganizerProfile {
  id: number;
  name: string;
  description: string;
  logo: string | null;
  website: string | null;
  email: string | null;
  phone: string | null;
  facebook: string | null;
  instagram: string | null;
  youtube: string | null;
  twitter: string | null;
  city: string | null;
  is_public: boolean;
}

const dashboard = '/moje-wydarzenia/statystyki';
const qualityFields = ['name', 'description', 'logo', 'contact', 'website'] as const;
type QualityField = typeof qualityFields[number];

export default function EditOrganizerPage() {
  return (
    <Suspense fallback={<p role="status" className="p-8 text-center">Wczytuję profil…</p>}>
      <OrganizerEditor />
    </Suspense>
  );
}

function OrganizerEditor() {
  const params = useParams();
  const { user, isAuthenticated, isLoading: loadingSession } = useAuth();
  const slug = params.slug as string;
  const requested = useSearchParams().get('uzupelnij');
  const target = qualityFields.find(field => field === requested);

  const { data: organizer, isLoading, dataUpdatedAt: organizerUpdatedAt } = useQuery<OrganizerProfile>({
    queryKey: ['organizer-edit', slug, user?.id],
    queryFn: async () => {
      const response = await apiClient.get(`/organizers/${encodeURIComponent(slug)}/editor/`);
      return response.data;
    },
    enabled: !!slug && !!user?.id && isAuthenticated,
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });

  if (loadingSession || isLoading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <Loader2 className="w-12 h-12 animate-spin text-indigo-600" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-gray-900 mb-4">Brak dostępu</h1>
          <p className="text-gray-600 mb-4">Musisz być zalogowany, aby edytować profil organizatora.</p>
          <Link href="/logowanie" className="text-indigo-600 hover:underline">
            Zaloguj się
          </Link>
        </div>
      </div>
    );
  }

  if (!organizer) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-gray-900 mb-4">Nie znaleziono organizatora</h1>
          <Link href="/profil" className="text-indigo-600 hover:underline">
            Wróć do profilu
          </Link>
        </div>
      </div>
    );
  }

  return (
    <OrganizerForm key={user?.id + '-' + organizer.id} organizer={organizer}
      version={organizerUpdatedAt} slug={slug} target={target} />
  );
}

function OrganizerForm({ organizer, version, slug, target }: {
  organizer: OrganizerProfile;
  version: number;
  slug: string;
  target?: QualityField;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const publicUrl = `/organizatorzy/${encodeURIComponent(slug)}`;
  const returnTo = target ? dashboard : organizer.is_public ? publicUrl : '/profil';

  function fieldProps(field: QualityField, base = '') {
    return {
      id: 'organizer-' + field,
      'data-quality-field': field,
      className: base + (field === target ? ' scroll-mt-32 rounded-xl ring-2 ring-primary-500 ring-offset-4' : ''),
      'data-quality-active': field === target ? 'true' : undefined,
    };
  }

  // The draft stays mounted across background refetches. Submit only changed fields.
  const [draft, setDraft] = useState<Partial<OrganizerProfile>>({});
  const formData = { ...organizer, ...draft };
  const [logo, setLogo] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [logoCropSrc, setLogoCropSrc] = useState<string | null>(null);
  const preview = logoPreview || bustCache(organizer.logo, version);

  useEffect(() => {
    if (!target) return;
    const frame = requestAnimationFrame(() => {
      const field = document.getElementById('organizer-' + target);
      field?.scrollIntoView({ block: 'center' });
      field?.querySelector<HTMLElement>('input, textarea')?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [target]);

  const updateMutation = useMutation({
    mutationFn: async (data: FormData) => {
      const response = await apiClient.patch<Pick<OrganizerProfile, 'is_public'>>(`/organizers/${encodeURIComponent(slug)}/`, data, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      return response.data;
    },
    onSuccess: (saved: Pick<OrganizerProfile, 'is_public'>) => {
      toast.success('Profil organizatora został zaktualizowany');
      queryClient.invalidateQueries({ queryKey: ['organizer', slug] });
      queryClient.invalidateQueries({ queryKey: ['organizer-edit', slug] });
      queryClient.invalidateQueries({ queryKey: ['organizer-dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['organizer-profile'] });
      queryClient.invalidateQueries({ queryKey: ['organizers'] });
      router.push(target ? dashboard : saved.is_public ? publicUrl : '/profil');
    },
    onError: (error: unknown) => {
      toast.error(getErrorMessage(error, 'Błąd podczas aktualizacji profilu'));
    },
  });

  const handleLogoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setLogoCropSrc(reader.result as string);
    reader.onerror = () => toast.error('Nie udało się odczytać obrazu.');
    reader.readAsDataURL(file);
  };

  const handleLogoCropComplete = (blob: Blob, dataUrl?: string) => {
    setLogo(new File([blob], 'organizer-logo.jpg', { type: blob.type || 'image/jpeg' }));
    setLogoPreview(dataUrl ?? null);
    setLogoCropSrc(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (updateMutation.isPending || logoCropSrc) return;
    const data = new FormData();
    Object.entries(draft).forEach(([key, value]) => {
      if (value !== null && value !== undefined) data.append(key, String(value));
    });
    if (logo) data.append('logo', logo);
    updateMutation.mutate(data);
  };

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-3xl mx-auto px-4 py-8">
        {/* Header */}
        <div className="mb-8">
          <Link
            href={returnTo}
            className="flex items-center gap-2 text-gray-600 hover:text-gray-900 mb-4"
          >
            <ArrowLeft className="w-5 h-5" />
            {target ? 'Wróć do Centrum Rozwoju Organizatora' : 'Powrót do profilu'}
          </Link>
          <h1 className="text-3xl font-bold text-gray-900 flex items-center gap-3">
            <Building2 className="w-8 h-8 text-indigo-600" />
            Edytuj profil organizatora
          </h1>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Logo */}
          <div {...fieldProps('logo', 'bg-white rounded-xl shadow-lg p-6')}>
            <h2 className="text-lg font-semibold text-gray-900 mb-4">Logo organizacji</h2>
            <div className="flex flex-wrap items-center gap-6">
              <div className="relative w-24 h-24 rounded-full bg-gray-100 flex items-center justify-center overflow-hidden">
                {preview ? (
                  <Image
                    src={preview}
                    alt="Logo"
                    width={96}
                    height={96}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <Building2 className="w-12 h-12 text-gray-400" />
                )}
                {updateMutation.isPending && (
                  <div className="absolute inset-0 flex items-center justify-center bg-black/50">
                    <Loader2 className="w-7 h-7 text-white animate-spin" />
                  </div>
                )}
              </div>
              <label className={updateMutation.isPending ? 'cursor-not-allowed' : 'cursor-pointer'}>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleLogoChange}
                  disabled={updateMutation.isPending}
                  className="peer sr-only"
                />
                <span className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg peer-focus-visible:ring-2 peer-focus-visible:ring-primary-600 ${updateMutation.isPending ? 'bg-gray-100 text-gray-400' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`}>
                  <Upload className="w-4 h-4" />
                  {updateMutation.isPending ? 'Zapisywanie...' : 'Zmień logo'}
                </span>
              </label>
            </div>
            {logo && (
              <p role="status" className="mt-3 text-sm text-gray-700">
                Nowe logo jest w podglądzie. Wybierz „Zapisz zmiany”, aby je zapisać.
              </p>
            )}
            {logoCropSrc && (
              <ImageCropper
                src={logoCropSrc}
                aspect={1}
                onCancel={() => setLogoCropSrc(null)}
                onComplete={handleLogoCropComplete}
              />
            )}
          </div>

          {/* Basic Info */}
          <div className="bg-white rounded-xl shadow-lg p-6 space-y-4">
            <h2 className="text-lg font-semibold text-gray-900 mb-4">Podstawowe informacje</h2>
            
            <div {...fieldProps('name')}>
              <label htmlFor="org-name" className="block text-sm font-medium text-gray-700 mb-2">
                Nazwa organizacji *
              </label>
              <input
                type="text"
                id="org-name"
                value={formData.name || ''}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                required
              />
            </div>

            <div {...fieldProps('description')}>
              <label htmlFor="org-description" className="block text-sm font-medium text-gray-700 mb-2">
                Opis
              </label>
              <textarea
                id="org-description"
                value={formData.description || ''}
                onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                rows={5}
                className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
              />
            </div>

            <div>
              <label htmlFor="org-city" className="block text-sm font-medium text-gray-700 mb-2">
                Miasto
              </label>
              <input
                type="text"
                id="org-city"
                maxLength={100}
                aria-describedby="org-city-info"
                value={formData.city || ''}
                onChange={(e) => setDraft({ ...draft, city: e.target.value })}
                className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
              />
              <p id="org-city-info" className="mt-2 text-sm text-gray-600">
                Jeśli zostawisz to pole puste, na profilu pokażemy miasto ostatnio dodanego publicznego wydarzenia.
              </p>
            </div>

            <div className="flex items-center gap-3">
              <input
                type="checkbox"
                id="is_public"
                checked={formData.is_public}
                onChange={(e) => setDraft({ ...draft, is_public: e.target.checked })}
                className="w-5 h-5 text-indigo-600 border-gray-300 rounded focus:ring-indigo-500"
              />
              <label htmlFor="is_public" className="text-sm text-gray-700">
                Profil publiczny (widoczny dla wszystkich)
              </label>
            </div>
          </div>

          {/* Contact Info */}
          <div className="bg-white rounded-xl shadow-lg p-6 space-y-4">
            <h2 className="text-lg font-semibold text-gray-900 mb-4">Dane kontaktowe</h2>
            
            <div {...fieldProps('website')}>
              <label htmlFor="org-website" className="block text-sm font-medium text-gray-700 mb-2">
                <Globe className="w-4 h-4 inline mr-2" />
                Strona internetowa
              </label>
              <input
                type="text" inputMode="url"
                id="org-website"
                value={formData.website || ''}
                onChange={(e) => setDraft({ ...draft, website: e.target.value })}
                placeholder="https://example.com"
                className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
              />
              {target === 'website' && <p className="mt-2 text-sm text-primary-800">Możesz też podać link do profilu w mediach społecznościowych poniżej.</p>}
            </div>

            <div {...fieldProps('contact', 'space-y-4')}>
              {target === 'contact' && <p className="text-sm text-primary-800">Podaj publiczny adres e-mail lub telefon organizacji.</p>}
              <div>
                <label htmlFor="org-email" className="block text-sm font-medium text-gray-700 mb-2">
                  <Mail className="w-4 h-4 inline mr-2" />
                  Email kontaktowy
                </label>
                <input
                  type="email"
                  id="org-email"
                  value={formData.email || ''}
                  onChange={(e) => setDraft({ ...draft, email: e.target.value })}
                  className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                />
              </div>

              <div>
                <label htmlFor="org-phone" className="block text-sm font-medium text-gray-700 mb-2">
                  <Phone className="w-4 h-4 inline mr-2" />
                  Telefon
                </label>
                <input
                  type="tel"
                  id="org-phone"
                  value={formData.phone || ''}
                  onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
                  className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                />
              </div>
            </div>
          </div>

          {/* Social Media */}
          <div className="bg-white rounded-xl shadow-lg p-6 space-y-4">
            <h2 className="text-lg font-semibold text-gray-900 mb-4">Media społecznościowe</h2>
            
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                <Facebook className="w-4 h-4 inline mr-2" />
                Facebook
              </label>
              <input
                type="text" inputMode="url"
                value={formData.facebook || ''}
                onChange={(e) => setDraft({ ...draft, facebook: e.target.value })}
                placeholder="https://facebook.com/..."
                className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                <Instagram className="w-4 h-4 inline mr-2" />
                Instagram
              </label>
              <input
                type="text" inputMode="url"
                value={formData.instagram || ''}
                onChange={(e) => setDraft({ ...draft, instagram: e.target.value })}
                placeholder="https://instagram.com/..."
                className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                <Youtube className="w-4 h-4 inline mr-2" />
                YouTube
              </label>
              <input
                type="text" inputMode="url"
                value={formData.youtube || ''}
                onChange={(e) => setDraft({ ...draft, youtube: e.target.value })}
                placeholder="https://youtube.com/..."
                className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                <Twitter className="w-4 h-4 inline mr-2" />
                Twitter / X
              </label>
              <input
                type="text" inputMode="url"
                value={formData.twitter || ''}
                onChange={(e) => setDraft({ ...draft, twitter: e.target.value })}
                placeholder="https://twitter.com/..."
                className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
              />
            </div>
          </div>

          {/* Submit */}
          <div className="flex flex-wrap justify-end gap-4">
            <Link
              href={returnTo}
              className="px-6 py-3 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50"
            >
              Anuluj
            </Link>
            <button
              type="submit"
              disabled={updateMutation.isPending}
              className="inline-flex items-center gap-2 px-6 py-3 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-50"
            >
              {updateMutation.isPending ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <Save className="w-5 h-5" />
              )}
              Zapisz zmiany
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
