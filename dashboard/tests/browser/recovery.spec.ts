import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { readLocalitiesWithSortingGuides, readPszok } from "../../scripts/localities.mjs";
import { wasteCalendar } from "../../scripts/waste-calendar.mjs";
import { normalizeWeather } from "../../scripts/lib/weather-data.ts";
import { forecast, layoutTime, mockSources } from "./sources.ts";

const localities = readLocalitiesWithSortingGuides();
const locality = localities.find(entry => entry.slug === "szczedrzyk")!;
const path = `${locality.slug}/`;
const weatherKey = `ozimek-test-v1:${locality.slug}:weather`;
const now = layoutTime(locality);
const observedAt = now - 20 * 60_000;
const weatherPayload = forecast(now);
weatherPayload.current.time = observedAt / 1000;
const weather = { ...normalizeWeather(weatherPayload), sourceFetchedAt: new Date(now).toISOString() };
const entryScript = /\/assets\/index-[\w-]+\.js$/;
const dashboardModule = /\/assets\/Dashboard-[\w-]+\.js$/;
const styles = /\/assets\/[^/]+\.css$/;

async function expectLoading(page: Page) {
  const loading = page.locator("#dashboard-loading");
  await expect(loading).toBeVisible();
  await expect(loading).toHaveText("Wczytywanie strony…");
  await expect(page.locator("#static-fallback")).toBeHidden();
  await expect(page.locator("#root")).toBeEmpty();
  return loading;
}

async function expectBasicLocality(page: Page) {
  const fallback = page.locator("#static-fallback");
  await expect(fallback).toBeVisible();
  await expect(page.locator("#dashboard-loading")).toBeHidden();
  await expect(fallback.getByRole("heading", { level: 1, name: locality.name })).toBeVisible();
  await expect(fallback.getByRole("link", { name: "Wszystkie miejscowości" })).toBeVisible();
  await expect(fallback.getByRole("link", { name: "Wykaz gminy" })).toHaveAttribute("href", locality.waste.sourceUrl);
  await expect(fallback.getByRole("heading", { name: "PSZOK w Antoniowie" })).toBeVisible();
  await expect(fallback.getByRole("link", { name: "Spróbuj ponownie" })).toBeVisible();
  return fallback;
}

async function expectInteractive(page: Page) {
  await expect(page.locator("#root .daily-summary")).toBeVisible();
  await expect(page.locator("#static-fallback")).toBeHidden();
  await expect(page.locator("#dashboard-loading")).toBeHidden();
  await expect(page.locator("#waste-details").getByRole("link", { name: "Wykaz gminy" })).toBeVisible();
}

test.describe("bez JavaScriptu", () => {
  test.use({ javaScriptEnabled: false, viewport: { width: 320, height: 900 } });

  test("katalog prowadzi do podstawowego dashboardu z terminami i działającym pobieraniem", async ({ page }) => {
    await page.goto("./");
    await expect(page.locator("#dashboard-loading")).toBeHidden();
    const navigation = page.getByRole("navigation", { name: "Miejscowości gminy Ozimek" });
    await expect(navigation.getByRole("link")).toHaveCount(localities.length);
    await navigation.getByRole("link", { name: locality.name, exact: true }).click();
    const fallback = await expectBasicLocality(page);
    const guides = locality.waste.sortingGuides ?? [];
    expect(guides.length).toBeGreaterThan(0);
    const sorting = fallback.getByRole("region", { name: "Jak segregować odpady", exact: true });
    await expect(sorting).toBeVisible();
    await expect(sorting.getByRole("link")).toHaveCount(guides.length);
    for (const { label, url } of guides) {
      await expect(sorting.getByRole("link", { name: label, exact: true })).toHaveAttribute("href", url);
    }
    const point = readPszok().get(locality.municipality);
    const downloads = fallback.getByRole("link", { name: "Pobierz harmonogram (.ics)" });
    await expect(downloads).toHaveCount(locality.waste.schedules.length);
    for (const [index, schedule] of locality.waste.schedules.entries()) {
      const dates = fallback.locator("details").nth(index);
      await dates.getByText("Terminy odbioru", { exact: true }).click();
      const times = dates.locator("li time");
      await expect(times).toHaveCount(schedule.collections.length);
      await expect(times.first()).toBeVisible();
      const [download] = await Promise.all([page.waitForEvent("download"), downloads.nth(index).click()]);
      expect(await readFile(await download.path(), "utf8")).toBe(wasteCalendar(locality, schedule, point).source);
    }
    await fallback.getByRole("link", { name: "Wszystkie miejscowości" }).click();
    await expect(navigation.getByRole("link")).toHaveCount(localities.length);
  });
});

