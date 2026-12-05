'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import toast from 'react-hot-toast';
import {
  Heart,
  Gift,
  Users,
  Church,
  BookOpen,
  Sparkles,
  Loader2,
  ArrowRight,
  Mail,
  ShieldCheck,
  Info,
} from 'lucide-react';
import { getErrorMessage } from '@/lib/api/client';
import { DONATION_MAX_AMOUNT, DONATION_MIN_AMOUNT, paymentsApi } from '@/lib/api/payments';
import { useAuthStore } from '@/stores/authStore';

const QUICK_AMOUNTS = [10, 20, 50, 100];

const BENEFITS = [
  {
    icon: Church,
    title: 'Wsparcie Parafii',
    description: 'Pomagamy parafiom w organizacji wydarzeń i docieraniu do wiernych'
  },
  {
    icon: Users,
    title: 'Budowanie Wspólnoty',
    description: 'Łączymy katolików z całej Polski poprzez wydarzenia religijne'
  },
  {
    icon: BookOpen,
    title: 'Edukacja i Formacja',
    description: 'Wspieramy rekolekcje, warsztaty i spotkania formacyjne'
  },
  {
    icon: Gift,
    title: 'Darmowy Dostęp',
    description: 'Utrzymujemy platformę bezpłatną dla wszystkich użytkowników'
  }
];

