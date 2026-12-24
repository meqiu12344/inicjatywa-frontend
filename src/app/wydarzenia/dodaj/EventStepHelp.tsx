'use client';

import { useId, useState } from 'react';
import { ChevronDown, HelpCircle, Lightbulb, X } from 'lucide-react';
import type { EventType, LocationType } from '@/types';

interface StepContext {
  step: number;
  location: LocationType;
  eventType: EventType;
  needsPoster: boolean;
  donation: boolean;
  trusted: boolean;
}

function advice({ step, location, eventType, needsPoster, donation, trusted }: StepContext) {
  switch (step) {
    case 1:
      return {
        tip: 'W nazwie podaj, co się odbędzie i dla kogo. Bez plakatu wybierz „Gotowa Karta IK”. Przy opcji „Własny plakat” dołącz plik.',
        example: '„Rodzinny różaniec w ogrodzie parafialnym”',
      };
    case 2:
      return {
        tip: 'Wybierz dzień rozpoczęcia. Jeśli godzina nie jest jeszcze znana, zostaw ją pustą. Przy cyklu z określonym końcem podaj też dzień ostatniego spotkania.',
        example: 'Jeśli zbiórka jest o 17.45, a modlitwa o 18.00, wpisz 18.00 jako początek. O zbiórce wspomnij w opisie.',
      };
    case 3:
      return {
        tip: 'Wybierz rodzaj spotkania. Dodaj grupę uczestników i temat, żeby ułatwić wyszukiwanie. Zasoby katolickie to osobny katalog, np. dla podcastów.',
        example: 'Przy rodzinnym różańcu wybierz „Nabożeństwo”, „Rodziny” i „Modlitwa”.',
      };
    case 4:
      if (location === 'nationwide') return {
        tip: 'Gdy wydarzenie ma wiele lokalizacji, w opisie wyjaśnij, jak znaleźć najbliższe spotkanie.',
        example: '„Listę parafii i godziny spotkań znajdziesz na stronie akcji w zakładce Miejsca”.',
      };
      if (location === 'online' || location === 'broadcast') return {
        tip: 'Wklej link dla uczestników i sprawdź go w prywatnym oknie przeglądarki. Dane prowadzącego zachowaj dla siebie.',
        example: 'Przy transmisji na YouTube podaj adres konkretnego nagrania na żywo.',
      };
      return {
        tip: location === 'hybrid'
          ? 'Uzupełnij miasto i adres dla osób na miejscu oraz link dla uczestników online. Sprawdź, czy link otwiera się bez uprawnień prowadzącego.'
          : 'Wpisz miasto i dokładny adres. W opisie wyjaśnij, jak trafić na miejsce po dotarciu pod wskazany adres.',
        example: '„Do ogrodu wejdź furtką po lewej stronie kościoła, obok dzwonnicy”.',
      };
    case 5:
      if (eventType === 'paid') return {
        tip: 'Podaj bezpośredni link do zakupu oraz daty i godziny rozpoczęcia i zakończenia sprzedaży. Początek sprzedaży musi być w przyszłości.',
        example: 'Jeśli sprzedaż kończy się dwie godziny przed spotkaniem o 18.00, wpisz w „Bilety dostępne do” ten sam dzień i 16.00.',
      };
      if (eventType === 'platform') return {
        tip: 'Dodaj co najmniej jeden typ biletu. Dla każdego podaj nazwę, cenę i liczbę dostępnych miejsc.',
        example: 'W sali na 30 osób możesz przewidzieć 20 biletów normalnych i 10 ulgowych.',
      };
      return {
        tip: 'Wybierz zasady odpłatności. Jeśli liczba miejsc jest ograniczona, odznacz „Brak limitu uczestników” i wpisz liczbę miejsc.',
        example: 'Na bezpłatne warsztaty z 20 krzesłami ustaw limit 20. W opisie dodaj sposób zapisu.',
      };
    case 6:
      return {
        tip: 'Napisz, kto może przyjść, co się wydarzy i czy trzeba się zapisać. Podaj czas trwania oraz rzeczy, które warto zabrać.',
        example: '„Zapraszamy rodziny z dziećmi na pół godziny wspólnej modlitwy. Zabierz różaniec i koc. Możesz dołączyć bez zapisów”.',
      };
    case 7:
      if (needsPoster) return {
        tip: 'Wybrano płatny projekt plakatu. Sprawdź kwotę i podsumowanie przed przejściem do płatności. Po opłaceniu zgłoszenie sprawdzi moderator.',
        example: 'Jeśli masz już własny plakat, wróć do kroku 1, odznacz indywidualny projekt i dodaj swój plik.',
      };
      return {
        tip: donation
          ? 'Darowizna jest dobrowolna. Wybierz kwotę lub odznacz „Tak, chcę wesprzeć Inicjatywę Katolicką”, aby dodać wydarzenie bez wpłaty.'
          : trusted
            ? 'Sprawdź tytuł, termin i miejsce. Jeśli wszystko się zgadza, wybierz „Opublikuj bez wpłaty”.'
            : 'Sprawdź tytuł, termin i miejsce. Jeśli wszystko się zgadza, wybierz „Wyślij do sprawdzenia bez wpłaty”.',
        example: trusted
          ? 'Jako Zaufany Organizator możesz opublikować wydarzenie od razu. Sprawdź jego status na liście „Moje wydarzenia”.'
          : 'Na liście „Moje wydarzenia” status „Do moderacji” oznacza, że zgłoszenie czeka na sprawdzenie. Wyślij je tylko raz.',
      };
  }
}

export function EventStepHelp(props: StepContext) {
  const id = useId();
  // The form mounts only after hydration. Read the guide link once so closing help sticks across steps.
  const [open, setOpen] = useState(() =>
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('przewodnik') === 'formularz'
  );
  const help = advice(props);
  if (!help) return null;

  return (
    <div className={open ? 'mt-1 rounded-2xl border border-teal-200 bg-white shadow-sm' : 'mt-1'}>
      <button
        type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(value => !value)}
        className={`flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm font-semibold text-teal-800 hover:bg-teal-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-700 ${open ? 'w-full' : ''}`}
      >
        <HelpCircle size={17} aria-hidden />
        Pomoc do tego kroku
        {open ? <X className="ml-auto" size={18} aria-hidden /> : <ChevronDown size={16} aria-hidden />}
      </button>
      <section id={id} hidden={!open} aria-label="Wskazówki do formularza" aria-live="polite" aria-atomic="true">
        {open && <div className="px-3 pb-3 text-sm leading-6 text-slate-700 sm:px-4 sm:pb-4">
          <p><strong className="text-primary-900">Krok {props.step}. </strong>{help.tip}</p>
          <p className="mt-2 flex items-start gap-2 rounded-xl bg-teal-50 px-3 py-2 text-teal-950">
            <Lightbulb className="mt-1 shrink-0 text-amber-700" size={16} aria-hidden />
            {help.example}
          </p>
        </div>}
      </section>
    </div>
  );
}
