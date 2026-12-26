import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { readLocalitiesWithSortingGuides, readPszok } from "../../scripts/localities.mjs";
import { wasteCalendar } from "../../scripts/waste-calendar.mjs";
import { rankedSensors, type Locality } from "../../src/lib/locality.ts";
import { fractionEmoji, wasteFractionLabel, type Fraction } from "../../src/lib/waste.ts";
import { checkLayout, widths } from "./layout.ts";
import { mockSources } from "./sources.ts";

const localities: Locality[] = readLocalitiesWithSortingGuides();
const pszokPoints = readPszok();
const linkedSections = ["air-measurements", "weather-details", "pollen-title", "waste-details"];
const directoryLinkName = ({ name, kind }: Locality) => `${name} ${kind === "city" ? "Miasto" : "Sołectwo"}`;

async function openDashboard(page: Page, locality: Locality) {
  const document = await page.goto(`${locality.slug}/`);
  expect(document?.status()).toBe(200);
  // Inspect the generated HTML too. The application can set the title after a server fallback.
  const metadata = await page.evaluate(html => {
    const generated = new DOMParser().parseFromString(html, "text/html");
    return { title: generated.title, description: generated.querySelector('meta[name="description"]')?.getAttribute("content") };
  }, await document!.text());
  expect(metadata.title).toBe(`${locality.name} · Dashboard miejscowości`);
  expect(metadata.description).toContain(`${locality.name}, ${locality.municipality}.`);
  await expect(page.getByRole("heading", { level: 1, name: locality.name })).toBeVisible();
  const parts = page.locator(".locality-heading h1 + .locality-parts");
  if (locality.parts?.length) {
    await expect(parts).toBeVisible();
    await expect(parts).toHaveText(locality.parts.join(", "));
  } else {
    await expect(parts).toHaveCount(0);
  }
}

async function ready(page: Page, locality: Locality) {
  await expect(page.getByRole("button", { name: "Odśwież dane" })).toBeEnabled();
  if (locality.air.sensors.length) await expect(page.locator(".air-forecast svg")).toBeVisible();
  else await expect(page.getByText("Brak zweryfikowanych czujników w danych dla tej miejscowości.")).toBeVisible();
  await expect(page.getByText(/Godzina prognozy:/)).toBeVisible();
}

async function checkFooter(page: Page, locality?: Locality) {
  const footer = page.locator("main .dashboard-footer");
  await expect(footer).toHaveCSS("text-align", "center");
  await expect(footer.locator(".footer-sources a")).toHaveText(["Open-Meteo", "Czujniki powietrza", "IMGW-PIB", "Punkt prognozy · PRNG"]);
  await expect(footer.getByRole("link", { name: "Punkt prognozy · PRNG" })).toHaveAttribute("href", locality?.position.sourceUrl
    ?? "https://www.geoportal.gov.pl/pl/dane/panstwowy-rejestr-nazw-geograficznych-prng/");
  await expect(footer.getByRole("link", { name: "Czujniki powietrza" })).toHaveAttribute("href", locality?.air.sourceUrls[0] ?? "https://panel.syngeos.pl/");
  await expect(footer.getByRole("link", { name: "Zobacz repozytorium" })).toHaveAttribute("href", "https://github.com/strzelcu/gmina-ozimek-dash");
  await expect(footer.getByRole("link", { name: "GitHub Issues" })).toHaveAttribute("href", "https://github.com/strzelcu/gmina-ozimek-dash/issues");
  await expect(footer.getByRole("link", { name: "mlody_analog3f@icloud.com" })).toHaveAttribute("href", "mailto:mlody_analog3f@icloud.com");
  await expect(footer.getByText("Dashboardy nie korzystają z narzędzi analitycznych, nie śledzą odwiedzin i nie zapisują historii Twojej aktywności na stronie.", { exact: true })).toBeVisible();
  await expect(footer.getByText("Strona została wygenerowana przez AI i może zawierać błędy.")).toBeVisible();
  const brand = footer.getByRole("link", { name: "PROGRAMISTA NA WSI", exact: true });
  await expect(brand).toHaveAttribute("href", "https://strzelcu.github.io/");
  await expect(brand).toHaveCSS("font-weight", "700");
  await expect(brand).toHaveCSS("text-decoration-line", "none");
  await expect(brand.locator("img")).toHaveAttribute("src", new URL(`${locality ? "../" : ""}programista-na-wsi.webp`, page.url()).pathname);
}