const formatAmount = (amount: number) =>
  new Intl.NumberFormat('pl-PL', { style: 'currency', currency: 'PLN', minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(amount);

export default function DonationsPage() {
  const userEmail = useAuthStore((state) => state.user?.email);
  const [selectedAmount, setSelectedAmount] = useState<number | null>(50);
  const [customAmount, setCustomAmount] = useState<string>('');
  const [email, setEmail] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errors, setErrors] = useState<{ amount?: string }>({});
  const [cancelled, setCancelled] = useState(false);

  // Powrót ze Stripe przyciskiem „Wróć” — bez useSearchParams, żeby strona została statyczna.
  useEffect(() => {
    setCancelled(new URLSearchParams(window.location.search).get('anulowano') === '1');
  }, []);

  useEffect(() => {
    if (userEmail) setEmail((current) => current || userEmail);
  }, [userEmail]);

  const finalAmount = customAmount ? parseFloat(customAmount.replace(',', '.')) : selectedAmount;

  const handleQuickAmountSelect = (amount: number) => {
    setSelectedAmount(amount);
    setCustomAmount('');
    setErrors({});
  };

  const handleCustomAmountChange = (value: string) => {
    setCustomAmount(value);
    setSelectedAmount(null);
    setErrors({});
  };

  const validateForm = (): boolean => {
    const newErrors: { amount?: string } = {};

    if (!finalAmount || Number.isNaN(finalAmount) || finalAmount <= 0) {
      newErrors.amount = 'Wybierz lub wpisz kwotę darowizny';
    } else if (finalAmount < DONATION_MIN_AMOUNT) {
      newErrors.amount = `Minimalna kwota darowizny to ${DONATION_MIN_AMOUNT} zł`;
    } else if (finalAmount > DONATION_MAX_AMOUNT) {
      newErrors.amount = 'Maksymalna kwota darowizny to 10 000 zł';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async () => {
    if (!validateForm() || !finalAmount) return;

    setIsLoading(true);
    try {
      const { checkout_url } = await paymentsApi.createDonation(finalAmount, email.trim() || undefined);
      window.location.href = checkout_url;
    } catch (error) {
      toast.error(getErrorMessage(error, 'Nie udało się rozpocząć płatności. Spróbuj ponownie.'));
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-900 via-gray-800 to-gray-900">
      {/* Hero Section */}
      <div className="relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-r from-rose-500/10 via-pink-500/10 to-amber-500/10" />
        <div className="absolute top-20 left-10 w-72 h-72 bg-rose-500/20 rounded-full blur-3xl" />
        <div className="absolute bottom-10 right-10 w-96 h-96 bg-amber-500/10 rounded-full blur-3xl" />

        <div className="relative max-w-6xl mx-auto px-4 pt-16 pb-12">
          <div className="text-center">
            <div className="inline-flex items-center justify-center w-20 h-20 rounded-full bg-gradient-to-br from-rose-500 to-pink-600 mb-6 shadow-lg shadow-rose-500/30">
              <Heart className="w-10 h-10 text-white" fill="currentColor" />
            </div>
            <h1 className="text-4xl md:text-5xl font-bold text-white mb-4">
              Wesprzyj Inicjatywę{' '}
              <span className="bg-gradient-to-r from-rose-400 via-pink-400 to-amber-400 bg-clip-text text-transparent">
                Katolicką
              </span>
            </h1>
            <p className="text-lg text-gray-300 max-w-2xl mx-auto">
              Twoja darowizna pomaga nam rozwijać platformę, wspierać parafie i organizatorów
              w dotarciu do katolików z całej Polski. Każda złotówka ma znaczenie!
            </p>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="max-w-6xl mx-auto px-4 pb-16">
        {cancelled && (
          <div role="status" className="mb-6 flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-amber-200">
            <Info className="w-5 h-5 mt-0.5 flex-shrink-0" />
            <p>Płatność została przerwana i nic nie zostało pobrane. Możesz spróbować ponownie.</p>
          </div>
        )}

        <div className="grid lg:grid-cols-3 gap-8">
          {/* Donation Form */}
          <div className="lg:col-span-2">
            <div className="bg-gray-800/50 backdrop-blur-sm rounded-2xl border border-gray-700/50 p-6 md:p-8">
              {/* Amount Selection */}
              <div className="mb-8">
                <h2 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-amber-400" />
                  Wybierz kwotę
                </h2>

                <div className="grid grid-cols-4 gap-3 mb-4" role="group" aria-label="Szybki wybór kwoty">
                  {QUICK_AMOUNTS.map((amount) => (
                    <button
                      key={amount}
                      type="button"
                      onClick={() => handleQuickAmountSelect(amount)}
                      aria-pressed={selectedAmount === amount && !customAmount}
                      className={`py-4 px-3 rounded-xl font-bold text-lg transition-all duration-200 ${
                        selectedAmount === amount && !customAmount
                          ? 'bg-gradient-to-r from-rose-500 to-pink-500 text-white shadow-lg shadow-rose-500/30 scale-105'
                          : 'bg-gray-700/50 text-gray-300 hover:bg-gray-700 border border-gray-600'
                      }`}
                    >
                      {amount} zł
                    </button>
                  ))}
                </div>

                <label htmlFor="donation-amount" className="sr-only">Inna kwota w złotych</label>
                <div className="relative">
                  <input
                    id="donation-amount"
                    type="number"
                    inputMode="decimal"
                    value={customAmount}
                    onChange={(e) => handleCustomAmountChange(e.target.value)}
                    placeholder="Inna kwota..."
                    min={DONATION_MIN_AMOUNT}
                    max={DONATION_MAX_AMOUNT}
                    step="1"
                    aria-invalid={!!errors.amount}
                    aria-describedby={errors.amount ? 'donation-amount-error' : undefined}
                    className={`w-full px-4 py-4 bg-gray-700/50 border rounded-xl text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-rose-500 transition-all ${
                      customAmount ? 'border-rose-500' : 'border-gray-600'
                    } ${errors.amount ? 'border-red-500 ring-2 ring-red-500/50' : ''}`}
                  />
                  <span className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-400 font-medium">
                    PLN
                  </span>
                </div>

                {errors.amount && (
                  <p id="donation-amount-error" className="mt-2 text-red-400 text-sm">{errors.amount}</p>
                )}
              </div>

              {/* Email */}
              <div className="mb-8">
                <label htmlFor="donation-email" className="text-lg font-semibold text-white mb-2 flex items-center gap-2">
                  <Mail className="w-5 h-5 text-pink-400" />
                  E-mail (opcjonalnie)
                </label>
                <p className="text-sm text-gray-400 mb-3">Wyślemy na niego podziękowanie i potwierdzenie wpłaty.</p>
                <input
                  id="donation-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="twoj@email.pl"
                  className="w-full px-4 py-4 bg-gray-700/50 border border-gray-600 rounded-xl text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-rose-500"
                />
              </div>

              {/* Summary & Submit */}
              <div className="bg-gradient-to-r from-gray-700/50 to-gray-700/30 rounded-xl p-6 mb-6">
                <div className="flex justify-between items-center">
                  <span className="text-gray-300">Kwota darowizny (jednorazowo):</span>
                  <span className="text-2xl font-bold text-white">
                    {formatAmount(finalAmount && !Number.isNaN(finalAmount) ? finalAmount : 0)}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleSubmit}
                disabled={isLoading || !finalAmount}
                className="w-full py-4 px-6 bg-gradient-to-r from-rose-500 via-pink-500 to-rose-600 hover:from-rose-600 hover:via-pink-600 hover:to-rose-700 text-white font-bold text-lg rounded-xl transition-all duration-200 flex items-center justify-center gap-3 disabled:opacity-50 disabled:cursor-not-allowed shadow-lg shadow-rose-500/30 hover:shadow-rose-500/50"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    Przekierowanie do płatności...
                  </>
                ) : (
                  <>
                    Przejdź do płatności
                    <ArrowRight className="w-5 h-5" />
                  </>
                )}
              </button>

              <p className="text-center text-gray-500 text-sm mt-4">
                🔒 Płatność kartą lub BLIK-iem obsługuje Stripe — nie przechowujemy danych karty.
              </p>
            </div>
          </div>

          {/* Sidebar */}
          <div className="space-y-6">
            <div className="bg-gray-800/50 backdrop-blur-sm rounded-2xl border border-gray-700/50 p-6">
              <h2 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-emerald-400" />
                Jak to działa?
              </h2>
              <ol className="space-y-3 text-sm text-gray-300 list-decimal list-inside">
                <li>Wybierz kwotę od {DONATION_MIN_AMOUNT} zł do 10 000 zł.</li>
                <li>Zapłać kartą lub BLIK-iem na bezpiecznej stronie Stripe.</li>
                <li>Wrócisz do nas, a jeśli podasz e-mail — dostaniesz podziękowanie.</li>
              </ol>
            </div>

            <div className="bg-gradient-to-br from-rose-500/10 to-amber-500/10 rounded-2xl border border-rose-500/20 p-6 text-center">
              <Heart className="w-12 h-12 text-rose-400 mx-auto mb-3" fill="currentColor" />
              <p className="text-gray-300">
                Dziękujemy, że pomagasz utrzymać portal bezpłatnym dla parafii, organizatorów i wiernych.
              </p>
            </div>
          </div>
        </div>

        {/* Benefits Section */}
        <div className="mt-16">
          <h2 className="text-2xl md:text-3xl font-bold text-white text-center mb-4">
            Na co przeznaczamy Twoje wsparcie?
          </h2>
          <p className="text-gray-400 text-center max-w-2xl mx-auto mb-10">
            Każda złotówka jest wykorzystywana z rozwagą, aby wspierać rozwój
            katolickiej wspólnoty w Polsce.
          </p>

          <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6">
            {BENEFITS.map((benefit, index) => (
              <div
                key={index}
                className="bg-gray-800/50 backdrop-blur-sm rounded-2xl border border-gray-700/50 p-6 hover:border-rose-500/50 transition-all duration-300 group"
              >
                <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-rose-500/20 to-pink-500/20 flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
                  <benefit.icon className="w-6 h-6 text-rose-400" />
                </div>
                <h3 className="text-lg font-semibold text-white mb-2">{benefit.title}</h3>
                <p className="text-gray-400 text-sm">{benefit.description}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Back Link */}
        <div className="text-center mt-12">
          <Link
            href="/"
            className="text-gray-400 hover:text-rose-400 transition-colors inline-flex items-center gap-2"
          >
            ← Wróć na stronę główną
          </Link>
        </div>
      </div>
    </div>
  );
}
