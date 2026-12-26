'use client';

import Link from 'next/link';
import { Shield } from 'lucide-react';
import { openConsentSettings } from '@/lib/consent';

export default function PrivacyPolicyPage() {
  return (
    <div className="min-h-screen bg-gray-50 py-12 px-4">
      <div className="max-w-3xl mx-auto">
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-5 sm:p-8">
          <div className="flex items-center gap-3 mb-6">
            <Shield className="h-8 w-8 shrink-0 text-indigo-600" aria-hidden />
            <h1 className="text-2xl sm:text-3xl font-bold text-gray-900">Polityka prywatności</h1>
          </div>

          <p className="text-gray-700 mb-6">
            Dbamy o Twoją prywatność. Poniżej znajdziesz szczegółowe informacje dotyczące przetwarzania Twoich danych osobowych w serwisie <strong>inicjatywakatolicka.pl</strong>.
          </p>

          <hr className="my-6 border-gray-200" />

          <div className="space-y-6">
            <section>
              <h2 className="text-xl font-bold text-gray-900 mb-3">1. Administrator danych</h2>
              <p className="text-gray-700">
                Administratorem danych osobowych jest właściciel serwisu. Kontakt: <a href="mailto:media@inicjatywakatolicka.pl" className="text-indigo-600 hover:underline">media@inicjatywakatolicka.pl</a>
              </p>
            </section>

            <section>
              <h2 className="text-xl font-bold text-gray-900 mb-3">2. Jakie dane zbieramy?</h2>
              <ul className="list-disc list-inside space-y-2 text-gray-700">
                <li>Adres e-mail (rejestracja, newsletter, kontakt)</li>
                <li>Dane podane w formularzach (imię, nazwisko, miasto, organizacja)</li>
                <li>Dane techniczne: adres IP, cookies, logi serwera, informacje o przeglądarce</li>
              </ul>
            </section>

            <section>
              <h2 className="text-xl font-bold text-gray-900 mb-3">3. W jakim celu przetwarzamy dane?</h2>
              <ul className="list-disc list-inside space-y-2 text-gray-700">
                <li>Realizacja usług serwisu (rejestracja, logowanie, obsługa konta, newsletter)</li>
                <li>Kontakt z użytkownikami</li>
                <li>Obsługa płatności i promocji wydarzeń</li>
                <li>Analiza statystyk i poprawa działania strony</li>
                <li>Zapewnienie bezpieczeństwa serwisu</li>
              </ul>
            </section>

            <section>
              <h2 className="text-xl font-bold text-gray-900 mb-3">4. Podstawa prawna przetwarzania</h2>
              <ul className="list-disc list-inside space-y-2 text-gray-700">
                <li>Zgoda użytkownika (art. 6 ust. 1 lit. a RODO)</li>
                <li>Realizacja umowy (art. 6 ust. 1 lit. b RODO)</li>
                <li>Obowiązek prawny (art. 6 ust. 1 lit. c RODO)</li>
                <li>Prawnie uzasadniony interes administratora (art. 6 ust. 1 lit. f RODO)</li>
              </ul>
            </section>

            <section>
              <h2 className="text-xl font-bold text-gray-900 mb-3">5. Udostępnianie danych</h2>
              <p className="text-gray-700">
                Do działania portalu korzystamy z usług dostawców hostingu, newslettera i płatności.
                W zależności od Twoich ustawień dane związane z pomiarem ruchu i skuteczności reklam
                mogą również trafiać do Google i Meta. Szczegóły znajdziesz w punkcie 7.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-bold text-gray-900 mb-3">6. Twoje prawa</h2>
              <ul className="list-disc list-inside space-y-2 text-gray-700">
                <li>Prawo dostępu do swoich danych</li>
                <li>Prawo do poprawiania i usunięcia danych</li>
                <li>Prawo do ograniczenia przetwarzania</li>
                <li>Prawo do przenoszenia danych</li>
                <li>Prawo do cofnięcia zgody w dowolnym momencie</li>
                <li>Prawo do wniesienia skargi do organu nadzorczego (PUODO)</li>
              </ul>
            </section>

            <section id="cookies" className="scroll-mt-32 space-y-3 text-gray-700">
              <h2 className="text-xl font-bold text-gray-900">7. Pliki cookies i pamięć przeglądarki</h2>
              <p>
                Niezbędne dane pozwalają m.in. utrzymać sesję po zalogowaniu i zapamiętać wybór dotyczący
                cookies. Możesz korzystać z portalu, w tym kupować bilety, bez zgody na opcjonalne pomiary.
              </p>
              <ul className="list-disc space-y-2 pl-5">
                <li><strong>Analityka.</strong> Statystyki portalu i Google Analytics pomagają sprawdzić, które treści i funkcje są przydatne.</li>
                <li><strong>Marketing.</strong> Google Ads i Meta pomagają mierzyć skuteczność reklam.</li>
              </ul>
              <p>
                Obie opcje są domyślnie wyłączone. Wybór zapisujemy na 180 dni w pamięci lokalnej
                przeglądarki dla tej domeny. Na innym urządzeniu lub po usunięciu danych strony zapytamy ponownie.
                W każdej chwili możesz zmienić ustawienia lub wycofać zgodę, także przez „Ustawienia cookies” w stopce.
              </p>
              <button
                type="button"
                aria-haspopup="dialog"
                className="btn min-h-11 bg-primary-700 text-white hover:bg-primary-800"
                onClick={openConsentSettings}
              >
                Zmień ustawienia cookies
              </button>
            </section>

            <section>
              <h2 className="text-xl font-bold text-gray-900 mb-3">8. Okres przechowywania danych</h2>
              <p className="text-gray-700">
                Dane są przechowywane przez okres korzystania z serwisu oraz przez czas wymagany przepisami prawa lub do momentu cofnięcia zgody.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-bold text-gray-900 mb-3">9. Kontakt</h2>
              <p className="text-gray-700">
                Wszelkie pytania dotyczące naszej Polityki prywatności prosimy kierować na adres: <a href="mailto:media@inicjatywakatolicka.pl" className="text-indigo-600 hover:underline">media@inicjatywakatolicka.pl</a>
              </p>
            </section>
          </div>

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