async function checkPszok(page: Page, locality: Locality) {
  const point = pszokPoints.get(locality.municipality);
  await expect(page.locator(".waste-pszok")).toHaveCount(point ? 1 : 0);
  if (!point) return;

  const card = page.locator("#waste-details").getByRole("article", { name: point.name, exact: true });
  await expect(card.getByRole("heading", { name: point.name, exact: true })).toBeVisible();
  await expect(card.getByText(point.address, { exact: true })).toBeVisible();
  if (point.entrance) await expect(card.getByText(point.entrance, { exact: true })).toBeVisible();
  await expect(card.getByRole("link", { name: point.phone })).toHaveAttribute("href", `tel:${point.phone.replaceAll(" ", "")}`);
  await expect(card.getByRole("link", { name: "Zasady i limity" })).toHaveAttribute("href", point.sourceUrl);
  await expect(card.locator(".waste-pszok-hours dt")).toHaveText(point.hours.map(({ days }) => days));
  await expect(card.locator(".waste-pszok-hours dd")).toHaveText(point.hours.map(({ opens, closes }) => `${opens}–${closes}`));
  if (point.closed) await expect(card.getByText(point.closed, { exact: true })).toBeVisible();
  await expect(card.getByText(point.requirements, { exact: true })).toBeVisible();
  await expect(card.getByText(`Można oddać m.in. ${point.accepted}.`, { exact: true })).toBeVisible();
}

test("katalog miejscowości przy każdej szerokości", async ({ page }) => {
  await page.goto("./");
  await expect(page.getByRole("heading", { level: 1, name: "Dashboardy miejscowości" })).toBeVisible();
  await expect(page.getByText("Wersja testowa", { exact: true })).toHaveCount(0);
  await expect(page.getByText(/PSZOK/)).toHaveCount(0);
  const navigation = page.getByRole("navigation", { name: "Miejscowości gminy Ozimek" });
  await expect(navigation.getByRole("link")).toHaveCount(localities.length);
  for (const locality of localities) {
    const link = navigation.getByRole("link", { name: directoryLinkName(locality), exact: true });
    await expect(link).toHaveAttribute("href", new URL(`${locality.slug}/`, page.url()).pathname);
    const icon = locality.kind === "city" ? "building-2" : "house";
    await expect(link.locator(`svg.lucide-${icon}`)).toHaveAttribute("aria-hidden", "true");
    if (locality.parts?.length) {
      const parts = link.locator("strong + .locality-parts");
      const names = locality.parts.join(", ");
      await expect(parts).toBeVisible();
      await expect(parts).toHaveText(names);
      await expect(link).toHaveAccessibleDescription(names);
    } else {
      await expect(link.locator(".locality-parts")).toHaveCount(0);
    }
  }
  await checkFooter(page);
  for (const width of widths) await test.step(`${width} px`, () => checkLayout(page, width));
});

