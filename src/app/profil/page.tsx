'use client';

import { AccountHeader, account } from '@/components/account/AccountHeader';
import { isPayoutPilot, payoutHistoryOnly, TICKET_LIVE_ENABLED, TICKET_PILOT_ORIGIN, TICKET_SALES_ENABLED, type OrganizerPayouts } from '@/lib/ticketSales';

import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import {
  User, Mail, Camera, LogOut, Trash2, Eye, EyeOff, Key,
  Check, Building2, Ticket, History, ShoppingBag, Settings,
  ChartLine, CreditCard, ExternalLink, Edit, Clock, XCircle,
  CheckCircle, AlertCircle, Calendar, Heart
} from 'lucide-react';
import Link from 'next/link';
import Image from 'next/image';
import ImageCropper from '@/components/ImageCropper';
import { useRouter } from 'next/navigation';
import { useAuthStore, useHydration } from '@/stores/authStore';
import { apiClient, getErrorMessage } from '@/lib/api/client';
import { bustCache } from '@/lib/utils/media';
import toast from 'react-hot-toast';
import { format } from 'date-fns';
import { pl } from 'date-fns/locale';

interface ProfileFormData {
  username: string;
  email: string;
  bio: string;
}

interface PasswordFormData {
  current_password: string;
  new_password: string;
  confirm_password: string;
}

interface EventRegistration {
  id: number;
  event: {
    id: number;
    event_type?: string;
    title: string;
    slug: string;
    start_date: string;
    image?: string;
  };
  registered_at: string;
  attended: boolean;
  status?: 'pending' | 'confirmed' | 'cancelled';
}

interface PromotionPurchase {
  id: number;
  event_id?: number;
  payment_status?: string;
  event_title: string;
  promotion_type: string;
  amount: string;
  purchased_at: string;
  expires_at: string;
  status: 'active' | 'expired' | 'pending' | 'failed' | 'refunded' | 'inactive' | 'scheduled';
}

interface OrganizerRequest {
  id: number;
  organization_name: string;
  organization_logo?: string;
  status: 'pending' | 'approved' | 'rejected';
  slug?: string;
  is_public?: boolean;
  other_profiles?: { slug: string; organization_name: string; is_public: boolean }[];
}

type TabType = 'profile' | 'history' | 'purchases' | 'settings';

