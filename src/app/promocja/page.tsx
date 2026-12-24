'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  ChevronDown, Crown, Medal, Star, Check, ArrowRight, Calendar,
} from 'lucide-react';
import { LightPage, account, light } from '@/components/account/LightPage';
import { goldNewsletter, goldSearch, promotionBenefits } from '@/components/events/promotionCopy';
import { useAuth } from '@/hooks/useAuth';
import { promotionLogin, withPromotionPlan } from '@/lib/promotionSelection';

const plans = [
  {
    level: 'bronze',
    name: 'Bronze',
    price: 29,
    days: 7,
    icon: Medal,
    color: 'bg-orange-50 text-orange-800',
    features: [
      'Widoczność w sekcji promowanych na stronie głównej',
      'Odznaka Bronze przy wydarzeniu',
      'Statystyki promocji (wyświetlenia, kliknięcia, CTR)',
    ],
  },
  {
    level: 'silver',
    name: 'Silver',
    price: 59,
    days: 14,
    icon: Star,
    color: 'bg-slate-100 text-slate-600',
    features: [
      'Widoczność w sekcji promowanych na stronie głównej',
      'Priorytetowa pozycja w wynikach wyszukiwania',
      'Odznaka Silver przy wydarzeniu',
      'Statystyki promocji (wyświetlenia, kliknięcia, CTR)',
    ],
  },
  {
    level: 'gold',
    name: 'Gold',
    price: 99,
    days: 30,
    icon: Crown,
    color: 'bg-amber-50 text-amber-700',
    features: [
      goldSearch,
      'Baner na stronie głównej',
      'Widoczność w sekcji promowanych',
      goldNewsletter,
      'Odznaka Gold przy wydarzeniu',
      'Statystyki promocji (wyświetlenia, kliknięcia, CTR)',
    ],
  },
] as const;

const faqs = [
  {
    question: 'Kiedy rozpocznie się promocja?',
    answer: 'Po potwierdzeniu płatności przez Stripe. Status promocji sprawdzisz w „Moich wydarzeniach”.',
  },
  {
    question: 'Czy mogę zmienić plan promocji?',
    answer: 'Jeśli przy wydarzeniu są dostępne wyższe pakiety, możesz wybrać jeden z nich i dopłacić różnicę w cenie.',
  },
  {
    question: 'Jakie metody płatności są dostępne?',
    answer: 'Stripe pokaże dostępne dla Ciebie metody płatności, na przykład kartę, BLIK lub Przelewy24.',
  },
  {
    question: 'Gdzie znajdę historię zakupów?',
    answer: 'W swoim profilu otwórz zakładkę „Zakupy promocji”.',
  },
  {
    question: 'Co jeśli moje wydarzenie zostanie odwołane?',
    answer: 'Skontaktuj się z nami - rozpatrzymy indywidualnie możliwość zwrotu lub przeniesienia promocji.',
  },
];