for (const locality of localities) {
  test(`${locality.name}: wszystkie sekcje przy każdej szerokości`, async ({ page }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", error => pageErrors.push(error.message));
    const now = await mockSources(page, locality);
    await openDashboard(page, locality);
    await ready(page, locality);

    const summary = page.getByRole("region", { name: "Na dziś" });
    await expect(summary.getByRole("link")).toHaveCount(linkedSections.length);
    await expect(summary.getByText(/PSZOK/)).toHaveCount(0);
    for (const section of linkedSections) await expect(summary.locator(`a[href="#${section}"]`)).toBeVisible();
    await expect(summary.locator(".daily-summary-temperature strong")).toHaveText("0°C");
    await expect(page.locator(".big-temperature")).toHaveText("0°C");
    await expect(page.locator(".forecast-day")).toHaveCount(5);
    await expect(page.locator(".hourly-section th[scope=col]")).toHaveCount(25);
    await expect(page.locator(".weather-metrics > div")).toHaveCount(6);
    await expect(page.locator(".sun-times > div")).toHaveCount(2);
    await expect(page.locator('[aria-labelledby="sun-title"] .environment-metrics > div')).toHaveCount(3);
    await expect(page.locator('[aria-labelledby="pollen-title"] .environment-metrics > div')).toHaveCount(4);
    await expect(page.locator(".warning-entry")).toHaveCount(locality.warnings.catchments.length ? 2 : 1);
    await expect(page.locator(".pollutants > div")).toHaveCount(2 * locality.air.sensors.length);
    await expect(page.locator(".air-station .pill")).toHaveText(rankedSensors(locality).map(sensor => sensor.local ? "W miejscowości" : "Spoza miejscowości"));
    await expect(page.locator(".watercourse")).toHaveCount(locality.water.rivers.filter(river => river.gauges.length).length);
    await expect(page.locator(".water-station")).toHaveCount(locality.water.rivers.flatMap(river => river.gauges).length);
    await expect(page.getByText("Brak przypisanego wodowskazu IMGW.")).toHaveCount(0);

    const date = (offset: number) => new Date(now + offset * 86_400_000).toISOString().slice(0, 10);
    const today = date(0);
    const last = date(7);
    const byDate = (a: { date: string }, b: { date: string }) => a.date.localeCompare(b.date);
    const weeklyPickups = locality.waste.schedules.map(schedule => ({
      schedule, entries: schedule.collections.filter(entry => today <= entry.date && entry.date <= last),
    }));
    const pickups = weeklyPickups.flatMap(({ entries }) => entries
      .map(entry => ({ date: entry.date, fractions: entry.fractions.map(wasteFractionLabel) }))).sort(byDate);
    for (const selector of [".summary-waste > ul > li", ".waste-next"]) {
      const displayed = await page.locator(selector).evaluateAll(cards => cards.map(card => ({
        date: card.querySelector("time")?.dateTime ?? "",
        fractions: Array.from(card.querySelectorAll(".waste-pickup-fractions > li"), item => item.textContent),
      })));
      expect(displayed.sort(byDate)).toEqual(pickups);
    }
    await expect(page.getByRole("link", { name: "Wykaz gminy", exact: true })).toHaveAttribute("href", locality.waste.sourceUrl);
    const remainingIcons = weeklyPickups.filter(({ schedule }) => today >= schedule.validFrom && today <= schedule.validUntil)
      .flatMap(({ entries }) => {
        const scheduled = new Set(entries.flatMap(entry => entry.fractions));
        return (Object.keys(fractionEmoji) as Fraction[]).filter(fraction => !scheduled.has(fraction)).map(fraction => fractionEmoji[fraction]);
      });
    await expect(page.locator(".waste-fractions > li")).toHaveCount(remainingIcons.length);
    await expect(page.locator(".waste-fraction-icon")).toHaveText(remainingIcons);
    const downloads = locality.waste.schedules.filter(schedule => today <= schedule.validUntil);
    const calendar = page.locator(".waste-calendars");
    const calendarLabels = downloads.map(schedule => `Rejon ${schedule.region} · ${schedule.coverage}`);
    await expect(calendar.getByRole("link", { name: "Pobierz harmonogram (.ics)" })).toHaveCount(downloads.length);
    await expect(calendar.locator(".waste-download h3")).toHaveText(calendarLabels);
    const details = page.locator("#waste-details .waste-subsection");
    for (const label of calendarLabels) await expect(details.getByRole("heading", { name: label, exact: true })).toHaveCount(0);
    await expect(page.getByText("Jak zaimportować harmonogram?", { exact: true })).toHaveCount(0);
    const guides = locality.waste.sortingGuides ?? [];
    const sorting = page.getByRole("region", { name: "Jak segregować odpady", exact: true });
    await expect(sorting).toHaveCount(guides.length ? 1 : 0);
    if (guides.length) {
      await expect(sorting).toBeVisible();
      await expect(sorting.getByRole("link")).toHaveCount(guides.length);
      for (const { label, url } of guides) {
        await expect(sorting.getByRole("link", { name: label, exact: true })).toHaveAttribute("href", url);
      }
      if (locality.waste.schedules.length) {
        await expect(page.locator("#waste-details > .waste-subsection + .waste-sorting")).toHaveCount(1);
      }
      if (pszokPoints.has(locality.municipality)) {
        await expect(page.locator("#waste-details > .waste-sorting + .waste-pszok")).toHaveCount(1);
      }
    }
    await checkPszok(page, locality);
    if (!locality.waste.schedules.length) {
      await expect(summary.getByText("Brak aktualnego harmonogramu")).toBeVisible();
      await expect(page.getByText("Brak aktualnego harmonogramu w dashboardzie. Sprawdź wykaz gminy.")).toBeVisible();
    }
    await checkFooter(page, locality);

    for (const disclosure of await page.locator("#root main details > summary").all()) await disclosure.click();
    await expect(page.locator(".aq-legend-row")).toHaveCount(locality.air.sensors.length ? 7 : 0);
    await expect(page.locator(".air-forecast tbody tr")).toHaveCount(locality.air.sensors.length ? 25 : 0);
    await expect(page.locator('[aria-labelledby="sun-title"] tbody tr').first()).toBeVisible();
    for (const width of widths) await test.step(`${width} px`, () => checkLayout(page, width));
    expect(pageErrors).toEqual([]);
  });
}

