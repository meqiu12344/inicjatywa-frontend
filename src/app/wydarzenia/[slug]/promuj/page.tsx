'use client';

import { use, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { notFound, useRouter, useSearchParams } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { 
  Sparkles, Crown, Medal, Star, Check, ArrowLeft, ArrowRight,
  TrendingUp, Eye, MousePointer, Users, AlertTriangle,
  Info, Shield, Clock, CheckCircle, XCircle, PartyPopper
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { getErrorMessage } from '@/lib/api/client';
import { useEvent } from '@/hooks/useEvents';
import { promotionLevel, promotionLogin, withPromotionPlan } from '@/lib/promotionSelection';
import { PromotionOptions, useEventPromotion, levelColors } from '@/components/events/PromotionOptions';
import { canPromote, getStatusLabel } from '@/lib/eventUtils';

interface PromoteEventPageProps {
  params: Promise<{ slug: string }>;
}

const levelIcons = {
  bronze: Medal,
  silver: Star,
  gold: Crown,
};

const benefits = [
  {
    icon: Eye,
    title: 'Większa widoczność',
    description: 'Twoje wydarzenie będzie wyświetlane w sekcji promowanych na stronie głównej i w wynikach wyszukiwania.',
  },
  {
    icon: TrendingUp,
    title: 'Więcej uczestników',
    description: 'Promowane wydarzenia notują średnio 3x więcej wyświetleń i 2x więcej rejestracji.',
  },
  {
    icon: MousePointer,
    title: 'Szczegółowe statystyki',
    description: 'Śledź skuteczność promocji dzięki statystykom wyświetleń, kliknięć i współczynnika konwersji.',
  },
  {
    icon: Users,
    title: 'Dotarcie do społeczności',
    description: 'Twoje wydarzenie dotrze do tysięcy katolików szukających inspirujących spotkań.',
  },
];

export default function PromoteEventPage({ params }: PromoteEventPageProps) {
  const resolvedParams = use(params);
  const slug = resolvedParams.slug;
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  
  const status = searchParams.get('status');
  const level = searchParams.get('level');
  
  const { data: event, isLoading: eventLoading, error: eventError } = useEvent(slug);
  const { isAuthenticated, user, isOrganizer, isLoading: authLoading } = useAuth();
  const requested = promotionLevel(searchParams.get('plan'));

  // Refetch data after payment success
  useEffect(() => {
    if (status === 'success') {
      // Invalidate queries to refetch fresh data
      queryClient.invalidateQueries({ queryKey: ['event-promotion'] });
      queryClient.invalidateQueries({ queryKey: ['event', slug] });
    }
  }, [status, slug, queryClient]);

  const isOwner = user && (user.is_staff || user.id === event?.user?.id);
  const canPromoteEvent = isOwner && (isOrganizer || user?.is_staff);
  const { data: promoData, isLoading: promoLoading, refetch: refetchPromo, isFetching, error } =
    useEventPromotion(event?.id, isAuthenticated && canPromoteEvent ? user?.id : undefined);

  const isLoading = eventLoading || promoLoading || authLoading;

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-slate-50 to-white flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-indigo-600"></div>
      </div>
    );
  }

  if (eventError || !event) {
    notFound();
  }

  // Show success message after payment
  if (status === 'success' && promoData?.active_promotion && promoData.active_promotion.level === level) {
    const levelName = level === 'gold' ? 'Gold' : level === 'silver' ? 'Silver' : 'Bronze';
    const LevelIcon = level === 'gold' ? Crown : level === 'silver' ? Star : Medal;
    const levelColor = levelColors[level as keyof typeof levelColors] || 'from-indigo-500 to-purple-600';
    
    return (
      <div className="min-h-screen bg-gradient-to-b from-slate-50 to-white">
        <div className="container-custom py-16">
          <div className="max-w-2xl mx-auto text-center">
            <div className="mb-8">
              <div className="relative inline-block">
                <div className={`w-24 h-24 bg-gradient-to-r ${levelColor} rounded-full flex items-center justify-center mx-auto mb-4`}>
                  <LevelIcon className="w-12 h-12 text-black" />
                </div>
                <div className="absolute -bottom-2 -right-2 w-10 h-10 bg-emerald-500 rounded-full flex items-center justify-center">
                  <Check className="w-6 h-6 text-black" />
                </div>
              </div>
            </div>
            
            <PartyPopper className="w-12 h-12 text-amber-500 mx-auto mb-4" />
            <h1 className="text-3xl font-bold text-slate-900 mb-4">Płatność zakończona pomyślnie!</h1>
            <p className="text-lg text-slate-600 mb-2">
              Twoja promocja <strong className="text-indigo-600">{levelName}</strong> jest aktywna.
            </p>
            <p className="text-slate-500 mb-8">
              Wydarzenie &quot;{event.title}&quot; będzie teraz widoczne w sekcji promowanych.
            </p>
            
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-6 mb-8 text-left">
              <h3 className="font-semibold text-emerald-900 mb-3 flex items-center gap-2">
                <CheckCircle className="w-5 h-5" />
                Co zostało aktywowane:
              </h3>
              <ul className="space-y-2 text-emerald-800 text-sm">
                <li className="flex items-center gap-2">
                  <Check className="w-4 h-4 text-emerald-600" />
                  Wyświetlanie w sekcji promowanych na stronie głównej
                </li>
                {(level === 'silver' || level === 'gold') && (
                  <li className="flex items-center gap-2">
                    <Check className="w-4 h-4 text-emerald-600" />
                    Priorytetowa pozycja w wynikach wyszukiwania
                  </li>
                )}
                {level === 'gold' && (
                  <>
                    <li className="flex items-center gap-2">
                      <Check className="w-4 h-4 text-emerald-600" />
                      Baner na stronie głównej
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="w-4 h-4 text-emerald-600" />
                      Wyróżnienie w cotygodniowym newsletterze
                    </li>
                  </>
                )}
                <li className="flex items-center gap-2">
                  <Check className="w-4 h-4 text-emerald-600" />
                  Statystyki promocji (wyświetlenia, kliknięcia, CTR)
                </li>
                <li className="flex items-center gap-2">
                  <Check className="w-4 h-4 text-emerald-600" />
                  Odznaka {levelName} przy wydarzeniu
                </li>
              </ul>
            </div>
            
            <div className="flex gap-4 justify-center">
              <Link
                href={`/wydarzenia/${slug}`}
                className="btn-primary inline-flex items-center gap-2"
              >
                <Eye className="w-4 h-4" />
                Zobacz wydarzenie
              </Link>
              <Link
                href={`/moje-wydarzenia/${event.id}/statystyki`}
                className="btn-outline inline-flex items-center gap-2"
              >
                <TrendingUp className="w-4 h-4" />
                Statystyki
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Show cancel message
  if (status === 'cancel') {
    return (
      <div className="min-h-screen bg-gradient-to-b from-slate-50 to-white">
        <div className="container-custom py-16">
          <div className="max-w-2xl mx-auto text-center">
            <XCircle className="w-16 h-16 text-amber-500 mx-auto mb-4" />
            <h1 className="text-3xl font-bold text-slate-900 mb-4">Płatność anulowana</h1>
            <p className="text-lg text-slate-600 mb-8">
              Płatność została anulowana. Możesz spróbować ponownie wybierając pakiet poniżej.
            </p>
            <button
              onClick={() => router.replace(withPromotionPlan(`/wydarzenia/${encodeURIComponent(slug)}/promuj`, requested))}
              className="btn-primary inline-flex items-center gap-2"
            >
              Spróbuj ponownie
            </button>
          </div>
        </div>
      </div>
    );
  }
  
  if (!isAuthenticated || !isOwner) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-slate-50 to-white">
        <div className="container-custom py-16">
          <div className="max-w-2xl mx-auto text-center">
            <AlertTriangle className="w-16 h-16 text-amber-500 mx-auto mb-4" />
            <h1 className="text-3xl font-bold text-slate-900 mb-4">Brak uprawnień</h1>
            <p className="text-lg text-slate-600 mb-8">
              Tylko właściciel wydarzenia może promować to wydarzenie.
            </p>
            {!isAuthenticated && <Link href={promotionLogin(withPromotionPlan(`/wydarzenia/${encodeURIComponent(slug)}/promuj`, requested))}
              className="mb-4 block text-indigo-700 hover:underline">Zaloguj się</Link>}
            <Link
              href={`/wydarzenia/${slug}`}
              className="btn-primary inline-flex items-center gap-2"
            >
              <ArrowLeft className="w-4 h-4" />
              Powrót do wydarzenia
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (!canPromoteEvent) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-slate-50 to-white">
        <div className="container-custom py-16">
          <div className="max-w-2xl mx-auto text-center">
            <AlertTriangle className="w-16 h-16 text-amber-500 mx-auto mb-4" />
            <h1 className="text-3xl font-bold text-slate-900 mb-4">Tylko dla organizatorów</h1>
            <p className="text-lg text-slate-600 mb-8">
              Promowanie wydarzeń jest dostępne wyłącznie dla zweryfikowanych organizatorów.
              Złóż wniosek o status organizatora, aby odblokować tę funkcję.
            </p>
            <div className="flex gap-4 justify-center">
              <Link
                href="/zostan-organizatorem"
                className="btn-primary inline-flex items-center gap-2"
              >
                Zostań organizatorem
              </Link>
              <Link
                href={`/wydarzenia/${slug}`}
                className="btn-outline inline-flex items-center gap-2"
              >
                <ArrowLeft className="w-4 h-4" />
                Powrót do wydarzenia
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (event.status !== 'public') {
    // Używamy logiki z eventUtils do sprawdzenia możliwości promocji
    const promoteCheck = canPromote(event);
    
    return (
      <div className="min-h-screen bg-gradient-to-b from-slate-50 to-white">
        <div className="container-custom py-16">
          <div className="max-w-2xl mx-auto text-center">
            <AlertTriangle className="w-16 h-16 text-amber-500 mx-auto mb-4" />
            <h1 className="text-3xl font-bold text-slate-900 mb-4">Wydarzenie niedostępne do promocji</h1>
            <p className="text-lg text-slate-600 mb-8">
              {promoteCheck.reason || `Tylko publiczne wydarzenia mogą być promowane. Twoje wydarzenie ma status: `}
              <strong>{getStatusLabel(event.status)}</strong>.
            </p>
            <div className="flex gap-4 justify-center">
              <Link
                href={`/wydarzenia/${slug}/edytuj`}
                className="btn-primary inline-flex items-center gap-2"
              >
                Edytuj wydarzenie
              </Link>
              <Link
                href={`/wydarzenia/${slug}`}
                className="btn-outline inline-flex items-center gap-2"
              >
                <ArrowLeft className="w-4 h-4" />
                Powrót
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (error || !promoData) return (
    <div className="container-custom space-y-4 py-16 text-center">
      <h1 className="text-xl font-bold text-slate-950">Nie udało się pobrać statusu promocji</h1>
      {error && <p className="text-slate-700">{getErrorMessage(error)}</p>}
      <button type="button" onClick={() => void refetchPromo()} className="text-indigo-700 hover:underline">Spróbuj ponownie</button>
    </div>
  );

  const options = <PromotionOptions key={event.id} requested={requested}
    data={promoData} refresh={refetchPromo} refreshing={isFetching} />;

  // Show active promotion info
  if (promoData?.is_promoted && promoData.active_promotion) {
    const Icon = levelIcons[promoData.active_promotion.level as keyof typeof levelIcons] || Star;
    const color = levelColors[promoData.active_promotion.level as keyof typeof levelColors] || 'from-indigo-500 to-purple-600';
    
    return (
      <div className="min-h-screen bg-gradient-to-b from-slate-50 to-white">
        <div className="container-custom py-16">
          <Link
            href={`/wydarzenia/${slug}`}
            className="inline-flex items-center gap-2 text-slate-600 hover:text-slate-900 mb-8 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Powrót do wydarzenia
          </Link>

          <div className={`bg-gradient-to-r ${color} rounded-2xl p-8 text-black mb-8`}>
            <div className="flex items-center gap-4 mb-6">
              <Icon className="w-12 h-12" />
              <div>
                <h1 className="text-3xl font-bold">Wydarzenie jest już promowane!</h1>
                <p className="text-black/80 mt-1">
                  Pakiet {promoData.active_promotion.level.charAt(0).toUpperCase() + promoData.active_promotion.level.slice(1)}
                </p>
              </div>
            </div>
            
            <div className="bg-white/10 rounded-xl p-6">
              <div className="flex items-center gap-3 mb-4">
                <Clock className="w-6 h-6" />
                <span className="text-xl font-semibold">
                  Pozostało {promoData.active_promotion.days_remaining} dni
                </span>
              </div>
              <p className="text-black/80">
                Promocja wygasa: {new Date(promoData.active_promotion.end_date).toLocaleDateString('pl-PL', {
                  day: 'numeric',
                  month: 'long',
                  year: 'numeric',
                })}
              </p>
            </div>
          </div>

          <div className="grid md:grid-cols-2 gap-6 max-w-4xl">
            <Link
              href={`/moje-wydarzenia/${event.id}/statystyki`}
              className="bg-white rounded-xl p-6 border border-slate-200 hover:border-indigo-300 hover:shadow-lg transition-all flex items-center gap-4"
            >
              <div className="w-12 h-12 bg-indigo-100 rounded-xl flex items-center justify-center">
                <TrendingUp className="w-6 h-6 text-indigo-600" />
              </div>
              <div>
                <h3 className="font-semibold text-slate-900">Zobacz statystyki</h3>
                <p className="text-slate-600 text-sm">Sprawdź skuteczność promocji</p>
              </div>
              <ArrowRight className="w-5 h-5 text-slate-400 ml-auto" />
            </Link>

            <Link
              href={`/wydarzenia/${slug}`}
              className="bg-white rounded-xl p-6 border border-slate-200 hover:border-indigo-300 hover:shadow-lg transition-all flex items-center gap-4"
            >
              <div className="w-12 h-12 bg-emerald-100 rounded-xl flex items-center justify-center">
                <Eye className="w-6 h-6 text-emerald-600" />
              </div>
              <div>
                <h3 className="font-semibold text-slate-900">Zobacz wydarzenie</h3>
                <p className="text-slate-600 text-sm">Jak widzą je użytkownicy</p>
              </div>
              <ArrowRight className="w-5 h-5 text-slate-400 ml-auto" />
            </Link>
          </div>

          <div className="max-w-4xl mt-8">{options}</div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 to-white">
      {/* Header */}
      <div className="bg-gradient-to-r from-indigo-600 to-purple-600 text-white">
        <div className="container-custom py-16">
          <Link
            href={`/wydarzenia/${slug}`}
            className="inline-flex items-center gap-2 text-white/80 hover:text-white mb-6 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Powrót do wydarzenia
          </Link>
          
          <div className="flex items-start gap-8">
            {event.image && (
              <div className="hidden md:block w-48 h-32 rounded-xl overflow-hidden flex-shrink-0">
                <Image
                  src={event.image}
                  alt={event.title}
                  width={192}
                  height={128}
                  className="w-full h-full object-cover"
                />
              </div>
            )}
            <div className="flex-1">
              <div className="flex items-center gap-3 mb-4">
                <Sparkles className="w-8 h-8" />
                <h1 className="text-2xl font-bold sm:text-4xl">Promuj swoje wydarzenie</h1>
              </div>
              <p className="text-xl text-white/90 mb-2 [overflow-wrap:anywhere]">{event.title}</p>
              <p className="text-white/80">
                Zwiększ widoczność swojego wydarzenia i dotrzyj do szerszej społeczności katolickiej w Polsce
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Info Box */}
      <div className="container-custom -mt-8">
        <div className="bg-blue-50 border border-blue-200 rounded-xl p-6 flex items-start gap-4 max-w-4xl mx-auto">
          <Info className="w-6 h-6 text-blue-600 flex-shrink-0 mt-0.5" />
          <div>
            <h3 className="font-semibold text-blue-900 mb-1">Jak działa promocja?</h3>
            <p className="text-blue-800 text-sm">
              Po wybraniu pakietu i dokonaniu płatności, Twoje wydarzenie zostanie oznaczone specjalną odznaką 
              i będzie wyświetlane w sekcjach promowanych na stronie głównej oraz w wynikach wyszukiwania. 
              Dodatkowo otrzymasz dostęp do szczegółowych statystyk.
            </p>
          </div>
        </div>
      </div>

      {/* Pricing Plans */}
      <div className="container-custom py-16">
        <div className="text-center mb-12">
          <h2 className="text-3xl font-bold text-slate-900 mb-4">Wybierz pakiet promocji</h2>
          <p className="text-lg text-slate-600 max-w-2xl mx-auto">
            Wszystkie pakiety zawierają pełną obsługę i możliwość śledzenia statystyk
          </p>
        </div>

        <div className="max-w-6xl mx-auto mb-20">{options}</div>

        {/* Benefits Section */}
        <div className="max-w-6xl mx-auto">
          <h3 className="text-2xl font-bold text-slate-900 text-center mb-12">
            Korzyści z promocji wydarzenia
          </h3>
          
          <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6">
            {benefits.map((benefit, idx) => (
              <div key={idx} className="bg-white rounded-xl p-6 border border-slate-200">
                <div className="w-12 h-12 bg-indigo-100 rounded-xl flex items-center justify-center mb-4">
                  <benefit.icon className="w-6 h-6 text-indigo-600" />
                </div>
                <h4 className="font-semibold text-slate-900 mb-2">{benefit.title}</h4>
                <p className="text-slate-600 text-sm">{benefit.description}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Security Info */}
        <div className="max-w-4xl mx-auto mt-16">
          <div className="bg-slate-50 rounded-xl p-8 border border-slate-200">
            <div className="flex items-start gap-4">
              <Shield className="w-6 h-6 text-slate-600 flex-shrink-0 mt-1" />
              <div>
                <h4 className="font-semibold text-slate-900 mb-2">Bezpieczne płatności</h4>
                <p className="text-slate-600 text-sm">
                  Wszystkie transakcje są zabezpieczone i przetwarzane przez zaufanych partnerów płatniczych. 
                  Twoje dane są chronione zgodnie z najwyższymi standardami bezpieczeństwa.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
