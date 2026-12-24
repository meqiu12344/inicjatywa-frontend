export type Lesson = {
  id: string;
  title: string;
  summary: string;
  minutes: number;
  steps: readonly { title: string; text: string }[];
  before: string;
  after: string;
  task: string;
  quiz: {
    question: string;
    answers: readonly string[];
    correct: number;
    explanation: string;
  };
};

export const course = [
  {
    id: 'profil',
    title: 'Kto zaprasza na spotkanie?',
    summary: 'Przedstaw wspólnotę tak, by nowa osoba wiedziała, dokąd trafi i kogo może zapytać o szczegóły.',
    minutes: 3,
    steps: [
      {
        title: 'Zacznij od nazwy i miejscowości',
        text: 'Do nazwy wspólnoty dopisz parafię lub miasto. Rozwiń skrót, którym posługujecie się na co dzień. Dodaj logo rozpoznawalne także w małym rozmiarze.',
      },
      {
        title: 'Opowiedz o zwykłym spotkaniu',
        text: 'W dwóch zdaniach opisz, kto się spotyka i co razem robicie. Wspomnij, czy można dołączyć w trakcie roku. W ocenie profilu opis liczy się od 80 znaków.',
      },
      {
        title: 'Wskaż osobę do kontaktu',
        text: 'Podaj publiczny adres e-mail grupy lub numer telefonu do organizacji. Dodaj stronę albo profil społecznościowy i sprawdź, czy odwiedzający znajdzie tam aktualne ogłoszenia.',
      },
    ],
    before: 'Jesteśmy wspólnotą przy parafii. Więcej informacji u lidera.',
    after: 'Wspólnota Źródło działa przy parafii św. Marka w Brzezinach. W środy czytamy Ewangelię i rozmawiamy w małych grupach. Możesz dołączyć w każdą środę. Pytania przyjmuje zespół pod adresem zrodlo@example.org.',
    task: 'Przeczytaj profil oczami osoby spoza parafii. Dopisz, jak wygląda pierwsze spotkanie, i sprawdź publiczny kontakt.',
    quiz: {
      question: 'Dwie wspólnoty mają tę samą nazwę. Co ułatwi uczestnikowi wybór właściwego profilu?',
      answers: [
        'Rok założenia i liczba członków',
        'Nazwa parafii i miejscowość',
        'Hasło roku i cytat patrona',
      ],
      correct: 1,
      explanation: 'Parafia i miejscowość pozwalają od razu powiązać nazwę z miejscem spotkań.',
    },
  },
  {
    id: 'zaproszenie',
    title: 'Jak zaprosić kogoś po raz pierwszy?',
    summary: 'Pokaż w tytule i pierwszych zdaniach, dla kogo jest wydarzenie i jak będzie przebiegać.',
    minutes: 4,
    steps: [
      {
        title: 'Nazwij temat i formę',
        text: 'Jeśli cykl ma własną nazwę, dodaj obok niej kilka słów o spotkaniu. Tytuł „W drodze” może oznaczać pieszą pielgrzymkę, film albo rekolekcje.',
      },
      {
        title: 'Odpowiedz na pierwszą wątpliwość',
        text: 'Pomyśl o osobie, która przychodzi sama. Czy potrzebuje doświadczenia, własnych materiałów albo znajomości wcześniejszych części cyklu? Odpowiedz już w pierwszym akapicie.',
      },
      {
        title: 'Pokaż przebieg spotkania',
        text: 'Wymień dwie lub trzy konkretne części programu. Napisz, co uczestnik zrobi sam, a co w grupie. Pełny opis liczy się w ocenie od 120 znaków.',
      },
    ],
    before: 'W drodze. Zapraszamy wszystkich na kolejne wyjątkowe spotkanie naszego cyklu.',
    after: 'W drodze – warsztaty modlitwy psalmami dla początkujących. Przeczytamy razem jeden psalm, a potem każdy spróbuje ułożyć własną modlitwę w ciszy. Teksty rozdamy na miejscu. Możesz zacząć od tych zajęć.',
    task: 'Przepisz tytuł i pierwsze trzy zdania zaproszenia. Zawrzyj w nich temat, odbiorcę i jedną konkretną czynność z programu.',
    quiz: {
      question: 'Który tytuł najlepiej wyjaśnia nowej osobie, czy odnajdzie się na spotkaniu?',
      answers: [
        'Warsztaty śpiewu liturgicznego dla początkujących',
        'Śpiewajmy razem – kolejna sobota z naszą scholą',
        'Spotkanie muzyczne w sali parafialnej, część druga',
      ],
      correct: 0,
      explanation: 'Pierwszy tytuł podaje formę, rodzaj muzyki i poziom zajęć. Osoba bez doświadczenia wie, że może przyjść.',
    },
  },
  {
    id: 'termin',
    title: 'Termin i miejsce bez niedomówień',
    summary: 'Rozróżnij godzinę zbiórki i rozpoczęcia. Pomóż uczestnikom znaleźć właściwe wejście lub transmisję.',
    minutes: 3,
    steps: [
      {
        title: 'Ustal, kiedy trzeba być na miejscu',
        text: 'Jeśli pielgrzymka zaczyna się wspólną odprawą, podaj jej godzinę jako początek. W programie osobno wymień godzinę wyjazdu i planowany powrót.',
      },
      {
        title: 'Opisz ostatnie metry drogi',
        text: 'Uzupełnij miejscowość, ulicę i numer budynku. W opisie dodaj punkt orientacyjny, np. furtkę od strony biblioteki. Przy spotkaniu online sprawdź link do transmisji lub instrukcji dołączenia.',
      },
      {
        title: 'Porównaj wszystkie terminy',
        text: 'Sprawdź datę i godzinę w formularzu, opisie i na plakacie. Dla cyklu przejrzyj także ostatni termin. Jeśli godzina jest jeszcze nieznana, zostaw ją do uzupełnienia.',
      },
    ],
    before: 'Wyjazd rano spod kościoła. Powrót wieczorem.',
    after: '14 maja o 6.40 zbieramy się przy bramie od strony biblioteki, ul. Lipowa 8 w Brzezinach. Po odprawie o 7.00 ruszamy autokarem. Powrót w to samo miejsce planujemy około 19.30.',
    task: 'Porównaj termin na plakacie z formularzem. Dopisz do opisu wskazówkę, jak znaleźć miejsce zbiórki lub jak dołączyć online.',
    quiz: {
      question: 'O 8.00 zaczyna się obowiązkowa odprawa, a o 8.20 odjeżdża autokar. Jak podać początek?',
      answers: [
        'Wpisz 8.20, a o odprawie przypomnij przy autokarze.',
        'Wpisz 7.45 i pomiń godziny odprawy oraz wyjazdu.',
        'Wpisz 8.00, a w opisie podaj obie godziny i miejsce zbiórki.',
      ],
      correct: 2,
      explanation: 'Uczestnik musi być na odprawie o 8.00. Osobna godzina wyjazdu wyjaśnia, ile czasu zajmie zbiórka.',
    },
  },
  {
    id: 'plakat',
    title: 'Plakat czytelny na telefonie',
    summary: 'Sprawdź, co widać w miniaturze, i wybierz własny plakat lub gotową Kartę Informacyjną IK.',
    minutes: 3,
    steps: [
      {
        title: 'Wybierz grafikę',
        text: 'Jeśli masz oficjalny plakat, prześlij go w formularzu. Gdy zaczynasz od samego opisu wydarzenia, możesz wybrać gotową Kartę Informacyjną IK.',
      },
      {
        title: 'Ustaw kolejność czytania',
        text: 'Najwięcej miejsca przeznacz na nazwę wydarzenia. Tuż obok umieść datę i miejscowość. Na zdjęciu z wieloma detalami połóż pod napisami jednolite tło.',
      },
      {
        title: 'Sprawdź miniaturę',
        text: 'Zmniejsz plakat do szerokości ekranu telefonu. Spróbuj w kilka sekund odczytać nazwę i datę. Program, koszt i sposób zapisów wpisz też w treści wydarzenia.',
      },
    ],
    before: 'Na górze siedem logotypów, pośrodku pełny program, na dole drobnym drukiem nazwa rekolekcji i termin.',
    after: 'Duży tytuł „Rekolekcje w ciszy”. Pod nim „12–14 czerwca • Brzeziny”. Logotypy w jednym rzędzie u dołu. Plan każdego dnia w opisie wydarzenia.',
    task: 'Otwórz grafikę na telefonie. Jeśli trudno odczytać tytuł lub termin, powiększ napisy albo wypróbuj Kartę IK.',
    quiz: {
      question: 'Na telefonie program rekolekcji zajmuje cały plakat, a data jest ledwo widoczna. Co zmienić?',
      answers: [
        'Zostaw układ i zapisz plakat w większej rozdzielczości.',
        'Przenieś harmonogram do opisu i powiększ tytuł oraz datę.',
        'Powiększ tytuł i dopisz pod nim nazwiska wszystkich prowadzących.',
      ],
      correct: 1,
      explanation: 'Krótszy tekst pozwala powiększyć datę i tytuł. Sama zmiana rozdzielczości zachowa proporcje napisów na małym ekranie.',
    },
  },
  {
    id: 'zapisy',
    title: 'Jak wyjaśnić zasady udziału?',
    summary: 'Połącz koszt, termin zgłoszeń i sposób rezerwacji miejsca w jedną krótką instrukcję.',
    minutes: 3,
    steps: [
      {
        title: 'Rozdziel opłatę i zapisy',
        text: 'Nawet bezpłatne warsztaty mogą wymagać rezerwacji. Wybierz właściwy rodzaj opłaty w formularzu i napisz wprost, czy można przyjść bez zgłoszenia.',
      },
      {
        title: 'Wyjaśnij, co obejmuje cena',
        text: 'Przy wyjeździe podaj koszt dla jednej osoby. Wymień, co wchodzi w cenę, np. przejazd i nocleg. Zaznacz, za co uczestnik zapłaci osobno.',
      },
      {
        title: 'Przejdź drogę uczestnika',
        text: 'Podaj termin zapisów i wyjaśnij, co potwierdza rezerwację. Przy biletach zewnętrznych otwórz link na telefonie i sprawdź nazwę wydarzenia, datę oraz cenę w serwisie sprzedaży.',
      },
    ],
    before: 'Warsztaty ikonopisania są bezpłatne. Liczba miejsc ograniczona!',
    after: 'Udział w warsztatach ikonopisania i materiały są bezpłatne. Mamy 12 miejsc. Wypełnij formularz zgłoszeniowy do 5 marca. Rezerwację potwierdzimy e-mailem w ciągu dwóch dni.',
    task: 'Dokończ zdanie „Aby wziąć udział, trzeba…”. Przeczytaj je razem z informacją o opłatach i sprawdź, czy obie wskazówki są zgodne.',
    quiz: {
      question: 'Na bezpłatny warsztat obowiązuje rezerwacja. Które ogłoszenie podaje pełne warunki?',
      answers: [
        'Udział bezpłatny. Zgłoszenia przez formularz do 5 marca. Miejsce potwierdzimy e-mailem.',
        'Udział bezpłatny. Mamy 12 miejsc, dlatego prosimy o punktualność.',
        'Formularz zgłoszeń przyjmujemy do 5 marca. Szczegóły opłat podamy na miejscu.',
      ],
      correct: 0,
      explanation: 'Pierwsza wersja wyjaśnia koszt, sposób i termin zgłoszenia oraz to, po czym uczestnik pozna, że ma miejsce.',
    },
  },
  {
    id: 'promocja',
    title: 'Jedno wydarzenie, różne zaproszenia',
    summary: 'W sekcji „Materiały i QR” bezpłatnie przygotujesz post, relację i ogłoszenie na parafialną tablicę.',
    minutes: 4,
    steps: [
      {
        title: 'Dobierz format do miejsca publikacji',
        text: 'Dla aktualnego, opublikowanego wydarzenia wybierz w sekcji „Materiały i QR” „Post” (1080 × 1350 px) albo „Relacja” (1080 × 1920 px). Obejrzyj oba podglądy, zanim pobierzesz grafikę.',
      },
      {
        title: 'Skróć zaproszenie do jednej prośby',
        text: 'Do posta skopiuj zaproszenie i link do wydarzenia. Przygotowując tekst do odczytania po Mszy, wybierz „Ogłoszenie parafialne” i powiedz, gdzie słuchacze znajdą szczegóły.',
      },
      {
        title: 'Sprawdź kod na papierze',
        text: 'Do ogłoszenia na tablicę pobierz kod QR. Podpisz, co otworzy, i zeskanuj próbny wydruk telefonem. Przed wyjściem z sekcji „Materiały i QR” pobierz gotową grafikę i skopiuj poprawiony tekst.',
      },
    ],
    before: 'Zapraszamy na koncert! Szczegóły w internecie. Zeskanuj kod.',
    after: 'Koncert kolęd scholi parafialnej odbędzie się 6 stycznia o 17.00 w kościele św. Marka. Wstęp wolny. Zeskanuj kod QR, aby zobaczyć program i adres kościoła.',
    task: 'Ułóż jedno zdanie do posta z linkiem i drugie na tablicę z kodem QR. Sprawdź, czy oba prowadzą do tego samego wydarzenia.',
    quiz: {
      question: 'Większość odbiorców czyta post na telefonie. Jak ułatwić im otwarcie wydarzenia?',
      answers: [
        'Umieść duży kod QR na grafice i zostaw opis bez linku.',
        'Podaj adres strony głównej i nazwę organizatora.',
        'Dodaj do treści posta bezpośredni link do wydarzenia.',
      ],
      correct: 2,
      explanation: 'Odbiorca może otworzyć link od razu na tym samym telefonie. Kod QR szczególnie przydaje się na wydruku.',
    },
  },
  {
    id: 'spolecznosc',
    title: 'Jak zaprosić do kolejnych spotkań?',
    summary: 'Pomóż uczestnikom wybrać między obserwowaniem jednego wydarzenia a śledzeniem całej wspólnoty.',
    minutes: 3,
    steps: [
      {
        title: 'Zapytaj, co interesuje uczestnika',
        text: 'Osobie zainteresowanej konkretnym terminem pokaż serce przy wydarzeniu. Jeśli pyta o kolejne spotkania, skieruj ją na publiczny profil organizatora.',
      },
      {
        title: 'Pokaż, gdzie wrócić',
        text: 'Po zalogowaniu uczestnik znajdzie obserwowane wydarzenia i organizatorów w sekcji „Moja Inicjatywa”. Przy wybranym wydarzeniu może ustawić przypomnienie.',
      },
      {
        title: 'Zakończ spotkanie konkretną propozycją',
        text: 'Podziękuj za udział i powiedz, co planujecie dalej. Wybierz jeden link pasujący do tej zapowiedzi. Obserwacja nie rezerwuje miejsca na wydarzeniu.',
      },
    ],
    before: 'Dziękujemy za udział w wieczorze uwielbienia. Bądźcie z nami na bieżąco!',
    after: 'Dziękujemy za wspólny śpiew. Wiosną planujemy kolejne wieczory uwielbienia. Na naszym profilu w Inicjatywie Katolickiej wybierz „Obserwuj organizatora”. Najbliższe spotkania znajdziesz w sekcji „Moja Inicjatywa”.',
    task: 'Napisz krótkie podziękowanie po spotkaniu. Jeśli znasz już kolejny termin, dodaj link do wydarzenia. Jeśli planujesz cały cykl, wskaż profil organizatora.',
    quiz: {
      question: 'Uczestnik chce poznawać kolejne wydarzenia wspólnoty, także te jeszcze nieogłoszone. Co mu polecisz?',
      answers: [
        'Ustawienie przypomnienia o najbliższym spotkaniu',
        'Obserwowanie profilu organizatora',
        'Dodanie do obserwowanych jednego warsztatu',
      ],
      correct: 1,
      explanation: 'Obserwowanie organizatora pozwala wracać do zapowiedzi różnych wydarzeń tej wspólnoty, gdy zostaną opublikowane.',
    },
  },
  {
    id: 'statystyki',
    title: 'Co naprawdę mówią liczby na pulpicie?',
    summary: 'Porównaj dwa okresy, odróżnij kliknięcia od sprzedaży i wybierz jedną zmianę do sprawdzenia.',
    minutes: 4,
    steps: [
      {
        title: 'Zacznij od jednego pytania',
        text: 'Jeśli chcesz sprawdzić zainteresowanie biletami na koncert, znajdź go w sekcji „Wyniki wydarzeń”. Zestaw wyświetlenia z kliknięciami w bilety. Liczby u góry pulpitu obejmują całe konto.',
      },
      {
        title: 'Porównaj ten sam wskaźnik',
        text: 'Na wykresie „Aktywność dzień po dniu” wybierz wskaźnik i włącz porównanie z poprzednim okresem. Sprawdź, czy w obu okresach trwały zapisy i ile wydarzeń promowano.',
      },
      {
        title: 'Zaplanuj jeden test',
        text: 'Jeśli wiele osób otwiera stronę, a mało klika w bilety, sprawdź link i widoczność ceny. Zmień jeden element opisu, zapisz datę i wróć do wyników po tygodniu.',
      },
    ],
    before: 'W tym tygodniu sprzedaliśmy 12 biletów dzięki nowemu plakatowi.',
    after: 'W tym tygodniu odnotowaliśmy 12 kliknięć w bilety, tydzień wcześniej 8. Liczbę zakupów sprawdzimy u sprzedawcy. W dniu zmiany plakatu wysłaliśmy też zaproszenia.',
    task: 'Wybierz jeden wskaźnik i zapisz jego wartość dla dwóch okresów. Dopisz jedną rzecz, którą chcesz sprawdzić. Jeśli brakuje danych, ustal termin pierwszego porównania.',
    quiz: {
      question: 'Pulpit pokazuje 20 wyświetleń wydarzenia i 4 kliknięcia w bilety. Co wiesz na pewno?',
      answers: [
        'Cztery osoby kupiły bilety.',
        'Co piąty odwiedzający kupił bilet.',
        'Portal odnotował cztery kliknięcia w link do biletów.',
      ],
      correct: 2,
      explanation: 'Kliknięcie oznacza użycie linku. Jedna osoba może kliknąć kilka razy. Faktyczną liczbę zakupów potwierdzi raport sprzedaży.',
    },
  },
] as const satisfies readonly Lesson[];

export type LessonId = typeof course[number]['id'];
