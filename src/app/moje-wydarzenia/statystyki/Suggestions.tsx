import { useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, BookOpen, ChevronDown, Lightbulb } from 'lucide-react';
import { lessonHref, topic } from '../akademia/guide';
import { count, rate, type Recommendation, type Report } from './report';

const profileGaps: Record<string, [string, string]> = {
  contact: ['Dodaj kontakt dla uczestników', 'Podaj publiczny adres e-mail lub numer telefonu, aby uczestnicy mogli zadać pytanie.'],
  name: ['Uzupełnij nazwę organizatora', 'Użyj pełnej nazwy, po której uczestnicy rozpoznają organizację.'],
  description: ['Rozwiń opis organizacji', 'Napisz, gdzie działacie i kogo zapraszacie na spotkania.'],
  logo: ['Dodaj logo organizacji', 'Własne logo pomoże odróżnić profil od innych organizatorów.'],
  website: ['Dodaj link do strony organizacji', 'Możesz też podać adres profilu w mediach społecznościowych.'],
};
const eventGaps: Record<string, [string, string]> = {
  tickets: ['Uzupełnij link do biletów', 'Uczestnicy potrzebują linku do zakupu. Wklej bezpośredni adres strony z biletami.'],
  online: ['Pokaż, jak dołączyć online', 'Brakuje poprawnego linku do udziału. Podaj publiczną stronę z transmisją lub instrukcją dołączenia.'],
  location: ['Uzupełnij miejsce spotkania', 'Sprawdź miejscowość i dokładny adres, żeby uczestnicy wiedzieli, dokąd przyjść.'],
  dates: ['Doprecyzuj termin', 'Sprawdź kolejność dat i uzupełnij godzinę rozpoczęcia, jeśli już ją znasz.'],
  price: ['Wyjaśnij koszt udziału', 'Sprawdź rodzaj wstępu. Przy sprzedaży zewnętrznej podaj cenę biletu w złotych.'],
  title: ['Doprecyzuj tytuł', 'W nazwie podaj temat i rodzaj spotkania.'],
  graphic: ['Dodaj grafikę wydarzenia', 'Na karcie brakuje grafiki. Wgraj plakat lub wybierz Kartę Informacyjną IK.'],
  description: ['Rozwiń opis wydarzenia', 'Dopisz, do kogo kierujesz zaproszenie i jak będzie wyglądać spotkanie.'],
  meta: ['Uzupełnij krótki opis', 'W polu „Meta opis” streść w jednym lub dwóch zdaniach, co czeka uczestników.'],
};

