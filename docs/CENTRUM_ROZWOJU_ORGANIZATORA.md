# Centrum Rozwoju Organizatora

Plan uzgodniony z właścicielem portalu. Numeracja określa zakres kolejnych wdrożeń.

| Etap | Zakres | Widok |
| --- | --- | --- |
| I | Pulpit organizatora i rozbudowane statystyki | `/moje-wydarzenia/statystyki` |
| II | Automatyczna ocena jakości wydarzeń i profilu | Pulpit i formularze edycji |
| III | Inteligentne rekomendacje | Pulpit |
| IV | Centrum promocji i generowanie materiałów | `/moje-wydarzenia/promocja` |
| V | Odznaki, osiągnięcia i rozwój organizatora | `/moje-wydarzenia/statystyki#odznaki` |
| VI | Akademia organizatora | `/moje-wydarzenia/akademia` |
| VII | Asystent AI organizatora | W planie |

## Etap V

Organizator otwiera „Moje odznaki” na liście swoich wydarzeń albo „Zobacz odznaki” na pulpicie.
Każdy z dziewięciu celów daje jedną odznakę. Poziomy od 1 do 4 zaczynają się odpowiednio od 0, 3, 6 i 9 odznak.

| Grupa | Kryteria |
| --- | --- |
| Publikacje | 1, 5 i 10 własnych widocznych wydarzeń o statusie publicznym. Minione wydarzenia też się liczą. Jeden wpis cykliczny liczy się raz. |
| Jakość informacji | Jeden zatwierdzony profil z oceną 100/100, jedno publiczne wydarzenie z oceną co najmniej 90/100 i trzy takie wydarzenia. |
| Społeczność | 1 i 10 aktywnych obserwacji własnych wydarzeń łącznie oraz 5 obserwacji zatwierdzonych profili łącznie. Są to sumy obserwacji, a jedna osoba może obserwować kilka pozycji. |

Panel korzysta z istniejącego, prywatnego raportu `/api/statistics/organizer/dashboard/`.
Liczy stan konta z chwili sporządzenia raportu, niezależnie od wybranej liczby dni.
Po zmianach w obserwacjach, profilu lub wydarzeniach odznaki i poziom mogą się zmienić.
Nie zapisujemy dat ani historii odznak. Wynik nie wpływa na widoczność, moderację, płatne wyróżnienia ani publiczny ranking.

Dla konta bez opublikowanego wydarzenia pierwszym celem jest debiut.
Później panel proponuje cel o najwyższym odsetku realizacji, dla którego ma dostępne działanie.
Przy remisie zachowuje kolejność celów z listy. Zmiana kolejności wyników według ruchu nie zmienia celu.
Dla konta administracyjnego bez zatwierdzonego profilu cele związane z profilem nie są proponowane.

Reguły i progi są w `src/app/moje-wydarzenia/statystyki/achievements.ts`. Testy obejmują
`tests/organizer-achievements.test.cjs` i `e2e/tests/centrum-achievements.spec.ts`.

## Etap VI

Akademię można otworzyć na pulpicie, z listy wydarzeń lub z wybranego celu w sekcji odznak.
Każdą lekcję można też otworzyć przez `/moje-wydarzenia/akademia?lekcja=<id>`.
Obsługiwane identyfikatory to `profil`, `zaproszenie`, `termin`, `plakat`, `zapisy`,
`promocja`, `spolecznosc` i `statystyki`. Inne wartości prowadzą do planu nauki.

- Akademia korzysta z uprawnień i prywatnego raportu pulpitu z ostatnich 30 dni. Sprawdza identyfikator właściciela.
- Pierwszeństwo ma ostatnio otwarta, niedokończona lekcja. Następnie wybieramy temat ze wskazówek organizatora, a na końcu pierwszą pozostałą lekcję.
- Każda lekcja zawiera trzy wskazówki, przykład przed zmianą i po niej, zadanie oraz pytanie z wyjaśnieniem. Zadanie otwiera narzędzie w nowej karcie. Organizator sam decyduje o zapisie zmian w formularzu.
- Po poprawnej odpowiedzi organizator może ukończyć lekcję. Ukończenie można cofnąć i ponownie rozwiązać quiz. Nie zmienia to odznak, rankingu ani uprawnień.
- W przeglądarce zapisujemy identyfikator ostatniej lekcji i osobne znaczniki ukończenia pod prefiksem `ik:academy:v1:<id konta>:`. Nie zapisujemy raportu ani odpowiedzi. Każde konto ma osobny postęp na danym urządzeniu. Wyczyszczenie danych strony usuwa ten zapis. Przy zablokowanym zapisie przeglądarka przechowuje postęp w pamięci na czas korzystania z Akademii.

Treść, dobór tematów i obsługa postępu są w `src/app/moje-wydarzenia/akademia/`.
Testy obejmują `tests/organizer-academy.test.cjs` i `e2e/tests/centrum-academy.spec.ts`.
