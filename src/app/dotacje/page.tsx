'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import toast from 'react-hot-toast';
import { LightPage, account, light } from '@/components/account/LightPage';
import styles from './Donation.module.css';
import {
  Heart,
  Gift,
  Users,
  Church,
  BookOpen,
  ArrowLeft,
  Loader2,
  ArrowRight,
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
    title: 'Wsparcie parafii',
    description: 'Pomagamy parafiom w organizacji wydarzeń i docieraniu do wiernych'
  },
  {
    icon: Users,
    title: 'Budowanie wspólnoty',
    description: 'Łączymy katolików z całej Polski poprzez wydarzenia religijne'
  },
  {
    icon: BookOpen,
    title: 'Edukacja i formacja',
    description: 'Wspieramy rekolekcje, warsztaty i spotkania formacyjne'
  },
  {
    icon: Gift,
    title: 'Bezpłatny dostęp',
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
    <LightPage
      title="Wesprzyj Inicjatywę Katolicką"
      description="Dzięki Twojemu wsparciu parafie i organizatorzy mogą bezpłatnie docierać do uczestników w całej Polsce."
      art="donation"
      width="medium"
    >
      <div className={light.stack}>
        {cancelled && (
          <div role="status" className={light.info}>
            <Info size={19} className="mt-0.5" aria-hidden="true" />
            <p>Płatność została przerwana. Możesz spróbować ponownie.</p>
          </div>
        )}
        <div className={styles.columns}>
          <section className={`${light.panel} ${light.form}`} aria-labelledby="amount-title">
            <h2 id="amount-title" className="text-xl font-semibold">Wybierz kwotę</h2>
            <div className={styles.amounts} role="group" aria-label="Szybki wybór kwoty">
              {QUICK_AMOUNTS.map((amount) => (
                <button
                  key={amount}
                  type="button"
                  onClick={() => handleQuickAmountSelect(amount)}
                  aria-pressed={selectedAmount === amount && !customAmount}
                >
                  {amount} zł
                </button>
              ))}
            </div>
            <div>
              <label htmlFor="donation-amount" className={light.label}>Inna kwota w złotych</label>
              <div className={styles.custom}>
                <input
                  id="donation-amount"
                  type="number"
                  inputMode="decimal"
                  value={customAmount}
                  onChange={(e) => handleCustomAmountChange(e.target.value)}
                  placeholder={`Od ${DONATION_MIN_AMOUNT} do 10 000`}
                  min={DONATION_MIN_AMOUNT}
                  max={DONATION_MAX_AMOUNT}
                  step="1"
                  aria-invalid={!!errors.amount}
                  aria-describedby={errors.amount ? 'donation-amount-error' : undefined}
                  className={light.input}
                />
                <span aria-hidden="true">PLN</span>
              </div>
              {errors.amount && (
                <p id="donation-amount-error" role="alert" className="mt-2 text-sm text-rose-700">{errors.amount}</p>
              )}
            </div>
            <div>
              <label htmlFor="donation-email" className={light.label}>E-mail (opcjonalnie)</label>
              <input
                id="donation-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="twoj@email.pl"
                aria-describedby="email-hint"
                className={light.input}
              />
              <p id="email-hint" className="mt-2 text-sm text-slate-600">Wyślemy na niego podziękowanie i potwierdzenie wpłaty.</p>
            </div>
            <div className={styles.summary} aria-live="polite" aria-atomic="true">
              <span>Jednorazowa darowizna</span>
              <strong>{formatAmount(finalAmount && !Number.isNaN(finalAmount) ? finalAmount : 0)}</strong>
            </div>
            <button type="button" onClick={handleSubmit} disabled={isLoading || !finalAmount} className={`${account.primary} ${styles.submit}`}>
              {isLoading ? (
                <><Loader2 size={19} className="animate-spin" aria-hidden="true" />Przekierowanie do płatności…</>
              ) : (
                <>Przejdź do płatności <ArrowRight size={19} aria-hidden="true" /></>
              )}
            </button>
            <p className="flex items-start gap-2 text-sm text-slate-600">
              <ShieldCheck className="text-emerald-700" size={20} aria-hidden="true" />
              Płatność kartą lub BLIK-iem obsługuje Stripe. Nie przechowujemy danych karty.
            </p>
          </section>

          <aside className={light.stack}>
            <div className={light.panel}>
              <h2 className="text-lg font-semibold">Jak to działa?</h2>
              <ol className={styles.steps}>
                <li>Wybierz kwotę od {DONATION_MIN_AMOUNT} zł do 10 000 zł.</li>
                <li>Zapłać kartą lub BLIK-iem na stronie Stripe.</li>
                <li>Po powrocie na portal sprawdź status wpłaty.</li>
              </ol>
            </div>
            <div className={styles.thanks}>
              <Heart size={20} fill="currentColor" aria-hidden="true" />
              <p>Dziękujemy, że pomagasz utrzymać bezpłatny dostęp do portalu dla parafii, organizatorów i uczestników.</p>
            </div>
          </aside>
        </div>

        <section className="mt-2">
          <h2 className="mb-4 text-xl font-semibold">Na co przeznaczamy Twoje wsparcie?</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {BENEFITS.map((benefit) => (
              <div key={benefit.title} className={`${account.panel} p-5`}>
                <benefit.icon size={23} className="mb-3 text-sky-700" aria-hidden="true" />
                <h3 className="mb-1 font-semibold">{benefit.title}</h3>
                <p className={light.muted}>{benefit.description}.</p>
              </div>
            ))}
          </div>
        </section>
        <div>
          <Link href="/" className={light.link}>
            <ArrowLeft size={17} aria-hidden="true" />Wróć na stronę główną
          </Link>
        </div>
      </div>
    </LightPage>
  );
}
