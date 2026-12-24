import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, CalendarDays, ChevronDown, Mail, Megaphone, Newspaper, Ticket } from 'lucide-react';
import { LightPage } from '@/components/account/LightPage';

export const metadata: Metadata = {
  title: 'Pomoc i kontakt',
  description: 'Gdzie znaleźć bilet, jak zmienić termin wydarzenia, zgłosić organizację lub zarządzać newsletterem.',
  alternates: { canonical: '/pomoc' },
};

const topics = [
  {
    icon: Ticket,
    question: 'Gdzie znajdę kupiony bilet i kod QR?',
    answer: 'Jeśli kupujesz przez nasz portal, zaloguj się na konto użyte do zakupu. Otwórz „Moje bilety” i wybierz bilet, aby zobaczyć kod QR. Jeśli płatność wciąż jest w toku, sprawdź stan zamówienia przed kolejną próbą.',
    hint: 'Jeśli zakup odbył się na innej stronie, poszukaj wiadomości od sprzedawcy lub skontaktuj się z nim bezpośrednio.',
    href: '/moje-bilety', action: 'Moje bilety',
  },
  {
    icon: CalendarDays,
    question: 'Jak zmienić termin wydarzenia lub zgłosić błędną datę?',
    answer: 'Jako organizator otwórz „Moje wydarzenia”, wybierz wydarzenie, kliknij „Edytuj”, popraw daty i zapisz zmiany.',
    hint: 'Jeśli jesteś uczestnikiem, sprawdź aktualny termin u organizatora. Błędną datę zgłoś na stronie konkretnego wydarzenia, korzystając z opcji zgłoszenia błędu lub zmiany.',
    href: '/moje-wydarzenia', action: 'Moje wydarzenia',
    secondary: { href: '/szukaj', action: 'Znajdź wydarzenie' },
  },
  {
    icon: Megaphone,
    question: 'Jak opublikować wydarzenie?',
    answer: 'Wybierz „Dodaj wydarzenie”. Jeśli masz konto, zaloguj się. Do publikacji potrzebujesz zatwierdzonego konta organizatora. Przy pierwszym zgłoszeniu podaj dane organizacji i poczekaj na decyzję zespołu.',
    hint: 'Po zatwierdzeniu uzupełnij formularz wydarzenia. W podsumowaniu sprawdź dane i wyślij wydarzenie do oceny. Status sprawdzisz w „Moich wydarzeniach”.',
    href: '/wydarzenia/dodaj', action: 'Dodaj wydarzenie',
    secondary: { href: '/zostan-organizatorem', action: 'Zgłoś organizację' },
  },
  {
    icon: Newspaper,
    question: 'Jak zapisać się do newslettera lub zrezygnować?',
    answer: 'Na stronie newslettera wpisz adres e-mail, wybierz interesujące Cię tematy i potwierdź zapis linkiem z wiadomości. Jeśli jej nie widzisz, sprawdź foldery Spam i Oferty.',
    hint: 'Aby zakończyć subskrypcję, otwórz ostatni newsletter i wybierz „Wypisz się” na dole wiadomości.',
    href: '/newsletter', action: 'Przejdź do newslettera',
  },
];

const actionStyle = 'inline-flex min-h-11 items-center gap-1.5 rounded-lg text-sm font-semibold text-primary-800 hover:underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-primary-700';

export default function HelpPage() {
  return (
    <LightPage title="Pomoc i kontakt" art="community" width="medium"
      description="Wybierz pytanie lub napisz do zespołu Inicjatywy Katolickiej.">
      <section aria-label="Najczęstsze pytania" className="divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white">
        {topics.map(({ icon: Icon, question, answer, hint, href, action, secondary }) => (
          <details key={href} className="group scroll-mt-32">
            <summary className="flex cursor-pointer list-none items-center gap-3 rounded-xl px-4 py-4 font-semibold leading-snug text-slate-900 hover:bg-sky-50 focus-visible:outline-primary-600 sm:px-6 [&::-webkit-details-marker]:hidden">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-sky-50 text-primary-800">
                <Icon size={20} aria-hidden />
              </span>
              <span className="flex-1">{question}</span>
              <ChevronDown size={18} aria-hidden className="shrink-0 text-primary-700 group-open:rotate-180" />
            </summary>
            <div className="space-y-3 px-4 pb-4 text-sm leading-6 text-slate-700 sm:pl-[76px] sm:pr-8 sm:text-base">
              <p>{answer}</p>
              <p>{hint}</p>
              <div className="flex flex-wrap gap-x-6">
                <Link prefetch={false} href={href} className={actionStyle}>{action}<ArrowRight size={16} aria-hidden /></Link>
                {secondary && <Link prefetch={false} href={secondary.href} className={actionStyle}>{secondary.action}<ArrowRight size={16} aria-hidden /></Link>}
              </div>
            </div>
          </details>
        ))}
      </section>
      <section id="kontakt" aria-labelledby="help-contact" tabIndex={-1}
        className="mt-5 scroll-mt-36 rounded-2xl border border-sky-100 bg-sky-50 p-5 sm:p-6">
        <h2 id="help-contact" className="text-xl font-bold text-slate-900">Kontakt z zespołem</h2>
        <a href="mailto:media@inicjatywakatolicka.pl" className={actionStyle + ' max-w-full'}>
          <Mail size={17} className="shrink-0" aria-hidden /><span className="[overflow-wrap:anywhere]">media@inicjatywakatolicka.pl</span>
        </a>
        <p className="mb-4 text-sm leading-6 text-slate-700">Coś nie działa? Podaj adres strony i opisz, co się stało. Nie przesyłaj hasła, kodu QR biletu ani danych karty.</p>
        <Link prefetch={false} className="btn-primary inline-flex min-h-11 items-center gap-2" href="/zglos-blad">
          Zgłoś błąd <ArrowRight size={16} aria-hidden />
        </Link>
      </section>
    </LightPage>
  );
}