function suggestion(item: Recommendation, data: Report) {
  if (item.kind === 'create') {
    return {
      label: 'Na początek', subject: '', title: 'Dodaj pierwsze wydarzenie',
      text: 'Po publikacji sprawdzimy kompletność informacji i zaczniemy zbierać wyniki Twojego wydarzenia.',
      href: '/wydarzenia/dodaj', action: 'Utwórz wydarzenie',
    };
  }
  const event = item.kind === 'event' ? data.events.find(row => row.id === item.id) : undefined;
  const profile = item.kind === 'profile' ? data.profiles.find(row => row.id === item.id) : undefined;
  const edit = event ? '/moje-wydarzenia/' + event.id :
    profile?.slug ? '/organizatorzy/' + encodeURIComponent(profile.slug) : null;
  if (!edit) return null;
  const href = edit + '/edytuj?uzupelnij=' + encodeURIComponent(item.field);
  const subject = event?.title ?? profile?.name ?? '';
  if (event && item.kind === 'event' && item.reason === 'no_ticket_clicks') {
    return {
      label: 'Bilety', subject, title: 'Sprawdź link do biletów',
      text: 'W trakcie sprzedaży stronę wydarzenia odwiedzono ' + count(item.sales_views ?? event.views) + ' razy. Nikt nie kliknął w bilety. Sprawdź, czy link prowadzi do właściwej oferty i czy cena jest aktualna.',
      href, action: 'Sprawdź link',
    };
  }
  if (event && item.reason === 'low_card_rate') {
    const share = rate(event.card_clicks, event.card_impressions);
    const display = share === '1%' ? 'poniżej 1%' : share === '0%' && event.card_clicks ? 'poniżej 0,01%' : share;
    return {
      label: 'Karta wydarzenia', subject, title: 'Sprawdź tytuł i plakat',
      text: 'Kartę wyświetlono ' + count(event.card_impressions) + ' razy. Udział kliknięć wyniósł ' +
        display + '. ' +
        (item.field === 'graphic' ? 'Dodaj czytelną grafikę.' : 'Na początku tytułu umieść temat spotkania.'),
      href, action: item.field === 'graphic' ? 'Dodaj grafikę' : 'Sprawdź tytuł',
    };
  }
  const check = (event ?? profile)?.quality?.checks.find(c => c.key === item.field);
  const copy = (event ? eventGaps : profileGaps)[item.field];
  if (!copy || !check || check.met || item.reason !== 'missing') return null;
  const [title, hint] = copy;
  const progress = check.minimum ? ' Cel to ' + check.minimum + (check.minimum === 3 ? ' znaki' : ' znaków') + ' (obecnie ' + check.length + ').' : '';
  return {
    label: event ? 'Wydarzenie' : 'Profil', title, subject, text: hint + progress, href,
    action: event ? 'Edytuj wydarzenie' : 'Edytuj profil',
  };
}