export default function PromocjaPage() {
  const { isAuthenticated } = useAuth();
  const [openFaq, setOpenFaq] = useState<number | null>(null);

  const eventsHref = isAuthenticated ? '/moje-wydarzenia' : '/logowanie?redirect=/moje-wydarzenia';

  return (
    <LightPage
      title="Płatna promocja wydarzenia"
      art="promotion"
      description="Wybierz najpierw pakiet albo wydarzenie. W obu przypadkach przed płatnością sprawdzisz dostępność pakietu i cenę."
      actions={
        <Link href={eventsHref} className={account.primary}>
          {isAuthenticated ? 'Wybierz wydarzenie' : 'Zaloguj się i wybierz wydarzenie'}
          <ArrowRight size={17} aria-hidden="true" />
        </Link>
      }
    >
      <div className={light.stack}>
        <section id="pakiety" className="scroll-mt-24 py-2">
          <h2 className="mb-1 text-2xl font-bold">Wybierz pakiet</h2>
          <p className={light.muted}>Po wybraniu pakietu przejdziesz do „Moich wydarzeń”. Przy opublikowanym wydarzeniu wybierz „Płatna promocja”.</p>
          <div className="mt-5 grid gap-4 md:grid-cols-3">
            {plans.map((plan) => {
              const Icon = plan.icon;
              const next = withPromotionPlan('/moje-wydarzenia', plan.level);
              return (
                <article key={plan.level} className={`${account.panel} flex min-w-0 flex-col gap-5 p-5 lg:p-6`}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`inline-flex rounded-xl p-2.5 ${plan.color}`}>
                      <Icon size={22} aria-hidden="true" />
                    </span>
                    <h3 className="text-xl font-bold">{plan.name}</h3>
                  </div>
                  <div>
                    <p className="text-sm font-semibold"><span className="text-3xl font-bold">{plan.price}</span> PLN</p>
                    <p className={`mt-1 flex items-center gap-2 ${light.muted}`}>
                      <Calendar size={16} aria-hidden="true" /> {plan.days} dni promocji
                    </p>
                  </div>
                  <ul className="flex-1 space-y-3 border-t border-slate-200 pt-4 text-sm leading-relaxed">
                    {plan.features.map((feature) => (
                      <li key={feature} className="flex items-start gap-2">
                        <Check size={17} aria-hidden="true" className="mt-0.5 text-emerald-700" />
                        <span>{feature}</span>
                      </li>
                    ))}
                  </ul>
                  <Link href={isAuthenticated ? next : promotionLogin(next)} className={account.secondary}>
                    Wybierz {plan.name} <ArrowRight size={16} aria-hidden="true" />
                  </Link>
                </article>
              );
            })}
          </div>
        </section>

        <section className={`${light.panel} ${light.stack}`}>
          <h2 className="text-xl font-bold">Jak to działa?</h2>
          <ol className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { step: 1, title: 'Pakiet lub wydarzenie', description: 'Zacznij od pakietu w cenniku lub od „Płatnej promocji” przy wydarzeniu na swojej liście.' },
              { step: 2, title: 'Sprawdzenie oferty', description: 'Sprawdź, czy pakiet pasuje do terminu wydarzenia. Możesz jeszcze zmienić wybór.' },
              { step: 3, title: 'Płatność', description: 'Przejdź do Stripe i opłać wybrany pakiet.' },
              { step: 4, title: 'Aktywacja', description: 'Po potwierdzeniu płatności sprawdź status promocji w „Moich wydarzeniach”.' },
            ].map((item) => (
              <li key={item.step} className="flex items-start gap-3">
                <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-sky-100 text-sm font-bold text-sky-800">{item.step}</span>
                <div>
                  <h3 className="mb-1 pt-1 font-semibold">{item.title}</h3>
                  <p className={light.muted}>{item.description}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <div className="grid items-start gap-5 lg:grid-cols-2">
          <section className={`${light.panel} ${light.stack}`}>
            <h2 className="text-xl font-bold">Dlaczego warto promować?</h2>
            {promotionBenefits.map((benefit) => (
              <div key={benefit.title} className="flex items-start gap-3">
                <benefit.icon size={21} className="mt-0.5 text-sky-700" aria-hidden="true" />
                <div>
                  <h3 className="mb-1 font-semibold">{benefit.title}</h3>
                  <p className={light.muted}>{benefit.description}</p>
                </div>
              </div>
            ))}
          </section>
          <section className={light.panel}>
            <h2 className="mb-2 text-xl font-bold">Często zadawane pytania</h2>
            <div className="divide-y divide-slate-200">
              {faqs.map((faq, index) => (
                <div key={faq.question}>
                  <h3>
                    <button
                      type="button"
                      aria-expanded={openFaq === index}
                      aria-controls={`promotion-faq-${index}`}
                      onClick={() => setOpenFaq(openFaq === index ? null : index)}
                      className="flex w-full items-center justify-between gap-3 rounded-sm py-4 text-left text-sm font-semibold hover:text-sky-800"
                    >
                      {faq.question}
                      <ChevronDown size={18} aria-hidden="true" className={openFaq === index ? 'rotate-180' : ''} />
                    </button>
                  </h3>
                  <p id={`promotion-faq-${index}`} hidden={openFaq !== index} className={`pb-4 ${light.muted}`}>{faq.answer}</p>
                </div>
              ))}
            </div>
          </section>
        </div>
        <section className={`${light.panel} flex flex-wrap items-center justify-between gap-4`}>
          <div>
            <h2 className="text-xl font-bold">Potrzebujesz grafiki lub kodu QR?</h2>
            <p className={light.muted}>W sekcji „Materiały i QR” przygotujesz je bez zakupu promocji.</p>
          </div>
          <Link href={isAuthenticated ? '/moje-wydarzenia/promocja' : promotionLogin('/moje-wydarzenia/promocja')} className={account.secondary}>
            Materiały i QR
            <ArrowRight size={17} aria-hidden="true" />
          </Link>
        </section>
      </div>
    </LightPage>
  );
}