test("ładowanie skryptu katalogu pokazuje animację do pierwszego renderu", async ({ page }) => {
  const script = Promise.withResolvers<void>();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.route(entryScript, async route => {
    await script.promise;
    await route.continue();
  });
  try {
    await page.goto("./", { waitUntil: "commit" });
    const loading = await expectLoading(page);
    expect(await loading.evaluate(node => getComputedStyle(node, "::before").animationName)).toBe("dashboard-spin");
  } finally {
    script.resolve();
  }
  await expect(page.locator("#root .directory-grid a")).toHaveCount(localities.length);
  await expect(page.locator("#dashboard-loading")).toBeHidden();
  await expect(page.locator("#static-fallback")).toBeHidden();
});

for (const [label, resource] of [["modułu", dashboardModule], ["arkusza stylów", styles]] as const) {
  test(`w trakcie ładowania ${label} dashboardu widać tylko wskaźnik`, async ({ page }) => {
    const download = Promise.withResolvers<void>();
    await mockSources(page, locality);
    await page.route(resource, async route => {
      await download.promise;
      await route.continue();
    });
    try {
      await page.goto(path, { waitUntil: "commit" });
      const loading = await expectLoading(page);
      expect(await loading.evaluate(node => getComputedStyle(node, "::before").animationName)).toBe("none");
      const screenshot = await loading.screenshot();
      const background = await loading.evaluate(async (node, encoded) => {
        const image = new Image();
        image.src = `data:image/png;base64,${encoded}`;
        await image.decode();
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 1;
        const context = canvas.getContext("2d")!;
        context.drawImage(image, 0, 0);
        const [red, green, blue] = context.getImageData(0, 0, 1, 1).data;
        return { painted: `rgb(${red}, ${green}, ${blue})`, expected: getComputedStyle(node).backgroundColor };
      }, screenshot.toString("base64"));
      expect(background.painted).toBe(background.expected);
    } finally {
      download.resolve();
    }
    await expectInteractive(page);
  });
}

test("zawieszony skrypt startowy po ośmiu sekundach odsłania działający widok podstawowy", async ({ page }) => {
  const script = Promise.withResolvers<void>();
  await mockSources(page, locality);
  await page.clock.install({ time: now });
  await page.route(entryScript, async route => {
    await script.promise;
    await route.continue();
  });
  try {
    await page.goto(path, { waitUntil: "commit" });
    await expectLoading(page);
    await page.clock.fastForward(8_000);
    const fallback = await expectBasicLocality(page);
    const dates = fallback.locator("details").last();
    await dates.getByText("Terminy odbioru", { exact: true }).click();
    await expect(dates.locator("li time").first()).toBeVisible();
  } finally {
    script.resolve();
  }
  await expectInteractive(page);
});

test("niedostępny skrypt startowy zostawia treść i pozwala ponowić wczytanie", async ({ page }) => {
  await mockSources(page, locality);
  await page.route(entryScript, route => route.abort("failed"), { times: 1 });
  await page.goto(path);
  const fallback = await expectBasicLocality(page);
  await expect(page.locator("#root")).toBeEmpty();
  await fallback.getByRole("link", { name: "Spróbuj ponownie" }).click();
  await expectInteractive(page);
});

