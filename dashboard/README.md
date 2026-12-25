# Dashboardy miejscowości gminy Ozimek

Katalog obejmuje Ozimek i 13 sołectw. Każdy plik `localities/*.yaml` opisuje kompletną konfigurację miejscowości. Wspólny szablon tworzy z niego osobną stronę i odnośnik w katalogu. Instrukcja dodawania miejscowości, schemat i przykład są w [skillu `ozimek-dashboard`](skills/ozimek-dashboard/SKILL.md). [Katalog gminy Ozimek](https://strzelcu.github.io/gmina-ozimek/)

## Uruchomienie

Uruchom polecenia z katalogu głównego repozytorium, używając Node.js 24.

```sh
npm ci --prefix dashboard
npm run check --prefix dashboard
npm run build --prefix dashboard
npm run preview --prefix dashboard
```

Podgląd używa adresu `http://localhost:4173/gmina-ozimek/`. Kompilacja zapisuje katalog, strony miejscowości i kalendarze w `dashboard/dist/`. Przy innym prefiksie ustaw tę samą wartość `DASHBOARD_BASE_PATH` podczas kompilacji, podglądu i testów.

Opcjonalne `npm run data --prefix dashboard` pobiera migawki do `dashboard/public/data/`. Uruchom to polecenie przed kompilacją, aby dołączyć migawki do paczki. Migawki i wynik kompilacji są generowane lokalnie i przez GitHub Actions. Przeglądarka odświeża dane przy otwarciu strony, co godzinę i po kliknięciu przycisku odświeżania. Pamięć podręczna jest osobna dla każdej miejscowości.

Dashboardy działają bez analityki i śledzenia odwiedzin. Przeglądarka zachowuje lokalnie dane źródłowe, w tym prognozy, ostrzeżenia i odczyty, aby móc je wyświetlić przy chwilowym braku połączenia. [Zgłoszenia w repozytorium](https://github.com/strzelcu/gmina-ozimek-dash/issues)

## Kalendarz odbioru odpadów

Kompilacja generuje plik `.ics` z pełnym harmonogramem YAML dla danej miejscowości, rejonu i okresu. Notatki każdego odbioru zawierają przypomnienie o wystawieniu odpadów, dane PSZOK z `pszok.yaml` i gminne instrukcje segregacji z `sorting-guides.yaml`. Te same odnośniki są widoczne nad kafelkiem PSZOK w sekcji **„Wywóz odpadów”**. Po sprawdzeniu zmienionych terminów zaktualizuj pole `verifiedAt` w YAML. Panel pokazuje okres, datę wersji i przycisk pobrania przy każdym dostępnym harmonogramie.

Po kompilacji uruchom `npm run test:calendars --prefix dashboard`, aby zaimportować wszystkie pliki w kliencie `khal` i porównać terminy, frakcje i notatki z YAML. Klient `khal` może być dostępny w `PATH` lub pod ścieżką wskazaną zmienną `KHAL_BIN`. GitHub Actions sprawdza import i układ przed wdrożeniem.

## Widok podstawowy i odzyskiwanie

Podczas uruchamiania katalog i dashboardy pokazują wskaźnik ładowania stylowany w HTML. Pierwszy render aplikacji zastępuje go docelową stroną. Błąd uruchomienia lub upływ 8 sekund odsłania widok podstawowy. Zawiera listę miejscowości, harmonogramy, odnośniki do plików `.ics`, dane PSZOK i źródła. Przy wyłączonym JavaScript pojawia się od razu. Link „Spróbuj ponownie” pobiera stronę ponownie. Po błędzie aplikacji można też wyczyścić zapisane dane bieżącej miejscowości.

Aplikacja sprawdza strukturę i daty odczytów przed użyciem danych z API, opublikowanych kopii i pamięci przeglądarki. Wyjątki w renderowaniu mają komunikat oraz przycisk ponowienia w danej sekcji. [Scenariusze testów awarii](tests/browser/recovery.spec.ts)

## Testy

`npm run check --prefix dashboard` sprawdza schematy YAML, dane PSZOK, przekierowanie do Szczedrzyka i testy jednostkowe aktualnej aplikacji. Testy sprawdzają też zachowanie zasobów z wcześniejszych wydań.

### Układ i działanie w przeglądarce

```sh
npm exec --prefix dashboard -- playwright install --only-shell chromium
npm run build --prefix dashboard
npm run test:responsive --prefix dashboard
```

Playwright sprawdza katalog i wszystkie strony miejscowości w Chromium przy 42 szerokościach od 320 do 1920 px. Sprawdza progi z CSS oraz zmiany liczby kolumn w siatkach katalogu i czujników, w tym 1 px przed i po każdej granicy. Scenariusze obejmują nawigację, odświeżanie, przewijanie tabel, wykresy, rozwijane sekcje oraz ładowanie i niedostępność danych. Testy używają stałych odpowiedzi API i daty wybranej na podstawie harmonogramu z YAML.

| Przejście do szerszego ekranu | Zmiana układu |
| --- | --- |
| 380 → 381 px | Odczyty PM oraz metryki słońca i pylenia przechodzą z jednej do dwóch kolumn. |
| 420 → 421 px | Ikona w nagłówku rośnie z 36 do 44 px. |
| 600 → 601 px | „Na dziś” i rodzaje odpadów przechodzą z jednej do dwóch kolumn. |
| 640 → 641 px | Wodowskazy przechodzą z jednej do dwóch kolumn, pylenie z dwóch do czterech. Na wykresach pojawiają się dodatkowe etykiety osi. |
| 760 → 761 px | Przycisk odświeżania i stopień ostrzeżenia przechodzą z układu pionowego na boczny. |
| 900 → 901 px | „Na dziś” przechodzi z dwóch do czterech kolumn, rodzaje odpadów z dwóch do trzech. |
| 1000 → 1001 px | Prognozy godzinowa i pięciodniowa ustawiają się obok siebie pod aktualną pogodą. |
| 1100 → 1101 px | Sześć metryk pogody trafia do jednego wiersza. |
| 1150 → 1151 px | Trzy wodowskazy mieszczą się w jednym wierszu. |

GitHub Actions uruchamia te testy także w pull requestach do `main`. Przy błędzie testu artefakty przebiegu zawierają zrzuty ekranu i ślady Playwright.

## Źródła

- **Geolokacja.** Pogoda, słońce, prognoza pylenia i odległości używają punktu z PRNG. Adres rekordu PRNG i kod SIMC są w YAML. [PRNG](https://www.geoportal.gov.pl/pl/dane/panstwowy-rejestr-nazw-geograficznych-prng/) · [Open-Meteo](https://open-meteo.com/)
- **Powietrze.** Dashboard pokazuje wszystkie potwierdzone czujniki danej miejscowości. Gdy miejscowość nie ma własnych czujników, wyświetla do trzech najbliższych urządzeń z etykietą „Spoza miejscowości”. Odległość liczona jest od punktu PRNG do współrzędnych czujnika. Brak odczytu i dane starsze od sześciu godzin są oznaczone przy urządzeniu. Bieżące pomiary pochodzą z Syngeos. Na stronie gminy panel pomiarów otwiera przycisk „Jakość powietrza”. [Gmina Ozimek](https://ozimek.pl/) · [Syngeos](https://panel.syngeos.pl/)
- **Wody.** Odległość do cieku jest liczona od punktu miejscowości do najbliższego odcinka osi cieku w MPHP. Kafelek pokazuje przypisane wodowskazy IMGW z odczytem stanu wody i datą pomiaru. Starsze odczyty mają osobne oznaczenie. Ostrzeżenia są filtrowane według powiatu i zlewni. [MPHP](https://dane.gov.pl/pl/dataset/2167%2Cmapa-podzialu-hydrograficznego) · [IMGW](https://danepubliczne.imgw.pl/api/data/hydro/format/html)
- **Odpady.** Terminy dla zabudowy jednorodzinnej pochodzą z gminnych PDF-ów na 2026 r. oraz z 11 PDF-ów na okres od 1 stycznia do 30 kwietnia 2027 r. W 2027 r. Nowa Schodnia ma rejon 1 dla ul. Skrajnej i rejon 11 dla pozostałych ulic. Kafelek u góry pokazuje wszystkie zweryfikowane odbiory od dziś do siódmego dnia włącznie. Kafelki pod tygodniową listą pokazują najbliższe terminy pozostałych frakcji na podstawie wszystkich opublikowanych harmonogramów dla danego obszaru. Daty z kolejnego harmonogramu prowadzą do jego PDF-u. [Harmonogramy gminy](https://ozimek.pl/50229-ochrona-srodowiska-50229/32282-harmonogram-wywozu-odpadow-32282.html)
- **PSZOK.** Osobny kafelek w sekcji „Wywóz odpadów” pokazuje dane punktu w Antoniowie dla wszystkich miejscowości gminy. Nazwa gminy w pliku `pszok.yaml` odpowiada polu `municipality` w konfiguracjach miejscowości. [Konfiguracja PSZOK](pszok.yaml) · [Zasady i godziny PGKiM](https://pgkim.ozimek.pl/9-gospodarka-komunalna/61-pszok.html)

## Publikacja i wycofanie

Workflow głównej witryny `strzelcu/strzelcu.github.io` buduje wskazany commit `strzelcu/gmina-ozimek-dash`, dołącza `dashboard/dist/` jako `out/gmina-ozimek/` i publikuje przekierowanie z `/szczedrzyk/`. To repozytorium publikuje ten sam plik `redirect/index.html` pod `/gmina-ozimek-dash/`.

Paczka produkcyjna zachowuje JS, CSS i pliki `.ics` z poprzedniego wydania przez godzinę od przygotowania paczki. Testy przeglądarkowe sprawdzają paczkę oraz uruchomienie poprzedniego HTML z zachowanych zasobów. Błąd sprawdzenia zatrzymuje wdrożenie.

Po scaleniu zmian w tym repozytorium zaktualizuj SHA źródła w pull requeście do głównej witryny. Po udanym `deploy` sprawdź katalog, dashboard miejscowości i przekierowanie. Aby przywrócić poprzednie wydanie wraz z jego konfiguracją kompilacji, cofnij commit publikacji w głównej witrynie. [Workflow źródłowy](../.github/workflows/pages.yml) · [Workflow głównej witryny](https://github.com/strzelcu/strzelcu.github.io/blob/main/.github/workflows/pages.yml)
