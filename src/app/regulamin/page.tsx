'use client';

import Link from 'next/link';
import { FileText } from 'lucide-react';

export default function TermsOfServicePage() {
  return (
    <div className="min-h-screen bg-gray-50 py-12 px-4">
      <div className="max-w-3xl mx-auto">
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4 sm:p-8 [overflow-wrap:anywhere]">
          <div className="flex items-center gap-3 mb-6">
            <FileText className="w-8 h-8 text-indigo-600" />
            <h1 className="text-3xl font-bold text-gray-900">Warunki korzystania z serwisu</h1>
          </div>

          <ol className="space-y-4 text-gray-700">
            <li className="flex gap-4">
              <span className="font-bold text-indigo-600 flex-shrink-0">1.</span>
              <div>
                <strong>Definicje:</strong> Serwis <strong>inicjatywakatolicka.pl</strong> umożliwia publikację, wyszukiwanie i promocję wydarzeń katolickich.
              </div>
            </li>

            <li className="flex gap-4">
              <span className="font-bold text-indigo-600 flex-shrink-0">2.</span>
              <div>
                <strong>Rejestracja i konto:</strong> Użytkownik może założyć konto, podając prawdziwe dane. Konto jest nieprzenoszalne i przeznaczone wyłącznie do użytku osobistego.
              </div>
            </li>

            <li className="flex gap-4">
              <span className="font-bold text-indigo-600 flex-shrink-0">3.</span>
              <div>
                <strong>Dodawanie wydarzeń:</strong> Organizatorzy mogą dodawać wydarzenia zgodne z tematyką serwisu. Zabronione jest publikowanie treści niezgodnych z prawem, obraźliwych lub wprowadzających w błąd.
              </div>
            </li>

            <li className="flex gap-4">
              <span className="font-bold text-indigo-600 flex-shrink-0">4.</span>
              <div>
                <strong>Newsletter:</strong> Użytkownik może zapisać się na newsletter, wyrażając zgodę na otrzymywanie informacji o wydarzeniach. Może w każdej chwili zrezygnować z subskrypcji.
              </div>
            </li>

            <li className="flex gap-4">
              <span className="font-bold text-indigo-600 flex-shrink-0">5.</span>
              <div>
                <strong>Płatności i promocje:</strong> Promowanie wydarzeń jest usługą płatną. Szczegóły płatności i promocji określone są w osobnych regulaminach.
                {' '}Zakupy biletów w portalu opisuje <a className="text-indigo-700 underline" href="#bilety">regulamin biletowy</a>.
              </div>
            </li>

            <li className="flex gap-4">
              <span className="font-bold text-indigo-600 flex-shrink-0">6.</span>
              <div>
                <strong>Odpowiedzialność:</strong> Serwis nie ponosi odpowiedzialności za treści publikowane przez użytkowników ani za przebieg wydarzeń. Administrator zastrzega sobie prawo do usuwania treści naruszających regulamin.
              </div>
            </li>

            <li className="flex gap-4">
              <span className="font-bold text-indigo-600 flex-shrink-0">7.</span>
              <div>
                <strong>Ochrona danych:</strong> Dane osobowe są przetwarzane zgodnie z{' '}
                <Link href="/polityka-prywatnosci" className="text-indigo-600 hover:underline">
                  Polityką prywatności
                </Link>.
              </div>
            </li>

            <li className="flex gap-4">
              <span className="font-bold text-indigo-600 flex-shrink-0">8.</span>
              <div>
                <strong>Zmiany w regulaminie:</strong> Administrator zastrzega sobie prawo do zmiany warunków korzystania. O zmianach użytkownicy zostaną poinformowani poprzez serwis.
              </div>
            </li>

            <li className="flex gap-4">
              <span className="font-bold text-indigo-600 flex-shrink-0">9.</span>
              <div>
                <strong>Reklamacje i kontakt:</strong> Pytania i reklamacje dotyczące działania serwisu przyjmujemy pod adresem{' '}
                <a href="mailto:media@inicjatywakatolicka.pl" className="text-indigo-600 hover:underline">
                  media@inicjatywakatolicka.pl
                </a>
              </div>
            </li>

            <li className="flex gap-4">
              <span className="font-bold text-indigo-600 flex-shrink-0">10.</span>
              <div>
                <strong>Postanowienia końcowe:</strong> Korzystanie z serwisu oznacza akceptację niniejszych warunków. Zakup biletu w portalu wymaga osobnego potwierdzenia warunków zamówienia.
              </div>
            </li>
          </ol>

          <section id="bilety" className="mt-8 scroll-mt-24 space-y-4 border-t border-gray-200 pt-6 leading-7 text-slate-700">
            <h2 className="text-2xl font-bold text-slate-900">Regulamin zakupu biletów</h2>
            <p className="text-sm text-slate-600">Wersja IK-B2 · Dotyczy wyłącznie zakupu w portalu, gdy sprzedaż jest dostępna. Jeśli link prowadzi do innego serwisu, sprawdź warunki na stronie sprzedawcy.</p>

            <h3 className="font-semibold text-slate-900">Kto sprzedaje bilet?</h3>
            <p>Umowę o udział zawierasz ze sprzedawcą wskazanym przed płatnością. Odpowiada za przebieg wydarzenia, wstęp i zmiany terminu. Przy zamówieniu znajdziesz jego nazwę, status, adres i dane kontaktowe. Jeżeli sprzedawca nie jest przedsiębiorcą, do umowy z nim nie stosuje się przepisów chroniących konsumenta w umowach z przedsiębiorcą.</p>
            <p>Inicjatywa Katolicka udostępnia formularz zamówienia, wydaje bilety elektroniczne i obsługuje zgłoszenia techniczne. Stripe obsługuje płatność.</p>

            <h3 className="font-semibold text-slate-900">Zamówienie, płatność i odbiór</h3>
            <p>W chwili zamówienia zapisujemy termin, formę udziału, miejsce oraz wybrane rodzaje biletów z ich opisami i cenami. Jeśli oferta zmieni się przed złożeniem zamówienia, poprosimy o sprawdzenie nowych danych i ponowną akceptację.</p>
            <p>Prowizję portalu pokrywa organizator. Wynosi ona 10% ceny każdego biletu, minimum 0,50 zł za sztukę. Każdą prowizję zaokrąglamy do pełnych groszy, z połową grosza w górę, a następnie sumujemy. Nie doliczamy jej do ceny dla kupującego.</p>
            <p>Po zalogowaniu wybierz rodzaj i liczbę biletów. Sprawdź termin, dane sprzedawcy, warunki i łączną cenę w złotych. Aby poprawić zamówienie, wróć do wyboru biletów. Po akceptacji warunków przycisk „Kupuję i płacę” składa zamówienie z obowiązkiem zapłaty i kieruje do Stripe.</p>
            <p>Gdy płatność za aktywną rezerwację zostanie potwierdzona, bilety znajdziesz w sekcji „Moje bilety”. Potwierdzenie wraz z warunkami zakupu wyślemy na adres e-mail konta. Każdy bilet umożliwia jedno wejście. Jeśli pobrano pieniądze, a biletu nie ma, sprawdź stan zamówienia i napisz do nas przed kolejną próbą płatności.</p>

            <h3 className="font-semibold text-slate-900">Zwrot w portalu i odstąpienie od umowy</h3>
            <p>W sekcji „Moje bilety” możesz zgłosić zwrot całego opłaconego zamówienia, jeśli wszystkie bilety są ważne i niewykorzystane, a do początku wydarzenia pozostało ponad 24 godziny. W czasie rozpatrywania zwrotu bilety są zablokowane. Po pełnym zwrocie tracą ważność. Jeśli otrzymasz tylko część kwoty, skontaktuj się z nami.</p>
            <p>Termin zwrotu online nie ogranicza praw wynikających z ustawy. Prawo odstąpienia od umowy zależy m.in. od rodzaju wydarzenia. Przy niektórych usługach, np. wstępie na koncert w określonym terminie, może być wyłączone. Informację dotyczącą Twojego wydarzenia znajdziesz przed zakupem. Sprawdź też{' '}
              <a className="text-indigo-700 underline" href="https://prawakonsumenta.uokik.gov.pl/prawo-odstapienia-od-umowy/wylaczenia-prawa-do-odstapienia/">wyjaśnienia UOKiK o wyjątkach od prawa odstąpienia</a>.
            </p>

            <h3 className="font-semibold text-slate-900">Odwołanie, zmiana terminu i reklamacje</h3>
            <p>Jeśli wydarzenie odwołano lub przełożono, skontaktuj się ze sprzedawcą w sprawie zwrotu lub uczestnictwa w nowym terminie. Możesz to zrobić także po zamknięciu zwrotów online. Reklamację dotyczącą wydarzenia wyślij e-mailem lub pocztą do sprzedawcy. Adresy znajdziesz w szczegółach zamówienia i w potwierdzeniu.</p>
            <p>W sprawach płatności, dostępu do biletu i działania portalu napisz na{' '}
              <a className="text-indigo-700 underline" href="mailto:media@inicjatywakatolicka.pl">media@inicjatywakatolicka.pl</a>. Podaj numer zamówienia, opisz problem i oczekiwane rozwiązanie. Nie podawaj danych karty płatniczej.
            </p>
          </section>

          <hr className="my-6 border-gray-200" />

          <div className="text-center">
            <Link href="/" className="text-indigo-600 hover:underline">
              ← Wróć na stronę główną
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