test("wyjątek skryptu startowego od razu odsłania widok podstawowy", async ({ page }) => {
  await page.route(entryScript, route => route.fulfill({
    contentType: "text/javascript",
    body: 'throw new Error("Symulowany wyjątek skryptu startowego");',
  }));
  await page.goto(path);
  await expectBasicLocality(page);
  await expect(page.locator("#root")).toBeEmpty();
});

test("błąd pobrania arkusza stylów odsłania widok podstawowy", async ({ page }) => {
  await page.route(styles, route => route.abort("failed"));
  await page.goto(path);
  const fallback = await expectBasicLocality(page);
  await expect(fallback.getByRole("status")).toHaveText(/Nie udało się wczytać dashboardu/);
});

test("błąd modułu pozwala wyczyścić dane tej miejscowości i ponowić wczytanie", async ({ page }) => {
  await mockSources(page, locality, { offline: true });
  await page.addInitScript(({ key }) => {
    if (sessionStorage.getItem("recovery-test-seeded")) return;
    localStorage.setItem(key, "dane do usunięcia");
    localStorage.setItem("ozimek-test-v1:ozimek:weather", "dane innej miejscowości");
    localStorage.setItem("inną-funkcja", "inna strona");
    sessionStorage.setItem("recovery-test-seeded", "1");
  }, { key: weatherKey });
  await page.route(dashboardModule, route => route.fulfill({ status: 404 }));
  await page.goto(path);
  const fallback = await expectBasicLocality(page);
  await expect(fallback.getByRole("status")).toHaveText(/Nie udało się wczytać dashboardu/);
  expect(await page.evaluate(key => localStorage.getItem(key), weatherKey)).toBe("dane do usunięcia");
  await page.unroute(dashboardModule);
  await page.getByRole("button", { name: "Wyczyść dane tej miejscowości i spróbuj ponownie" }).click();
  await expectInteractive(page);
  expect(await page.evaluate(key => ({
    requested: localStorage.getItem(key),
    otherLocality: localStorage.getItem("ozimek-test-v1:ozimek:weather"),
    otherSiteData: localStorage.getItem("inną-funkcja"),
  }), weatherKey)).toEqual({ requested: null, otherLocality: "dane innej miejscowości", otherSiteData: "inna strona" });
});

test("wyjątek po starcie przywraca widok podstawowy", async ({ page }) => {
  await mockSources(page, locality);
  await page.addInitScript(() => {
    const original = Object.getOwnPropertyDescriptor(Intl.DateTimeFormat.prototype, "format")!;
    Object.defineProperty(Intl.DateTimeFormat.prototype, "format", {
      ...original,
      get() {
        const format = original.get!.call(this);
        const { weekday, year } = this.resolvedOptions();
        if (weekday !== "long" || year !== "numeric") return format;
        return (value: Date | number) => {
          if (sessionStorage.getItem("recovery-test-root-render")) throw Error("Symulowany błąd całego dashboardu");
          return format(value);
        };
      },
    });
  });
  await page.goto(path);
  await expectInteractive(page);
  await page.evaluate(() => sessionStorage.setItem("recovery-test-root-render", "1"));
  await page.getByRole("button", { name: "Odśwież dane" }).click();
  const fallback = await expectBasicLocality(page);
  await expect(fallback.getByRole("status")).toHaveText(/Nie udało się wczytać dashboardu/);
  await page.evaluate(() => sessionStorage.removeItem("recovery-test-root-render"));
  await fallback.getByRole("link", { name: "Spróbuj ponownie" }).click();
  await expectInteractive(page);
});

