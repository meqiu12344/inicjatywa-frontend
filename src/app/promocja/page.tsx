'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  ChevronDown, Crown, Medal, Star, Check, ArrowRight,
  TrendingUp, Eye, MousePointer, Users, Calendar
} from 'lucide-react';
import { LightPage, account, light } from '@/components/account/LightPage';
import { useAuth } from '@/hooks/useAuth';
import { promotionLogin, withPromotionPlan } from '@/lib/promotionSelection';

const plans = [
  {
    level: 'bronze',
    popular: false,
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
    popular: true,
    features: [
      'Widoczność w sekcji promowanych na stronie głównej',
      'Priorytetowa pozycja w wynikach wyszukiwania',
      'Odznaka Silver przy wydarzeniu',
      'Statystyki promocji (wyświetlenia, kliknięcia, CTR)',
    ],
  },
  {
    level: 'gold',
    popular: false,
    name: 'Gold',
    price: 99,
    days: 30,
    icon: Crown,
    color: 'bg-amber-50 text-amber-700',
    features: [
      'Najwyższa pozycja w wynikach wyszukiwania',
      'Baner na stronie głównej',
      'Widoczność w sekcji promowanych',
      'Wyróżnienie w cotygodniowym newsletterze',
      'Odznaka Gold przy wydarzeniu',
      'Statystyki promocji (wyświetlenia, kliknięcia, CTR)',
    ],
  },
] as const;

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
    description: 'Śledź skuteczność promocji dzięki statystykom wyświetleń, kliknięć i CTR.',
  },
  {
    icon: Users,
    title: 'Dotarcie do społeczności',
    description: 'Twoje wydarzenie dotrze do tysięcy katolików szukających inspirujących spotkań.',
  },
];

const faqs = [
  {
    question: 'Jak długo trwa aktywacja promocji?',
    answer: 'Promocja aktywuje się natychmiast po zaksięgowaniu płatności (zwykle kilka sekund).',
  },
  {
    question: 'Czy mogę zmienić plan promocji?',
    answer: 'Tak. Jeśli do końca wydarzenia wystarczy czasu na pełną promocję, możesz wybrać wyższy pakiet i dopłacić różnicę w cenie.',
  },
  {
    question: 'Jakie metody płatności są dostępne?',
    answer: 'Akceptujemy karty płatnicze, BLIK oraz Przelewy24.',
  },
  {
    question: 'Czy otrzymam fakturę?',
    answer: 'Tak, faktura zostanie wysłana automatycznie na adres e-mail powiązany z kontem.',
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
      title="Promuj swoje wydarzenie"
      art="promotion"
      description="Pokaż swoje wydarzenie osobom, które szukają spotkań na portalu. Porównaj pakiety i wybierz, jak długo potrwa promocja."
      actions={
        <Link href={eventsHref} className={account.primary}>
          {isAuthenticated ? 'Wybierz wydarzenie do promocji' : 'Zaloguj się, aby promować'}
          <ArrowRight size={17} aria-hidden="true" />
        </Link>
      }
    >
      <div className={light.stack}>
        <section id="pakiety" className="scroll-mt-24 py-2">
          <h2 className="mb-1 text-2xl font-bold">Wybierz plan promocji</h2>
          <p className={light.muted}>Wybierz pakiet, a potem wydarzenie. Przed płatnością sprawdzimy, czy wystarczy czasu na całą promocję.</p>
          <div className="mt-5 grid gap-4 md:grid-cols-3">
            {plans.map((plan) => {
              const Icon = plan.icon;
              const next = withPromotionPlan('/moje-wydarzenia', plan.level);
              return (
                <article key={plan.level} className={`${account.panel} flex min-w-0 flex-col gap-5 p-5 lg:p-6 ${plan.popular ? 'ring-2 ring-sky-600' : ''}`}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`inline-flex rounded-xl p-2.5 ${plan.color}`}>
                      <Icon size={22} aria-hidden="true" />
                    </span>
                    <h3 className="text-xl font-bold">{plan.name}</h3>
                    {plan.popular && <span className="rounded-full bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-800">Najpopularniejszy</span>}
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
                  <Link href={isAuthenticated ? next : promotionLogin(next)} className={plan.popular ? account.primary : account.secondary}>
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
              { step: 1, title: 'Wybierz wydarzenie', description: 'Przejdź do swoich wydarzeń i wybierz to, które chcesz promować.' },
              { step: 2, title: 'Wybierz plan', description: 'Dopasuj plan promocji do swoich potrzeb i budżetu.' },
              { step: 3, title: 'Opłać promocję', description: 'Bezpieczna płatność przez Stripe kartą, BLIK lub Przelewy24.' },
              { step: 4, title: 'Ciesz się rezultatami', description: 'Twoje wydarzenie natychmiast pojawi się w sekcji promowanych!' },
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
            {benefits.map((benefit) => (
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
          <h2 className="text-xl font-bold">Gotowy, aby promować swoje wydarzenie?</h2>
          <Link href={eventsHref} className={account.primary}>
            {isAuthenticated ? 'Przejdź do moich wydarzeń' : 'Zaloguj się i zacznij'}
            <ArrowRight size={17} aria-hidden="true" />
          </Link>
        </section>
      </div>
    </LightPage>
  );
}
