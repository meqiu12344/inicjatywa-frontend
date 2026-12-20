import { useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, ChevronDown, Lightbulb } from 'lucide-react';
import { count, rate, type Recommendation, type Report } from './report';

const profileGaps: Record<string, [string, string]> = {
  contact: ['Dodaj kontakt dla uczestników', 'Brakuje publicznego adresu e-mail lub telefonu. Podaj kontakt do organizacji, pod którym można zadać pytanie.'],
  name: ['Uzupełnij nazwę organizatora', 'Użyj pełnej nazwy, po której uczestnicy rozpoznają organizację.'],
  description: ['Rozwiń opis organizacji', 'Napisz, gdzie działacie i kogo zapraszacie na spotkania.'],
  logo: ['Dodaj logo organizacji', 'Własne logo pomoże odróżnić profil od innych organizatorów.'],
  website: ['Dodaj link do strony organizacji', 'Uczestnicy mogą poznać Waszą działalność również dzięki linkowi do profilu społecznościowego.'],
};
const eventGaps: Record<string, [string, string]> = {
  tickets: ['Uzupełnij link do biletów', 'Wydarzenie jest płatne, ale brakuje poprawnego adresu zakupu. Wklej link bezpośrednio do sprzedaży biletów.'],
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
      text: 'W czasie sprzedaży szczegóły wyświetlono ' + count(item.sales_views ?? event.views) + ' razy. W tym czasie nikt nie kliknął linku do biletów. Sprawdź, czy link prowadzi do właściwej oferty i czy cena jest aktualna.',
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
    action: event ? 'Uzupełnij wydarzenie' : 'Uzupełnij profil',
  };
}

export function Suggestions({ data }: { data: Report }) {
  const [expanded, setExpanded] = useState(false);
  const rules = data.recommendations;
  if (!rules) return null;
  const items = rules.items.map(item => suggestion(item, data)).filter(item => item !== null);
  const limited = rules.active_count > 0 && !rules.traffic_ready;
  const empty = !rules.active_count
    ? 'Nie ma teraz dostępnych wydarzeń do analizy. Sprawdzamy publiczne wydarzenia z wolnymi miejscami.'
    : limited ? 'Na razie brakuje danych o ruchu. Wróć po kolejnych wyświetleniach lub wybierz dłuższy okres.'
      : 'Na ten moment nie mamy dodatkowych wskazówek. Wynik zmieni się wraz z danymi o wydarzeniach.';
  return (
    <section aria-labelledby="recommendations-title" className="min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4 sm:px-5">
        <h2 data-guide={items.length ? "advice" : undefined} id="recommendations-title" className="flex items-center gap-2 text-lg font-bold tracking-tight text-slate-950">
          <Lightbulb size={20} className="shrink-0 text-amber-600" aria-hidden /> Rekomendacje dla Ciebie
        </h2>
        <span className="text-xs font-medium text-slate-600">Ostatnie {data.timeframe_days} dni</span>
      </div>
      {items.length > 0 ? (
        <ol id="organizer-suggestions" className={'grid gap-3 p-4 sm:px-5 ' +
          (items.length === 3 ? 'lg:grid-cols-3' : items.length === 2 ? 'md:grid-cols-2' : '')}>
          {items.map((item, index) => (
            <li key={item.href} className={'min-w-0 flex-col items-start rounded-xl border p-4 [overflow-wrap:anywhere] ' +
              (index === 0 ? 'flex border-primary-100 bg-primary-50/60' :
                'border-slate-200 ' + (expanded ? 'flex' : 'hidden md:flex'))}>
              <span className="mb-2 flex w-full flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
                <span className="font-bold text-primary-800">{index + 1}. {item.label}</span>
                {item.subject && <span className="line-clamp-2 min-w-0" title={item.subject}>{item.subject}</span>}
              </span>
              <h3 className="text-base font-bold leading-snug text-slate-950">{item.title}</h3>
              <p className="mb-3 mt-1 text-sm leading-relaxed text-slate-700">{item.text}</p>
              <Link prefetch={false} href={item.href} aria-label={item.action + (item.subject ? ' · ' + item.subject : '')}
                className={'mt-auto inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold ' +
                  (index === 0 ? 'bg-primary-700 text-white hover:bg-primary-800' : 'bg-primary-50 text-primary-800 hover:bg-primary-100')}>
                {item.action} <ArrowUpRight size={16} aria-hidden />
              </Link>
            </li>
          ))}
        </ol>
      ) : <p className="p-4 text-sm text-slate-700 sm:px-5">{empty}</p>}
      {items.length > 1 && <button type="button" aria-expanded={expanded} aria-controls="organizer-suggestions"
        onClick={() => setExpanded(!expanded)} className="flex min-h-11 w-full items-center justify-center gap-1 pb-2 text-sm font-semibold text-primary-700 md:hidden">
        {expanded ? 'Zwiń wskazówki' : 'Pokaż pozostałe (' + (items.length - 1) + ')'}
        <ChevronDown size={16} aria-hidden className={expanded ? 'rotate-180' : ''} />
      </button>}
      {limited && items.length > 0 && <p className="px-4 pb-2 text-xs leading-relaxed text-slate-600 sm:px-5">
        Na ocenę ruchu jest jeszcze za wcześnie. Wskazówki dotyczą kompletności informacji.
      </p>}
      <details className="border-t border-slate-100 px-4 text-sm text-slate-700 sm:px-5">
        <summary className="cursor-pointer py-3 font-semibold text-primary-800">Jak dobieramy wskazówki?</summary>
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