test("wadliwe kopie pogody i IMGW pozostawiają nawigację oraz odpady", async ({ page }) => {
  const brokenWeather = { ...weather, current: { ...weather.current, time: "błędna data" } };
  await mockSources(page, locality, { offline: true });
  await page.addInitScript(({ key, data }) => localStorage.setItem(key, JSON.stringify(data)), { key: weatherKey, data: brokenWeather });
  await page.route(`**/data/${locality.slug}/weather.json`, route => route.fulfill({ json: brokenWeather }));
  await page.route(`**/data/${locality.slug}/water.json`, route => route.fulfill({ json: {
    sourceFetchedAt: weather.sourceFetchedAt,
    stations: [{
      id: "150180050", name: "Ozimek", river: "Mała Panew", level: 110, flow: 9.4, warning: null, alarm: null,
      time: new Date(observedAt).toISOString(), flowTime: "błędna data",
    }],
  } }));
  await page.goto(path);
  await expectInteractive(page);
  await expect(page.getByText(/Pogoda chwilowo niedostępna/)).toBeVisible();
  await expect(page.getByRole("region", { name: "Wody w okolicy" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Odśwież dane" })).toBeEnabled();
  expect(await page.evaluate(key => localStorage.getItem(key), weatherKey)).toBeNull();
});

test("wyjątek w renderowaniu pogody pozostaje w tej sekcji i pozwala ponowić", async ({ page }) => {
  await mockSources(page, locality, { offline: true });
  await page.route(`**/data/${locality.slug}/weather.json`, route => route.fulfill({ json: weather }));
  await page.addInitScript(at => {
    const original = Object.getOwnPropertyDescriptor(Intl.DateTimeFormat.prototype, "format")!;
    sessionStorage.setItem("recovery-test-weather-render", "1");
    Object.defineProperty(Intl.DateTimeFormat.prototype, "format", {
      ...original,
      get() {
        const format = original.get!.call(this);
        const { day, hour } = this.resolvedOptions();
        return (value: Date | number) => {
          if (day && hour && Number(value) === at && sessionStorage.getItem("recovery-test-weather-render")) {
            throw Error("Symulowany błąd renderowania pogody");
          }
          return format(value);
        };
      },
    });
  }, observedAt);
  await page.goto(path);
  const recovery = page.locator("#weather-details.section-recovery");
  await expect(recovery.getByRole("status")).toHaveText("Wystąpił błąd tej sekcji.");
  await expectInteractive(page);
  await expect(page.getByRole("heading", { name: "Ostrzeżenia IMGW" })).toBeVisible();
  await page.evaluate(() => sessionStorage.removeItem("recovery-test-weather-render"));
  await recovery.getByRole("button", { name: "Spróbuj ponownie" }).click();
  await expect(page.locator("#weather-details .big-temperature")).toHaveText("0°C");
  await expect(recovery).toHaveCount(0);
});

test("dashboard działa przy braku IntersectionObserver i odpowiedzi API", async ({ page }) => {
  await mockSources(page, locality, { offline: true });
  await page.addInitScript(() => { Reflect.deleteProperty(window, "IntersectionObserver"); });
  await page.goto(path);
  await expectInteractive(page);
  await expect(page.getByRole("button", { name: "Odśwież dane" })).toBeEnabled();
  await page.getByRole("link", { name: "Gmina Ozimek · katalog dashboardów" }).click();
  await expect(page.getByRole("navigation", { name: "Miejscowości gminy Ozimek" }).getByRole("link")).toHaveCount(localities.length);
});

test("starszy dokument HTML uruchamia się z zachowanych plików", async ({ page, baseURL }) => {
  const previousDocument = process.env.DASHBOARD_PREVIOUS_HTML;
  test.skip(!previousDocument, "Wymaga dokumentu z wdrożonej wersji i zapakowanych zasobów.");
  const html = await readFile(previousDocument!, "utf8");
  await mockSources(page, locality);
  await page.route(new URL(path, baseURL).href, route => route.fulfill({ contentType: "text/html; charset=utf-8", body: html }));
  await page.goto(path);
  await expectInteractive(page);
});