export function Suggestions({ data }: { data: Report }) {
  const [expanded, setExpanded] = useState(false);
  const rules = data.recommendations;
  if (!rules) return null;
  const items = rules.items.flatMap(item => {
    const advice = suggestion(item, data);
    return advice ? [{ ...advice, lesson: topic(item) }] : [];
  });
  const limited = rules.active_count > 0 && !rules.traffic_ready;
  const empty = !rules.active_count
    ? 'Nie ma teraz wydarzeń do analizy. Sprawdzamy publiczne wydarzenia z wolnymi miejscami.'
    : limited ? 'Brakuje jeszcze danych o ruchu. Wróć po kolejnych wyświetleniach lub wybierz dłuższy okres.'
      : 'Na dziś nie mamy więcej wskazówek. Zajrzyj tu ponownie, gdy pojawią się nowe dane o wydarzeniach.';
  return (
    <section id="rekomendacje" aria-label="Rekomendacje dla Ciebie"
      className="flex min-w-0 scroll-mt-24 flex-col rounded-2xl border border-slate-200 bg-white px-4 shadow-sm sm:px-5">
      <div className="flex items-center justify-between gap-2 pt-2.5">
        <h2 data-guide={items.length ? 'advice' : undefined} id="recommendations-title"
          className="flex min-h-11 items-center gap-2 text-base font-bold tracking-tight text-slate-950 sm:text-lg">
          <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-amber-100 text-amber-800">
            <Lightbulb size={19} aria-hidden />
          </span>
          Co warto dziś zrobić?
        </h2>
        {items.length > 1 && <button type="button" aria-expanded={expanded} aria-controls="organizer-suggestions"
          aria-label={expanded ? 'Zwiń wskazówki' : 'Pokaż pozostałe wskazówki (' + (items.length - 1) + ')'}
          onClick={() => setExpanded(!expanded)}
          className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1 rounded-lg text-xs font-semibold text-sky-800 hover:underline sm:text-sm">
          <span className="hidden sm:inline">{expanded ? 'Zwiń wskazówki' : 'Pokaż pozostałe (' + (items.length - 1) + ')'}</span>
          <span className="sm:hidden">{expanded ? 'Zwiń' : '+' + (items.length - 1)}</span>
          <ChevronDown size={16} aria-hidden className={expanded ? 'rotate-180' : ''} />
        </button>}
      </div>
      {items.length ? (
        <ol id="organizer-suggestions" className="divide-y divide-slate-100">
          {items.slice(0, expanded ? items.length : 1).map((item, index) => (
            <li key={item.href} className="grid min-w-0 items-center gap-2 pb-3 pt-2 [overflow-wrap:anywhere] sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-5 sm:py-3">
              <div className="min-w-0">
                <p className="mb-1 line-clamp-2 text-xs leading-5 text-slate-600" title={item.subject}>
                  <span className="font-semibold text-sky-800">{item.label}</span>
                  {item.subject && <> · {item.subject}</>}
                </p>
                <h3 className="text-base font-bold leading-snug text-slate-950">{item.title}</h3>
                <p className="mt-1 text-sm leading-5 text-slate-600">{item.text}</p>
              </div>
              <div className="flex flex-wrap items-center gap-x-2.5 sm:flex-col">
                <Link prefetch={false} href={item.href} aria-label={item.action + (item.subject ? ' · ' + item.subject : '')}
                  className={'inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-3 text-sm font-semibold ' +
                    (index === 0 ? 'bg-sky-800 text-white hover:bg-sky-900' : 'bg-sky-50 text-sky-800 hover:bg-sky-100')}>
                  {item.action} <ArrowUpRight className="hidden min-[380px]:block" size={16} aria-hidden />
                </Link>
                {item.lesson && <Link prefetch={false} href={lessonHref(item.lesson)}
                  aria-label={'Zobacz lekcję w Akademii · ' + item.title}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-lg text-sm font-semibold text-sky-800 hover:underline">
                  <BookOpen size={16} aria-hidden />
                  <span className="sm:hidden">Lekcja</span><span className="hidden sm:inline">Zobacz lekcję</span>
                </Link>}
              </div>
            </li>
          ))}
        </ol>
      ) : <p className="py-4 text-sm leading-6 text-slate-600">{empty}</p>}
      {limited && items.length > 0 && <p className="pb-3 text-xs leading-relaxed text-slate-600">
        Na razie oceniamy kompletność informacji.
      </p>}
      <details className="group mt-auto border-t border-slate-100 text-sm text-slate-700">
        <summary className="flex min-h-11 cursor-pointer list-none flex-wrap items-center justify-between gap-x-2 py-1 text-xs text-slate-600 [&::-webkit-details-marker]:hidden">
          <span className="inline-flex items-center gap-1 font-semibold hover:text-sky-800">
            Jak dobieramy wskazówki? <ChevronDown size={14} aria-hidden className="group-open:rotate-180" />
          </span>
          <span className="hidden min-[380px]:inline">Ostatnie {data.timeframe_days} dni</span>
        </summary>
        <div className="space-y-2 pb-4 leading-relaxed">
          <p>Wybieramy do trzech działań, po jednym na profil lub wydarzenie. Zaczynamy od braków, które mogą utrudnić udział. Przy takim samym priorytecie najpierw pokazujemy wydarzenie z większym ruchem.</p>
          <p>Analizujemy Twoje publiczne wydarzenia, które jeszcze się nie zakończyły i mają wolne miejsca. Przy cyklu uwzględniamy najbliższe spotkanie. Braki w danych sprawdzamy przy każdym odświeżeniu pulpitu.</p>
          <p>W wybranym okresie sprawdzamy, czy po co najmniej {rules.min_impressions} wyświetleniach karty udział kliknięć jest niższy niż {rules.low_ctr_percent}%. Przy sprzedaży zewnętrznej sprawdzamy brak kliknięć w bilety po co najmniej {rules.min_views} wyświetleniach szczegółów. Oba wyniki liczymy tylko w czasie otwartej sprzedaży w wybranym okresie. Kliknięcia nie potwierdzają sprzedaży.</p>
          <p>Te progi pomagają wybrać, co warto sprawdzić. Tylko Ty widzisz swoje podpowiedzi. Nie wpływają na ranking ani publikację.</p>
        </div>
      </details>
    </section>
  );
}