export default function ProfilePage() {
  const router = useRouter();
  const { user, isAuthenticated, logout, updateProfile } = useAuthStore();
  const hydrated = useHydration();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<TabType>('profile');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [croppingImage, setCroppingImage] = useState<string | null>(null);
  const [croppingFile, setCroppingFile] = useState<File | null>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [showDeletePassword, setShowDeletePassword] = useState(false);

  const purchaseStatusMap: Record<PromotionPurchase['status'], { label: string; className: string }> = {
    active: { label: 'Aktywna', className: 'bg-emerald-50 text-emerald-800' },
    expired: { label: 'Wygasła', className: 'bg-slate-100 text-slate-600' },
    pending: { label: 'Oczekuje na płatność', className: 'bg-amber-50 text-amber-800' },
    failed: { label: 'Płatność nieudana', className: 'bg-red-50 text-red-800' },
    inactive: { label: 'Opłacona, nieaktywna', className: 'bg-amber-50 text-amber-800' },
    scheduled: { label: 'Zaplanowana', className: 'bg-blue-50 text-blue-800' },
    refunded: { label: 'Zwrócona', className: 'bg-blue-50 text-blue-800' },
  };

  // Redirect if not authenticated (wait for hydration first)
  useEffect(() => {
    if (hydrated && !isAuthenticated) {
      router.push('/logowanie?redirect=/profil');
    }
  }, [hydrated, isAuthenticated, router]);

  // Pobierz profil
  const { data: profile, isLoading } = useQuery({
    queryKey: ['profile'],
    queryFn: async () => {
      const response = await apiClient.get('/auth/profile/');
      return response.data;
    },
    enabled: isAuthenticated,
  });

  // Pobierz historię wydarzeń
  const { data: eventHistory, isPending: historyPending, isFetching: historyFetching,
    isError: historyError, refetch: retryHistory } = useQuery({
    queryKey: ['event-history', user?.id],
    retry: false,
    queryFn: async () => {
      const response = await apiClient.get('/auth/event-history/');
      if (!Array.isArray(response.data)) throw new Error('Nieprawidłowa odpowiedź historii wydarzeń.');
      return response.data as EventRegistration[];
    },
    enabled: isAuthenticated && !!user?.id && activeTab === 'history',
  });

  // Pobierz historię zakupów promocji
  const { data: purchaseHistory, isLoading: loadingPurchases, isError: purchaseError } = useQuery({
    queryKey: ['purchase-history', user?.id],
    queryFn: async () => {
      const response = await apiClient.get('/auth/purchase-history/');
      return response.data as PromotionPurchase[];
    },
    enabled: isAuthenticated && activeTab === 'purchases',
  });

  // Pobierz dane organizatora
  const { data: organizerData, dataUpdatedAt: organizerUpdatedAt } = useQuery({
    queryKey: ['organizer-profile', user?.id],
    gcTime: 0,
    queryFn: async () => {
      const response = await apiClient.get('/auth/organizer-profile/');
      return response.data as OrganizerRequest;
    },
    enabled: isAuthenticated && profile?.role === 'organizer',
  });

  const checkPilot = TICKET_PILOT_ORIGIN && !TICKET_SALES_ENABLED && hydrated && isAuthenticated
    && !!user && profile?.email_verified === true && organizerData?.status === 'approved';
  const payouts = useQuery({
    queryKey: ['organizer-payouts', user?.id],
    queryFn: async () => (await apiClient.get<OrganizerPayouts>('/tickets/organizer/payouts/')).data,
    enabled: checkPilot,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const payoutData = checkPilot && payouts.isSuccess && !payouts.isFetching ? payouts.data : null;
  const showPilot = payoutData && isPayoutPilot(payoutData);
  const showHistory = payoutData && payoutHistoryOnly(payoutData);

  // Form dla profilu
  const {
    register: registerProfile,
    handleSubmit: handleSubmitProfile,
    formState: { errors: profileErrors, isDirty },
  } = useForm<ProfileFormData>({
    values: profile ? {
      username: profile.username || '',
      email: profile.email || '',
      bio: profile.profile?.bio || '',
    } : undefined,
  });

  // Form dla hasła
  const {
    register: registerPassword,
    handleSubmit: handleSubmitPassword,
    watch: watchPassword,
    reset: resetPassword,
    formState: { errors: passwordErrors },
  } = useForm<PasswordFormData>();

  const newPassword = watchPassword('new_password');

  // Mutacja aktualizacji profilu (obsługuje obiekt JSON lub FormData z avatar)
  const updateProfileMutation = useMutation({
    mutationFn: async (data: ProfileFormData | FormData) => {
      if (data instanceof FormData) {
        const response = await apiClient.patch('/auth/profile/', data, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
        return response.data;
      }
      const response = await apiClient.patch('/auth/profile/', data);
      return response.data;
    },
    onSuccess: () => {
      toast.success('Profil został zaktualizowany');
      queryClient.invalidateQueries({ queryKey: ['profile'] });
    },
    onError: (error) => {
      toast.error(getErrorMessage(error, 'Nie udało się zaktualizować profilu'));
    },
  });

  // Mutacja natychmiastowego zapisu zdjęcia profilowego (dodawanie/zmiana)
  const uploadAvatarMutation = useMutation({
    mutationFn: async (file: File) => {
      const formData = new FormData();
      formData.append('avatar', file, file.name);
      const response = await apiClient.patch('/auth/profile/', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      return response.data;
    },
    onSuccess: (data) => {
      toast.success('Zdjęcie profilowe zostało zaktualizowane');
      // Podmień podgląd na świeży adres z serwera (z cache-bustingiem)
      setAvatarPreview(bustCache(data?.profile?.avatar, Date.now()));
      updateProfile({ avatar: data?.profile?.avatar });
      queryClient.invalidateQueries({ queryKey: ['profile'] });
    },
    onError: (error) => {
      setAvatarPreview(null);
      toast.error(getErrorMessage(error, 'Nie udało się zaktualizować zdjęcia profilowego'));
    },
  });

  // Mutacja zmiany hasła
  const changePasswordMutation = useMutation({
    mutationFn: async (data: PasswordFormData) => {
      const response = await apiClient.post('/auth/change-password/', {
        old_password: data.current_password,
        new_password: data.new_password,
      });
      return response.data;
    },
    onSuccess: () => {
      toast.success('Hasło zostało zmienione');
      resetPassword();
    },
    onError: (error) => {
      toast.error(getErrorMessage(error, 'Nie udało się zmienić hasła'));
    },
  });

  // Mutacja usuwania konta
  const deleteAccountMutation = useMutation({
    mutationFn: async (password: string) => {
      const refresh = typeof window !== 'undefined' ? localStorage.getItem('refresh_token') : null;
      const response = await apiClient.delete('/auth/delete-account/', {
        data: { password, refresh },
      });
      return response.data;
    },
    onSuccess: () => {
      toast.success('Konto zostało usunięte');
      setDeletePassword('');
      setShowDeleteConfirm(false);
      logout();
      router.push('/');
    },
    onError: (error) => {
      toast.error(getErrorMessage(error, 'Nie udało się usunąć konta'));
    },
  });

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setCroppingImage(reader.result as string);
        setCroppingFile(file);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleCropCancel = () => {
    setCroppingImage(null);
    setCroppingFile(null);
  };

  const handleCropComplete = async (blob: Blob, dataUrl?: string) => {
    // Zapisz zdjęcie od razu po przycięciu — pokaż podgląd i wyślij na serwer
    try {
      const filename = croppingFile?.name || 'avatar.jpg';
      const file = new File([blob], filename, { type: blob.type || 'image/jpeg' });
      setAvatarPreview(dataUrl || URL.createObjectURL(blob));
      uploadAvatarMutation.mutate(file);
    } catch (err) {
      console.error(err);
      toast.error('Nie udało się przygotować obrazu');
    } finally {
      setCroppingImage(null);
      setCroppingFile(null);
    }
  };

  const handleLogout = () => {
    logout({ explicit: true });
    router.push('/');
    toast.success('Zostałeś wylogowany');
  };

  const onSubmitProfile = (data: ProfileFormData) => {
    updateProfileMutation.mutate(data);
  };

  const onSubmitPassword = (data: PasswordFormData) => {
    changePasswordMutation.mutate(data);
  };

  // Password strength indicator
  const getPasswordStrength = (password: string) => {
    let strength = 0;
    if (password.length >= 8) strength++;
    if (/[a-z]/.test(password)) strength++;
    if (/[A-Z]/.test(password)) strength++;
    if (/[0-9]/.test(password)) strength++;
    if (/[^a-zA-Z0-9]/.test(password)) strength++;
    return strength;
  };

  const passwordStrength = newPassword ? getPasswordStrength(newPassword) : 0;
  const strengthLabels = ['Bardzo słabe', 'Słabe', 'Średnie', 'Dobre', 'Bardzo dobre'];
  const strengthColors = ['bg-red-500', 'bg-orange-500', 'bg-yellow-500', 'bg-lime-500', 'bg-green-500'];

  const getRoleBadge = (role: string) => {
    const roleMap: Record<string, { label: string; className: string }> = {
      user: { label: 'Użytkownik', className: 'bg-slate-600' },
      organizer: { label: 'Organizator', className: 'bg-sky-700' },
      admin: { label: 'Administrator', className: 'bg-red-700' },
    };
    return roleMap[role] || roleMap.user;
  };

  const getStatusBadge = (status: string) => {
    const statusMap: Record<string, { label: string; icon: typeof CheckCircle; className: string }> = {
      approved: { label: 'Zweryfikowany', icon: CheckCircle, className: 'bg-emerald-700' },
      pending: { label: 'Oczekuje na weryfikację', icon: Clock, className: 'bg-amber-700' },
      rejected: { label: 'Odrzucony', icon: XCircle, className: 'bg-red-700' },
    };
    return statusMap[status] || statusMap.pending;
  };

  if (!hydrated || !isAuthenticated) {
    return null;
  }

  if (isLoading) {
    return (
      <div className={account.page}>
        <div className={account.wrap}>
          <div className="animate-pulse">
            <div className="h-8 bg-slate-100 rounded w-1/4 mb-8" />
            <div className="bg-white rounded-2xl p-8 border border-slate-200">
              <div className="flex flex-col items-center gap-6">
                <div className="w-28 h-28 bg-slate-100 rounded-full" />
                <div className="space-y-3 w-full max-w-xs">
                  <div className="h-6 bg-slate-100 rounded w-2/3 mx-auto" />
                  <div className="h-4 bg-slate-100 rounded w-1/2 mx-auto" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const roleBadge = getRoleBadge(profile?.role || 'user');

  return (
    <div className={account.page}>
      <div className={account.wrap}>
        <AccountHeader section="profile" />
        <section className={[account.panel, 'p-4 sm:p-6 mb-5'].join(' ')}>
          <div className="flex flex-wrap items-center gap-5">
            <div className="relative shrink-0">
              <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full overflow-hidden bg-sky-50 ring-4 ring-sky-100">
                {avatarPreview || profile?.profile?.avatar ? (
                  <Image
                    src={avatarPreview || profile?.profile?.avatar}
                    alt="Avatar"
                    width={112}
                    height={112}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-slate-600">
                    <User className="w-10 h-10 text-sky-700" />
                  </div>
                )}
                {uploadAvatarMutation.isPending && (
                  <div className="absolute inset-0 flex items-center justify-center bg-slate-900/60 rounded-full">
                    <div className="w-8 h-8 border-2 border-sky-200 border-t-transparent rounded-full animate-spin" />
                  </div>
                )}
              </div>
              <label className={`absolute bottom-0 right-0 p-2.5 bg-sky-700 text-white rounded-full transition-colors shadow-sm focus-within:ring-4 focus-within:ring-sky-300 ${uploadAvatarMutation.isPending ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer hover:bg-sky-800'}`}>
                <Camera className="w-4 h-4" />
                <input
                  type="file"
                  aria-label="Zmień zdjęcie profilowe"
                  className="sr-only"
                  accept="image/*"
                  disabled={uploadAvatarMutation.isPending}
                  onChange={handleAvatarChange}
                />
              </label>
            </div>

            <div className="min-w-0 flex-1 basis-40">
              <h2 className="text-xl font-semibold text-slate-900">{profile?.username}</h2>
              <div className="flex flex-wrap items-center gap-2 mt-1">
                <p className="text-slate-600 text-sm">{profile?.email}</p>
                {profile?.email_verified ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-800 border border-emerald-200">
                    <CheckCircle className="w-3 h-3" />
                    Zweryfikowany
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-amber-50 text-amber-800 border border-amber-200">
                    <AlertCircle className="w-3 h-3" />
                    Niezweryfikowany
                  </span>
                )}
              </div>

              <div className="mt-3">
                <span className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-medium text-white ${roleBadge.className}`}>
                  {roleBadge.label}
                </span>
              </div>
            </div>
            {/* Quick Actions */}
            <div className={account.profileLinks}>
              <Link
                href="/moja-inicjatywa"
                prefetch={false}
                className={account.secondary}
              >
                <Heart className="w-4 h-4" aria-hidden="true" />
                Moja Inicjatywa
              </Link>

              {croppingImage && (
                <ImageCropper
                  src={croppingImage}
                  aspect={1}
                  onCancel={handleCropCancel}
                  onComplete={handleCropComplete}
                />
              )}
              <Link
                href="/moje-bilety"
                className={account.secondary}
              >
                <Ticket className="w-4 h-4" />
                Moje bilety
              </Link>
              <button
                onClick={handleLogout}
                className={account.danger}
              >
                <LogOut className="w-4 h-4" />
                Wyloguj się
              </button>
            </div>
          </div>
          {/* Zostań organizatorem */}
          {profile?.role === 'user' && !profile?.organizer_request_pending && (
            <div className="flex flex-wrap items-center gap-3 justify-between mt-5 border-t border-slate-200 pt-4">
              <p className="text-sm text-slate-700">
                Chcesz dodawać własne wydarzenia na platformie?
              </p>
              <Link
                href="/zostan-organizatorem"
                className={account.primary}
              >
                <Building2 className="w-4 h-4" />
                Złóż wniosek o rolę organizatora
              </Link>
            </div>
          )}

          {/* Oczekuje na weryfikację */}
          {profile?.organizer_request_pending && (
            <div className="mt-4 p-4 bg-amber-50 border border-amber-200 rounded-xl w-full">
              <div className="flex items-start gap-3">
                <AlertCircle className="w-5 h-5 text-sky-700 flex-shrink-0 mt-0.5" />
                <div className="text-left">
                  <p className="text-amber-900 font-medium text-sm">Twój wniosek o rolę organizatora jest w trakcie rozpatrywania.</p>
                  <p className="text-slate-600 text-xs mt-1">Powiadomimy Cię mailowo o decyzji.</p>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Organizer Banner */}
        {profile?.role === 'organizer' && organizerData && (
          <div className={[account.panel, 'mb-5'].join(' ')}>
            <div className="p-4 sm:p-6">
              <div className="flex flex-wrap items-center gap-4">
                {/* Logo */}
                <div className="flex-shrink-0">
                  {organizerData.organization_logo ? (
                    <Image
                      src={bustCache(organizerData.organization_logo, organizerUpdatedAt) || organizerData.organization_logo}
                      alt={organizerData.organization_name}
                      width={80}
                      height={80}
                      className="rounded-xl object-contain border border-slate-200"
                    />
                  ) : (
                    <div className="w-20 h-20 rounded-xl bg-sky-50 flex items-center justify-center">
                      <Building2 className="w-8 h-8 text-sky-700" />
                    </div>
                  )}
                </div>

                {/* Info */}
                <div className="flex-1 min-w-0 basis-40">
                  <div className="flex flex-wrap items-center gap-3 mb-2">
                    <h2 className="font-semibold text-lg">{organizerData.organization_name}</h2>
                    {(() => {
                      const statusBadge = getStatusBadge(organizerData.status);
                      const StatusIcon = statusBadge.icon;
                      return (
                        <span className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold text-white ${statusBadge.className}`}>
                          <StatusIcon className="w-3 h-3" />
                          {statusBadge.label}
                        </span>
                      );
                    })()}
                  </div>
                  <p className="text-slate-600 text-sm flex items-center gap-2">
                    <Building2 className="w-4 h-4" />
                    Panel organizatora wydarzeń
                  </p>
                </div>

                {/* Actions */}
                <div className={account.organizerLinks}>
                  {organizerData.status === 'approved' && organizerData.slug && organizerData.is_public && (
                    <Link
                      href={`/organizatorzy/${organizerData.slug}`}
                      target="_blank"
                      className={account.secondary}
                    >
                      <ExternalLink className="w-4 h-4" />
                      Zobacz profil
                    </Link>
                  )}
                  {organizerData.slug && (
                    <Link
                      href={`/organizatorzy/${organizerData.slug}/edytuj`}
                      className={account.secondary}
                    >
                      <Edit className="w-4 h-4" />
                      {organizerData.is_public === false ? 'Edytuj ukryty profil' : 'Edytuj profil'}
                    </Link>
                  )}
                  <Link
                    href="/moje-wydarzenia"
                    className={account.secondary}
                  >
                    <Calendar className="w-4 h-4" aria-hidden />
                    Moje wydarzenia
                  </Link>
                  {organizerData.status === 'approved' && (
                    <Link
                      href="/moje-wydarzenia/statystyki"
                      prefetch={false}
                      className={account.secondary}
                    >
                      <ChartLine className="w-4 h-4 shrink-0" aria-hidden />
                      Centrum Rozwoju Organizatora
                    </Link>
                  )}
                  <Link
                    href="/bilety/organizator/centrum"
                    prefetch={false}
                    className={account.secondary}
                  >
                    <Ticket className="w-4 h-4 shrink-0" aria-hidden />
                    Centrum sprzedaży biletów
                  </Link>
                  {(TICKET_SALES_ENABLED || showPilot || showHistory) && organizerData.status === 'approved' && (
                    <Link
                      href="/bilety/organizator/wyplaty"
                      className={account.secondary}
                    >
                      <CreditCard className="w-4 h-4" />
                      {showPilot ? 'Pilotaż wypłat Stripe' : showHistory ? 'Historia rozliczeń' : TICKET_LIVE_ENABLED ? 'Konto Stripe i wypłaty' : 'Wypłaty i bilety'}
                    </Link>
                  )}
                </div>
              </div>

              {organizerData.other_profiles?.map(other => (
                <Link
                  key={other.slug}
                  href={`/organizatorzy/${encodeURIComponent(other.slug)}/edytuj`}
                  className="mt-3 flex items-center gap-2 rounded-lg bg-sky-50 px-3 py-2 text-sm text-sky-800 hover:bg-sky-100"
                >
                  <Edit className="h-4 w-4 shrink-0" />
                  {other.is_public ? 'Edytuj profil' : 'Edytuj ukryty profil'} „{other.organization_name}”
                </Link>
              ))}

              {organizerData.status === 'approved' && !organizerData.slug && (
                <div className="mt-4 p-3 bg-amber-50 rounded-lg text-sm text-amber-900">
                  <AlertCircle className="w-4 h-4 inline mr-2" />
                  <strong>Uzupełnij profil publiczny</strong> - dodaj opis, social media i inne informacje, aby być widocznym na liście organizatorów.
                </div>
              )}
            </div>
          </div>
        )}

        {/* Tabs Navigation */}
        <div className={account.panel}>
          <nav aria-label="Sekcje profilu" className={account.tabs}>
            {[
              { id: 'profile', label: 'Dane profilu', icon: User },
              { id: 'history', label: 'Historia wydarzeń', icon: History },
              { id: 'purchases', label: 'Zakupy promocji', icon: ShoppingBag },
              { id: 'settings', label: 'Ustawienia', icon: Settings },
            ].map((tab) => {
              const TabIcon = tab.icon;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id as TabType)}
                  aria-pressed={activeTab === tab.id}
                >
                  <TabIcon className="w-4 h-4" />
                  {tab.label}
                </button>
              );
            })}
          </nav>

          <div className="border-t border-slate-100 p-4 sm:p-6">
            {/* Profile Tab */}
            {activeTab === 'profile' && (
              <form onSubmit={handleSubmitProfile(onSubmitProfile)} className="space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div>
                    <label htmlFor="profile-username" className="block text-sm font-medium text-slate-700 mb-2">
                      Nazwa użytkownika
                    </label>
                    <input
                      id="profile-username"
                      {...registerProfile('username', { required: 'Pole wymagane' })}
                      className={account.field}
                    />
                    {profileErrors.username && (
                      <p className="text-sm text-red-700 mt-1">{profileErrors.username.message}</p>
                    )}
                  </div>
                  <div>
                    <label htmlFor="profile-email" className="block text-sm font-medium text-slate-700 mb-2">
                      Email
                      {profile?.email_verified ? (
                        <span className="ml-2 inline-flex items-center gap-1 text-xs text-emerald-800">
                          <CheckCircle className="w-3 h-3" /> Zweryfikowany
                        </span>
                      ) : (
                        <span className="ml-2 inline-flex items-center gap-1 text-xs text-amber-800">
                          <AlertCircle className="w-3 h-3" /> Niezweryfikowany
                        </span>
                      )}
                    </label>
                    <input
                      id="profile-email"
                      {...registerProfile('email', {
                        required: 'Pole wymagane',
                        pattern: { value: /^\S+@\S+$/i, message: 'Nieprawidłowy email' }
                      })}
                      type="email"
                      className={account.field}
                    />
                    {profileErrors.email && (
                      <p className="text-sm text-red-700 mt-1">{profileErrors.email.message}</p>
                    )}
                  </div>
                  <div className="md:col-span-2">
                    <label htmlFor="profile-bio" className="block text-sm font-medium text-slate-700 mb-2">
                      Bio
                    </label>
                    <textarea
                      id="profile-bio"
                      {...registerProfile('bio')}
                      rows={4}
                      className={account.field}
                      placeholder="Opowiedz coś o sobie..."
                    />
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={updateProfileMutation.isPending || !isDirty}
                    className={account.primary}
                  >
                    {updateProfileMutation.isPending ? 'Zapisywanie...' : 'Zapisz zmiany'}
                  </button>
                </div>
              </form>
            )}

            {/* Event History Tab */}
            {activeTab === 'history' && (
              <div>
                <h3 className="text-lg font-semibold text-slate-900 mb-4 flex items-center gap-2">
                  <History className="w-5 h-5 text-sky-700" />
                  Moja historia wydarzeń
                </h3>

                {historyPending || historyFetching ? (
                  <p role="status">Wczytuję historię wydarzeń…</p>
                ) : historyError ? (
                  <div role="alert" className="space-y-3">
                    <p>Nie udało się pobrać historii wydarzeń.</p>
                    <button type="button" className={account.primary} onClick={() => void retryHistory()}>
                      Spróbuj ponownie
                    </button>
                  </div>
                ) : eventHistory.length > 0 ? (
                  <div className="space-y-4">
                    {eventHistory.map((registration) => (
                      <div
                        key={registration.id}
                        className="flex flex-wrap items-center gap-4 p-4 bg-slate-100 rounded-xl border border-slate-200 hover:border-sky-400 transition-colors"
                      >
                        <div className="w-16 h-16 rounded-lg overflow-hidden bg-slate-100 flex-shrink-0">
                          {registration.event.image ? (
                            <Image
                              src={registration.event.image}
                              alt={registration.event.title}
                              width={64}
                              height={64}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center">
                              <Calendar className="w-6 h-6 text-slate-500" />
                            </div>
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <Link
                            href={`/wydarzenia/${registration.event.slug}`}
                            className="text-slate-900 font-medium hover:text-sky-700 transition-colors truncate block"
                          >
                            {registration.event.title}
                          </Link>
                          <p className="text-slate-600 text-sm mt-1">
                            {format(new Date(registration.event.start_date), 'd MMMM yyyy', { locale: pl })}
                          </p>
                        </div>
                        {registration.event.event_type === 'platform' ? (
                          <Link href="/moje-bilety" className="text-sm font-medium text-sky-800 underline underline-offset-4">
                            Moje bilety
                          </Link>
                        ) : <div className="text-right">
                          <span className={`inline-flex items-center px-2 py-1 rounded text-xs font-medium ${
                            registration.status !== 'cancelled' && registration.attended
                              ? 'bg-emerald-50 text-emerald-800'
                              : 'bg-slate-100 text-slate-600'
                          }`}>
                            {registration.status === 'cancelled' ? 'Zapis anulowany' :
                              registration.attended ? 'Obecność potwierdzona' : 'Niepotwierdzona'}
                          </span>
                          <p className="text-slate-500 text-xs mt-1">
                            Zarejestrowano: {format(new Date(registration.registered_at), 'd.MM.yyyy', { locale: pl })}
                          </p>
                        </div>}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-center py-12">
                    <History className="w-12 h-12 text-slate-600 mx-auto mb-4" />
                    <p className="text-slate-600">Nie masz jeszcze żadnych wydarzeń w historii</p>
                    <Link
                      href="/szukaj"
                      className={[account.primary, 'mt-4'].join(' ')}
                    >
                      Przeglądaj wydarzenia
                    </Link>
                  </div>
                )}
              </div>
            )}

            {/* Purchase History Tab */}
            {activeTab === 'purchases' && (
              <div>
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <h3 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
                    <ShoppingBag className="w-5 h-5 text-sky-700" aria-hidden />
                    Zakupy promocji wydarzeń
                  </h3>
                  <Link href="/moje-bilety" className="inline-flex items-center gap-2 font-semibold text-sky-700 underline">
                    <Ticket className="h-4 w-4" aria-hidden /> Bilety i zamówienia
                  </Link>
                </div>

                {loadingPurchases ? (
                  <p role="status">Wczytuję zakupy promocji…</p>
                ) : purchaseError ? (
                  <p role="alert">Nie udało się pobrać zakupów promocji. Spróbuj ponownie później.</p>
                ) : purchaseHistory && purchaseHistory.length > 0 ? (
                  <div className="overflow-x-auto">
                    <table className="w-full">
                      <thead>
                        <tr className="border-b border-slate-200">
                          <th className="text-left py-3 px-4 text-sm font-medium text-slate-600">Wydarzenie</th>
                          <th className="text-left py-3 px-4 text-sm font-medium text-slate-600">Typ promocji</th>
                          <th className="text-left py-3 px-4 text-sm font-medium text-slate-600">Kwota</th>
                          <th className="text-left py-3 px-4 text-sm font-medium text-slate-600">Data zakupu</th>
                          <th className="text-left py-3 px-4 text-sm font-medium text-slate-600">Wygasa</th>
                          <th className="text-left py-3 px-4 text-sm font-medium text-slate-600">Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {purchaseHistory.map((purchase) => (
                          <tr key={purchase.id} className="border-b border-slate-200">
                            <td className="py-3 px-4 text-slate-900"><span>{purchase.event_title}</span>
                              {purchase.event_id && purchase.status === 'expired' && purchase.payment_status === 'paid' && (
                                <Link className="mt-1 block font-semibold text-sky-800 underline"
                                  href={`/moje-wydarzenia/${purchase.event_id}/promuj?raport=${purchase.id}`}>
                                  Wyniki promocji
                                </Link>
                              )}
                            </td>
                            <td className="py-3 px-4 text-slate-700">{purchase.promotion_type}</td>
                            <td className="py-3 px-4 text-sky-700 font-medium">{purchase.amount} PLN</td>
                            <td className="py-3 px-4 text-slate-600 text-sm">
                              {format(new Date(purchase.purchased_at), 'd.MM.yyyy', { locale: pl })}
                            </td>
                            <td className="py-3 px-4 text-slate-600 text-sm">
                              {format(new Date(purchase.expires_at), 'd.MM.yyyy', { locale: pl })}
                            </td>
                            <td className="py-3 px-4">
                              <span
                                className={`inline-flex items-center px-2 py-1 rounded text-xs font-medium ${
                                  purchaseStatusMap[purchase.status]?.className || 'bg-slate-100 text-slate-600'
                                }`}
                              >
                                {purchaseStatusMap[purchase.status]?.label || 'Wygasła'}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="text-center py-12">
                    <ShoppingBag className="w-12 h-12 text-slate-600 mx-auto mb-4" />
                    <p className="text-slate-600">Nie masz jeszcze żadnych zakupów promocji</p>
                  </div>
                )}
              </div>
            )}

            {/* Settings Tab */}
            {activeTab === 'settings' && (
              <div className="space-y-8">
                {/* Change Password */}
                <div className="bg-slate-50 rounded-xl p-4 sm:p-6 border border-slate-200">
                  <h3 className="text-lg font-semibold text-slate-900 mb-4 flex items-center gap-2">
                    <Key className="w-5 h-5 text-sky-700" />
                    Zmień hasło
                  </h3>
                  <p className="text-slate-600 text-sm mb-4">
                    Twoje bezpieczeństwo jest dla nas ważne. Regularna zmiana hasła to kluczowy krok w ochronie Twoich danych.
                  </p>

                  <form onSubmit={handleSubmitPassword(onSubmitPassword)} className="space-y-4">
                    <div>
                      <label htmlFor="profile-current-password" className="block text-sm font-medium text-slate-700 mb-2">
                        Aktualne hasło
                      </label>
                      <div className="relative">
                        <input
                          id="profile-current-password"
                          autoComplete="current-password"
                          type={showCurrentPassword ? 'text' : 'password'}
                          {...registerPassword('current_password', { required: 'Pole wymagane' })}
                          className={[account.field, account.password].join(' ')}
                        />
                        <button
                          type="button"
                          onClick={() => setShowCurrentPassword(!showCurrentPassword)}
                          aria-label={showCurrentPassword ? 'Ukryj hasło' : 'Pokaż hasło'}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-600 hover:text-sky-800"
                        >
                          {showCurrentPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                        </button>
                      </div>
                      {passwordErrors.current_password && (
                        <p className="text-sm text-red-700 mt-1">{passwordErrors.current_password.message}</p>
                      )}
                    </div>

                    <div>
                      <label htmlFor="profile-new-password" className="block text-sm font-medium text-slate-700 mb-2">
                        Nowe hasło
                      </label>
                      <div className="relative">
                        <input
                          id="profile-new-password"
                          autoComplete="new-password"
                          type={showNewPassword ? 'text' : 'password'}
                          {...registerPassword('new_password', {
                            required: 'Pole wymagane',
                            minLength: { value: 8, message: 'Minimum 8 znaków' }
                          })}
                          className={[account.field, account.password].join(' ')}
                        />
                        <button
                          type="button"
                          onClick={() => setShowNewPassword(!showNewPassword)}
                          aria-label={showNewPassword ? 'Ukryj hasło' : 'Pokaż hasło'}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-600 hover:text-sky-800"
                        >
                          {showNewPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                        </button>
                      </div>
                      {passwordErrors.new_password && (
                        <p className="text-sm text-red-700 mt-1">{passwordErrors.new_password.message}</p>
                      )}

                      {/* Password Strength */}
                      {newPassword && (
                        <div className="mt-2">
                          <div className="flex gap-1 mb-1">
                            {[...Array(5)].map((_, i) => (
                              <div
                                key={i}
                                className={`h-1.5 flex-1 rounded-full ${
                                  i < passwordStrength ? strengthColors[passwordStrength - 1] : 'bg-slate-200'
                                }`}
                              />
                            ))}
                          </div>
                          <p className="text-xs text-slate-600">
                            Siła hasła: {strengthLabels[Math.max(0, passwordStrength - 1)]}
                          </p>
                        </div>
                      )}
                    </div>

                    <div>
                      <label htmlFor="profile-confirm-password" className="block text-sm font-medium text-slate-700 mb-2">
                        Potwierdź nowe hasło
                      </label>
                      <input
                        id="profile-confirm-password"
                        autoComplete="new-password"
                        type="password"
                        {...registerPassword('confirm_password', {
                          required: 'Pole wymagane',
                          validate: value => value === newPassword || 'Hasła nie są identyczne'
                        })}
                        className={account.field}
                      />
                      {passwordErrors.confirm_password && (
                        <p className="text-sm text-red-700 mt-1">{passwordErrors.confirm_password.message}</p>
                      )}
                    </div>

                    <button
                      type="submit"
                      disabled={changePasswordMutation.isPending}
                      className={account.primary}
                    >
                      {changePasswordMutation.isPending ? 'Zapisywanie...' : 'Zmień hasło'}
                    </button>
                  </form>
                </div>

                {/* Connected Accounts */}
                <div className="bg-slate-50 rounded-xl p-4 sm:p-6 border border-slate-200">
                  <h3 className="text-lg font-semibold text-slate-900 mb-4">Połączone konta</h3>

                  <div className="space-y-3">
                    <div className="flex items-center justify-between flex-wrap gap-3 p-4 bg-white rounded-lg">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-white rounded-full flex items-center justify-center shadow-sm">
                          <svg className="w-5 h-5" viewBox="0 0 24 24">
                            <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                            <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                            <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                            <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
                          </svg>
                        </div>
                        <div>
                          <p className="font-medium text-slate-900">Google</p>
                          <p className="text-sm text-slate-600">Logowanie przez Google</p>
                        </div>
                      </div>
                      <button className="inline-flex items-center gap-2 px-4 py-2 bg-red-50 hover:bg-red-100 text-red-800 border border-red-200 rounded-lg transition-colors text-sm">
                        Połącz z Google
                      </button>
                    </div>
                  </div>

                  {/* Link do zarządzania kontami - funkcja w przygotowaniu */}
                  <span
                    className="inline-flex items-center gap-2 mt-4 text-slate-500 text-sm cursor-not-allowed"
                    title="Funkcja w przygotowaniu"
                  >
                    Zarządzaj połączonymi kontami
                    <ExternalLink className="w-4 h-4" />
                  </span>
                </div>

                {/* Delete Account */}
                <div className="bg-red-50 rounded-xl p-4 sm:p-6 border border-red-200">
                  <h3 className="text-lg font-semibold text-red-800 mb-2 flex items-center gap-2">
                    <Trash2 className="w-5 h-5" />
                    Usunięcie konta
                  </h3>
                  <p className="text-slate-700 text-sm mb-4">
                    <strong className="text-red-800">Uwaga:</strong> usunięcie konta jest nieodwracalne.
                    Wszystkie Twoje dane, wydarzenia i pliki zostaną trwale usunięte z systemu.
                  </p>

                  {!showDeleteConfirm ? (
                    <button
                      onClick={() => setShowDeleteConfirm(true)}
                      className="inline-flex items-center gap-2 px-4 py-2 bg-red-700 hover:bg-red-800 text-white font-medium rounded-lg transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                      Usuń konto
                    </button>
                  ) : (
                    <div className="bg-white rounded-lg p-4">
                      <p className="text-slate-900 font-medium mb-3">Czy na pewno chcesz usunąć konto?</p>
                      <div className="mb-4">
                        <label htmlFor="profile-delete-password" className="block text-sm font-medium text-slate-700 mb-2">
                          Potwierdź hasłem
                        </label>
                        <div className="relative">
                          <input
                            id="profile-delete-password"
                            autoComplete="current-password"
                            type={showDeletePassword ? 'text' : 'password'}
                            value={deletePassword}
                            onChange={(e) => setDeletePassword(e.target.value)}
                            placeholder="Wpisz aktualne hasło"
                            className={[account.field, account.password].join(' ')}
                          />
                          <button
                            type="button"
                            onClick={() => setShowDeletePassword((v) => !v)}
                            aria-label={showDeletePassword ? 'Ukryj hasło' : 'Pokaż hasło'}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-600 hover:text-sky-800"
                          >
                            {showDeletePassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                          </button>
                        </div>
                      </div>
                      <div className="flex gap-3">
                        <button
                          onClick={() => {
                            if (!deletePassword.trim()) {
                              toast.error('Podaj hasło, aby usunąć konto');
                              return;
                            }
                            deleteAccountMutation.mutate(deletePassword);
                          }}
                          disabled={deleteAccountMutation.isPending}
                          className="inline-flex items-center gap-2 px-4 py-2 bg-red-700 hover:bg-red-800 text-white font-medium rounded-lg transition-colors"
                        >
                          {deleteAccountMutation.isPending ? 'Usuwanie...' : 'Tak, usuń konto'}
                        </button>
                        <button
                          onClick={() => {
                            setShowDeleteConfirm(false);
                            setDeletePassword('');
                          }}
                          className={account.secondary}
                        >
                          Anuluj
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