for (const width of [320, 1440]) {
  test(`nawigacja, odświeżanie, wybór czujnika i tabele przy ${width} px`, async ({ page }) => {
    const locality = localities.find(entry => entry.air.sensors.length > 1) ?? localities[0];
    await page.setViewportSize({ width, height: 900 });
    await mockSources(page, locality);
    await page.goto("./");
    await page.getByRole("link", { name: directoryLinkName(locality), exact: true }).click();
    await ready(page, locality);

    for (const section of linkedSections) {
      await page.locator(`.daily-summary-item[href="#${section}"]`).click();
      await expect(page).toHaveURL(new RegExp(`#${section}$`));
      await expect(page.locator(`#${section}`)).toBeInViewport();
    }
    const back = page.getByRole("link", { name: "Na górę", exact: true });
    await expect(back).toBeInViewport();
    await back.click();
    await expect(page.locator(".topbar")).toBeInViewport();
    await expect(back).toHaveCount(0);
    const forecastRefresh = page.waitForRequest(request => new URL(request.url()).pathname === "/v1/forecast");
    const refresh = page.getByRole("button", { name: "Odśwież dane" });
    await refresh.click();
    await forecastRefresh;
    await expect(refresh).toBeEnabled();

    const sensors = rankedSensors(locality);
    const sensor = sensors.at(-1);
    if (sensor) {
      if (sensors.length > 1) await page.getByLabel("Czujnik dla historii pomiarów").selectOption(sensor.id);
      await expect(page.locator(".air-forecast").getByRole("link", { name: `Syngeos · ${sensor.locality}, ${sensor.address}` }))
        .toHaveAttribute("href", sensor.sourceUrl);
      const history = page.getByText("Wartości godzinowe", { exact: true });
      const historyTable = page.locator(".air-forecast table");
      await expect(historyTable).toBeHidden();
      await history.click();
      await expect(historyTable).toBeVisible();
      await expect(historyTable.locator("tbody tr")).toHaveCount(sensors.length > 1 ? 20 : 25);
      await checkLayout(page, width);
      await history.click();
      await expect(historyTable).toBeHidden();
    }

    const hourly = page.getByRole("region", { name: /Prognoza godzinowa — przewiń/ });
    const reachedEnd = await hourly.evaluate(scroll => {
      scroll.scrollLeft = scroll.scrollWidth;
      const first = scroll.querySelector("thead th:first-child")!.getBoundingClientRect();
      const last = scroll.querySelector("thead th:last-child")!.getBoundingClientRect();
      const left = scroll.getBoundingClientRect().left + scroll.clientLeft;
      return scroll.scrollLeft > 0 && Math.abs(first.left - left) <= 1 && last.right <= left + scroll.clientWidth + 1;
    });
    expect(reachedEnd, "Przewijanie do ostatniej godziny zachowuje nagłówek po lewej").toBe(true);
    const logo = page.locator("footer img");
    await logo.scrollIntoViewIfNeeded();
    await expect.poll(() => logo.evaluate(image => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    await page.getByRole("link", { name: "Gmina Ozimek · katalog dashboardów" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Dashboardy miejscowości" })).toBeVisible();
  });
}

test("minus ma odstęp od cyfr w kafelku aktualnych warunków", async ({ page }) => {
  const locality = localities[0];
  await mockSources(page, locality, { currentTemperature: -12.5 });
  await openDashboard(page, locality);
  await ready(page, locality);
  const temperature = page.locator(".big-temperature");
  await expect(temperature).toHaveText("-13°C");
  const minus = temperature.locator(".big-temperature-minus");
  for (const width of [320, 760, 761, 1440]) {
    await checkLayout(page, width);
    const gap = await minus.evaluate(sign => {
      const digits = document.createRange();
      digits.selectNodeContents(sign.nextSibling!);
      return digits.getBoundingClientRect().left - sign.getBoundingClientRect().right;
    });
    expect(gap, `Odstęp po minusie przy ${width} px`).toBeGreaterThanOrEqual(2);
  }
});

test("części wsi są pod tytułem także w widoku podstawowym", async ({ page }) => {
  const locality = localities.find(entry => entry.slug === "krasiejow")!;
  const names = locality.parts!.join(", ");
  const dashboardModule = /\/assets\/Dashboard-[\w-]+\.js$/;
  await mockSources(page, locality);
  await page.route(dashboardModule, route => route.abort("failed"));
  await page.goto(`${locality.slug}/`);
  const fallback = page.locator("#static-fallback");
  await expect(fallback).toBeVisible();
  const parts = fallback.locator("h1 + .static-locality-parts");
  await expect(parts).toBeVisible();
  await expect(parts).toHaveText(names);
  for (const width of [320, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await fallback.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
  }
  await page.unroute(dashboardModule);
  await fallback.getByRole("link", { name: "Spróbuj ponownie" }).click();
  await expect(page.locator(".locality-heading h1 + .locality-parts")).toHaveText(names);
  await expect(fallback).toBeHidden();
});

test("najbliższe odbiory w Szczedrzyku nie powtarzają się w kafelkach", async ({ page }) => {
  const locality = localities.find(entry => entry.slug === "szczedrzyk")!;
  await page.setViewportSize({ width: 390, height: 900 });
  await mockSources(page, locality, { offline: true });
  await page.clock.setFixedTime(new Date("2026-12-03T23:03:00Z"));
  await openDashboard(page, locality);

  const week = page.locator("#waste-details .waste-next");
  await expect(week.locator("time")).toHaveText(["piątek, 4 grudnia", "wtorek, 8 grudnia"]);
  await expect(week.locator(".waste-pickup-fractions > li")).toHaveText(["🟤 Bioodpady", "⚫ Zmieszane"]);
  const cards = page.locator("#waste-details .waste-fractions > li");
  await expect(cards.locator("strong")).toHaveText(["Metale i tworzywa sztuczne", "Papier", "Szkło", "Wielkogabarytowe"]);
  await expect(cards.filter({ hasText: "Szkło" }).locator("time")).toHaveAttribute("datetime", "2026-12-17");
});

test("odbiór w jednym rejonie Nowej Schodni pozostawia późniejszy termin w drugim", async ({ page }) => {
  const locality = localities.find(entry => entry.slug === "nowa-schodnia")!;
  await mockSources(page, locality, { offline: true });
  await page.clock.setFixedTime(new Date("2026-12-02T08:00:00Z"));
  await openDashboard(page, locality);

  const areas = page.locator("#waste-details .waste-subsection");
  const skrajna = areas.filter({ has: page.getByRole("heading", { name: "Tylko ul. Skrajna", exact: true }) });
  const otherStreets = areas.filter({ has: page.getByRole("heading", { name: "Wszystkie ulice poza ul. Skrajną", exact: true }) });
  await expect(skrajna.locator(".waste-next .waste-pickup-fractions > li")).toHaveText([
    "🟡 Metale i tworzywa sztuczne", "🔵 Papier", "⚫ Zmieszane",
  ]);
  await expect(skrajna.locator(".waste-fractions strong")).toHaveText(["Szkło", "Bioodpady", "Wielkogabarytowe"]);
  await expect(otherStreets.locator(".waste-next .waste-pickup-fractions > li")).toHaveText(["🟤 Bioodpady", "⚫ Zmieszane"]);
  const cards = otherStreets.locator(".waste-fractions > li");
  await expect(cards.locator("strong")).toHaveText(["Metale i tworzywa sztuczne", "Papier", "Szkło", "Wielkogabarytowe"]);
  await expect(cards.filter({ hasText: "Papier" }).locator("time")).toHaveAttribute("datetime", "2026-12-21");
});

test("grudniowe kafelki Szczedrzyka pokazują terminy z nowego harmonogramu", async ({ page }) => {
  const locality = localities.find(entry => entry.slug === "szczedrzyk")!;
  const nextSchedule = locality.waste.schedules.find(schedule => schedule.validFrom === "2027-01-01")!;
  await mockSources(page, locality, { offline: true });
  await page.setViewportSize({ width: 320, height: 900 });
  await page.clock.setFixedTime(new Date("2026-12-24T08:00:00Z"));
  await openDashboard(page, locality);

  const cards = page.locator("#waste-details .waste-fractions > li");
  await expect(cards.locator("strong")).toHaveText(["Zmieszane", "Szkło", "Bioodpady", "Wielkogabarytowe"]);
  for (const [label, date] of [["Zmieszane", "2027-01-05"], ["Szkło", "2027-02-11"], ["Bioodpady", "2027-01-04"]]) {
    const card = cards.filter({ has: page.getByText(label, { exact: true }) });
    await expect(card.locator("time")).toHaveAttribute("datetime", date);
    await expect(card.locator("time")).toHaveText(/2027/);
    await expect(card.getByRole("link")).toHaveAttribute("href", nextSchedule.sourceUrl);
  }
  await expect(cards.filter({ hasText: "Wielkogabarytowe" })).toContainText("Brak potwierdzonego terminu");
  await expect(page.locator("#waste-details .waste-next time")).toHaveAttribute("datetime", "2026-12-31");
  await checkLayout(page, 320);
});

test("nowy rejon Nowej Schodni dostarcza datę dla właściwych ulic przed styczniem", async ({ page }) => {
  const locality = localities.find(entry => entry.slug === "nowa-schodnia")!;
  await mockSources(page, locality, { offline: true });
  await page.clock.setFixedTime(new Date("2026-12-24T08:00:00Z"));
  await openDashboard(page, locality);

  const areas = page.locator("#waste-details .waste-subsection");
  const bio = (coverage: string) => areas.filter({ has: page.getByRole("heading", { name: coverage, exact: true }) })
    .locator(".waste-fractions > li").filter({ hasText: "Bioodpady" });
  await expect(bio("Tylko ul. Skrajna").locator("time")).toHaveAttribute("datetime", "2027-01-11");
  const otherStreets = bio("Wszystkie ulice poza ul. Skrajną");
  await expect(otherStreets.locator("time")).toHaveAttribute("datetime", "2027-01-05");
  await expect(otherStreets.getByRole("link")).toHaveAttribute("href",
    locality.waste.schedules.find(schedule => schedule.region === "11")!.sourceUrl);
});

test("na przełomie roku w Szczedrzyku widać odbiory z obu harmonogramów", async ({ page }) => {
  const locality = localities.find(entry => entry.slug === "szczedrzyk")!;
  await mockSources(page, locality, { offline: true });
  await page.clock.setFixedTime(new Date("2026-12-29T08:00:00Z"));
  await openDashboard(page, locality);

  const dates = ["czwartek, 31 grudnia", "poniedziałek, 4 stycznia", "wtorek, 5 stycznia"];
  await expect(page.locator(".summary-waste > ul > li time")).toHaveText(dates);
  const week = page.locator("#waste-details .waste-next");
  await expect(week.locator("time")).toHaveText(dates);
  await expect(week.locator(".waste-pickup-fractions > li")).toHaveText([
    "🟡 Metale i tworzywa sztuczne", "🔵 Papier", "🟤 Bioodpady", "⚫ Zmieszane",
  ]);
  await expect(page.locator(".waste-calendars a[download]")).toHaveCount(2);
  await expect(page.locator("#waste-details .waste-fractions strong")).toHaveText(["Szkło", "Wielkogabarytowe"]);
  await expect(page.locator("#waste-details .waste-subsection h3")).toHaveCount(0);
});

test("pobieranie kalendarzy obu rejonów Nowej Schodni w 2027 r. i wygasanie harmonogramów", async ({ page }) => {
  const locality = localities.find(entry => entry.slug === "nowa-schodnia")!;
  await mockSources(page, locality);
  await page.clock.setFixedTime(new Date("2027-01-05T08:00:00Z"));
  const schedules = locality.waste.schedules.filter(schedule => schedule.validFrom === "2027-01-01");
  expect(schedules.map(schedule => schedule.region)).toEqual(["1", "11"]);
  await page.setViewportSize({ width: 320, height: 900 });
  await openDashboard(page, locality);
  const calendar = page.locator(".waste-calendars");
  await expect(calendar.getByRole("link", { name: "Pobierz harmonogram (.ics)" })).toHaveCount(schedules.length);
  for (const [index, schedule] of schedules.entries()) {
    const link = calendar.getByRole("link", { name: "Pobierz harmonogram (.ics)" }).nth(index);
    await expect(link).toHaveAccessibleDescription(new RegExp(`^Rejon ${schedule.region} · `));
    const downloaded = page.waitForEvent("download");
    await link.click();
    const file = await downloaded;
    const expected = wasteCalendar(locality, schedule, pszokPoints.get(locality.municipality));
    expect(file.suggestedFilename()).toBe(expected.fileName.split("/").at(-1));
    expect(await readFile(await file.path(), "utf8")).toBe(expected.source);
  }
  const lastDay = locality.waste.schedules.map(schedule => schedule.validUntil).sort().at(-1)!;
  await page.clock.setFixedTime(Date.parse(`${lastDay}T23:59:59Z`));
  await page.reload();
  await expect(page.getByText("Brak aktualnego harmonogramu w dashboardzie. Sprawdź wykaz gminy.")).toBeVisible();
  await expect(calendar).toHaveCount(0);
  await expect(page.locator("#waste-details .waste-area h3")).toHaveText(
    locality.waste.schedules.map(schedule => `Rejon ${schedule.region} · ${schedule.coverage}`),
  );
  await expect(page.locator("#waste-details .waste-pszok")).toBeVisible();
});

test("ładowanie i niedostępne dane nie rozbijają układu", async ({ page }) => {
  const locality = localities.find(entry => entry.waste.schedules.length > 1) ?? localities[0];
  const gate = Promise.withResolvers<void>();
  await mockSources(page, locality, { gate: gate.promise, offline: true });
  try {
    await openDashboard(page, locality);
    await expect(page.getByRole("button", { name: "Pobieranie…" })).toBeDisabled();
    for (const width of [320, 760, 1001, 1440]) await test.step(`Ładowanie przy ${width} px`, () => checkLayout(page, width));
  } finally {
    gate.resolve();
  }
  await expect(page.getByRole("button", { name: "Odśwież dane" })).toBeEnabled();
  await expect(page.getByText("Pogoda chwilowo niedostępna.", { exact: false })).toBeVisible();
  if (locality.air.sensors.length) await expect(page.getByText("Historia pomiarów chwilowo niedostępna.")).toBeVisible();
  await expect(page.getByText(/Nie udało się odświeżyć prognozy pylenia/)).toBeVisible();
  await expect(page.getByRole("region", { name: "Wody w okolicy" })).toHaveCount(0);
  for (const width of widths) await test.step(`Brak danych przy ${width} px`, () => checkLayout(page, width));
});
