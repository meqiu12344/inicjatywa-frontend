# Testy E2E (Playwright)

Testy całej strony w prawdziwej przeglądarce: strony publiczne, wyszukiwarka, kalendarz,
rejestracja z mailem weryfikacyjnym, logowanie, reset hasła, profil, panel organizatora
(dodawanie, edycja, usuwanie wydarzeń), moderacja w panelu admina, newsletter, bilety,
promocja, zgłoszenia błędów i strefa dla mediów.

## Uruchomienie

```bash
npm run test:e2e            # cały zestaw (desktop + telefon)
npm run test:e2e:ui         # tryb interaktywny
npm run test:e2e:report     # raport HTML ostatniego przebiegu
npx playwright test auth    # jeden plik
```

Pierwszy raz na nowej maszynie: `npx playwright install chromium`.

Playwright sam stawia cały stack, nic nie trzeba uruchamiać ręcznie:

| Serwis | Adres | Skąd |
|---|---|---|
| Django | `http://127.0.0.1:8100` | `e2e/scripts/backend.mjs`, ustawienia `catholic_events.settings_e2e` |
| Next.js | `http://localhost:3100` | `e2e/scripts/frontend.mjs`, produkcyjny build w `.next-e2e/` |

Pod `:8100` stoi małe proxy round-robin przed kilkoma procesami `runserver` (`:8101…`, liczba:
`E2E_BACKEND_PROCESSES`, domyślnie ⅓ wątków CPU, max 4) — jeden proces Pythona nie nadążał za
przeglądarkami z kilku workerów. Log żądań i błędy Django: `e2e/.run/logs/`.
Liczba workerów Playwrighta to domyślnie ⅓ wątków CPU (więcej przeglądarek = timeouty z braku CPU).
Gdy komputer jest zajęty innymi programami (gry, komunikatory, aktualizacje), uruchamiaj z
`npx playwright test --workers=2`, a pojedyncze porażki sprawdzaj przez `npx playwright test --last-failed`.

- **Baza** — przy każdym starcie świeża SQLite w `e2e/.run/` z danymi z `manage.py seed_e2e`
  (konta, wydarzenia w różnych stanach, newsletter, bilety). Zmigrowana baza wzorcowa jest
  cache'owana w `e2e/.cache/` po hashu migracji — pierwszy start ~1 min, kolejne kilka sekund.
- **Maile** — trafiają do plików w `e2e/.run/emails/`; testy czytają z nich linki
  (weryfikacja konta, reset hasła, newsletter). Nic nie wychodzi na zewnątrz.
- **Zewnętrzne usługi** — Stripe ma klucz-atrapę, Cloudinary i Meta CAPI są wyłączone,
  reCAPTCHA pominięta, build frontendu ma `NEXT_PUBLIC_APP_ENV=test` (bez GA/Meta Pixel).
- **Build frontendu** jest pomijany, gdy od poprzedniego nie zmieniło się nic w `src/`, `public/`
  ani w konfiguracji. `E2E_FORCE_BUILD=1` wymusza nowy.
- Poza CI Playwright używa już działających serwerów na tych portach. Do szybkiej pracy nad
  testami można je postawić raz w osobnych terminalach: `npm run e2e:backend`, `npm run e2e:frontend`.
  Uwaga: backend przy starcie zawsze kasuje i zasiewa bazę od nowa.

Konta z seeda (hasło `E2e-Haslo-2026!`): `user@e2e.test`, `organizer@e2e.test`,
`admin@e2e.test`, `unverified@e2e.test`. Wszystkie dane są w `e2e/.run/seed.json`.

## Bilety i logowanie w dwóch trybach

W katalogu strony uruchom `npm run test:e2e:tickets`. Przy osobnych katalogach roboczych Git ustaw najpierw `E2E_BACKEND_DIR` na katalog właściwego `manage.py` i w razie potrzeby `E2E_PYTHON` na interpreter przygotowanego środowiska Django. Potrzebujesz zainstalowanych zależności strony i Chromium. Pozostaw wolne lokalne porty. Skrypt nie używa działających wcześniej serwerów i odmawia startu z `E2E_BASE_URL` albo `E2E_API_URL`.

Każdy przebieg uruchamia lokalne usługi, odtwarza bazę SQLite w `e2e/.run/` z przykładowymi danymi i loguje przez formularz uczestnika, organizatora oraz administratora. Korzysta z jednego workera Playwright bez automatycznych powtórek. Zewnętrzne strony Stripe zastępują atrapy. Nie podawaj prawdziwych danych ani kluczy.

| Tryb | Scenariusze do zaliczenia | Spodziewane pominięcia |
| --- | --- | --- |
| `disabled` | 12 wspólnych i 2 kontrole odmowy zakupu, łącznie 14 | 8 prób symulacji |
| `simulation` | 12 wspólnych, 4 atrapy odpowiedzi Stripe i 4 zakupy w lokalnym symulatorze, łącznie 20 | 2 kontrole wyłączonej sprzedaży |

Warunkiem sukcesu jest **22/22 różnych scenariuszy** w odpowiednich trybach. Trzy logowania na tryb liczymy osobno. Skrypt sprawdza wyniki obu plików i sumę unikalnych przypadków, więc próby pominiętej w obu trybach nie zaliczy jako udanej. Przy dodawaniu scenariusza zaktualizuj oczekiwane liczby w `e2e/scripts/tickets.mjs`.

Przy błędzie sprawdź nazwę trybu, lokalizację scenariusza i stan usługi. Jeśli pierwszy przebieg nie przejdzie, skrypt kończy pracę błędem przed symulacją. Zestaw nie zapisuje raportu z treścią asercji, nagrań, śladów ani zrzutów ekranu. Nie dołączaj do raportów katalogów sesji i lokalnych danych. Wynik SQLite nie rozstrzyga współbieżności rezerwacji i wejść na MariaDB.

## Smoke na produkcji / teście

Testy oznaczone `@smoke` tylko czytają (bez logowania, bez założeń o danych):

```powershell
$env:E2E_BASE_URL = "https://inicjatywakatolicka.pl"; npx playwright test; Remove-Item Env:E2E_BASE_URL
```

API wyliczane jest jako `api.<domena>` (lub `E2E_API_URL`). Ruch do GA/Meta oraz liczniki portalu
(wyświetlenia wydarzeń i reklam, logi frontendu) są blokowane, żeby nie zafałszować statystyk.
`test.inicjatywakatolicka.pl` jest za Cloudflare Access, więc tam smoke nie przejdzie bez dostępu.

## Zasady pisania testów

- Selektory po roli i nazwie (`getByRole`, `getByLabel`) — tak, jak widzi stronę użytkownik.
- Test nie zmienia danych z seeda, z których korzystają inne testy. Własne dane tworzy przez
  `api` (`api.register()`, `api.createEvent()`, `api.createPublicEvent()`), a do maili używa `mailbox`.
- Fixture `page` z `support/fixtures.ts` oblewa test przy każdym nieobsłużonym błędzie JS i czeka
  na hydratację Reacta po `goto` (kliknięcie przed hydratacją na stronie statycznej przepada).
- Znane błędy aplikacji są opisane testami z `test.fail(...)` i komentarzem. Gdy ktoś naprawi
  błąd, Playwright zgłosi „expected to fail, but passed” — wtedy usuń `test.fail`.

## Struktura

```
e2e/
  scripts/        start backendu i frontendu dla testów
  support/        env, seed, skrzynka mailowa, klient API, fixture'y
  tests/          specyfikacje (*.mobile.spec.ts biegną tylko na telefonie, smoke na obu)
```
