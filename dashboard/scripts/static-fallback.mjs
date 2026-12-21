import { dashboardBasePath as base } from "./dashboard-path.mjs";
import { wasteCalendar } from "./waste-calendar.mjs";
import { wasteFractionLabel, wasteSortingTitle } from "../src/lib/waste.ts";

export const escapeHtml = value => String(value).replace(/[&<>"']/g, char => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[char]);

const link = (url, label) => `<a href="${escapeHtml(url)}">${escapeHtml(label)}</a>`;
const date = iso => `<time datetime="${escapeHtml(iso)}">${escapeHtml(iso.split("-").reverse().join("."))}</time>`;

function status(path) {
  return `<p id="dashboard-status" role="status">Widok podstawowy. Dostępne są harmonogramy i odnośniki do źródeł.</p>
  <p><a id="dashboard-retry" href="${escapeHtml(path)}?retry=1">Spróbuj ponownie</a></p>`;
}

const footer = `<footer>
  <p>Propozycje zmian i błędy można zgłaszać przez
    <a href="https://github.com/strzelcu/gmina-ozimek-dash/issues">GitHub Issues</a>
    albo na adres <a href="mailto:mlody_analog3f@icloud.com">mlody_analog3f@icloud.com</a>.</p>
  <p>Dashboardy nie korzystają z narzędzi analitycznych, nie śledzą odwiedzin i nie zapisują historii Twojej aktywności na stronie.</p>
  <p>Strona została wygenerowana przez AI i może zawierać błędy.</p>
</footer>`;

export function staticCatalogue(localities) {
  const sorted = localities.toSorted((a, b) => Number(b.kind === "city") - Number(a.kind === "city") || a.name.localeCompare(b.name, "pl"));
  return `<h1>Dashboardy miejscowości</h1>
  ${status(base)}
  <nav aria-label="Miejscowości gminy Ozimek"><ul>${sorted.map(locality =>
    `<li>${link(base + locality.slug + "/", locality.name)}${locality.parts?.length ? `<br><small>${escapeHtml(locality.parts.join(", "))}</small>` : ""}</li>`
  ).join("")}</ul></nav>${footer}`;
}

function scheduleDetails(locality, schedule, point) {
  const { fileName } = wasteCalendar(locality, schedule, point);
  return `<h3>Rejon ${escapeHtml(schedule.region)} · ${escapeHtml(schedule.coverage)}</h3>
  <p>Obowiązuje od ${date(schedule.validFrom)} do ${date(schedule.validUntil)}.</p>
  <div class="static-fallback-actions">
    ${link(schedule.sourceUrl, "Harmonogram gminy (PDF)")}
    <a href="${escapeHtml(base + fileName)}" download>Pobierz harmonogram (.ics)</a>
  </div>
  <details><summary>Terminy odbioru</summary><ul>${schedule.collections.toSorted((a, b) => a.date.localeCompare(b.date)).map(entry =>
    `<li>${date(entry.date)} · ${escapeHtml(entry.fractions.map(wasteFractionLabel).join(", "))}</li>`
  ).join("")}</ul></details>`;
}

function dropOff(point) {
  return `<h3>${escapeHtml(point.name)}</h3>
  <p>${escapeHtml(point.address)}${point.entrance ? ` · ${escapeHtml(point.entrance)}` : ""}<br>
  ${link(`tel:${point.phone.replaceAll(" ", "")}`, point.phone)}</p>
  <ul>${point.hours.map(({ days, opens, closes }) =>
    `<li>${escapeHtml(days)} · ${escapeHtml(opens)}–${escapeHtml(closes)}</li>`
  ).join("")}</ul>
  ${point.closed ? `<p>${escapeHtml(point.closed)}</p>` : ""}
  <p>${escapeHtml(point.requirements)} ${link(point.sourceUrl, "Zasady i limity")}</p>`;
}

export function staticLocality(locality, point) {
  const air = locality.air.sourceUrls[0];
  const guides = locality.waste.sortingGuides;
  return `<nav aria-label="Nawigacja podstawowa">${link(base, "Wszystkie miejscowości")}</nav>
  <h1>${escapeHtml(locality.name)}</h1>
  ${locality.parts?.length ? `<p class="static-locality-parts"><small>${escapeHtml(locality.parts.join(", "))}</small></p>` : ""}
  ${status(base + locality.slug + "/")}
  <section aria-labelledby="static-waste-title">
    <h2 id="static-waste-title">Wywóz odpadów</h2>
    <p>${link(locality.waste.sourceUrl, "Wykaz gminy")}</p>
    ${locality.waste.schedules.map(schedule => scheduleDetails(locality, schedule, point)).join("")}
    ${guides?.length ? `<section aria-labelledby="static-waste-sorting-title">
      <h3 id="static-waste-sorting-title">${escapeHtml(wasteSortingTitle)}</h3>
      <ul>${guides.map(({ label, url }) => `<li>${link(url, label)}</li>`).join("")}</ul>
    </section>` : ""}
    ${point ? dropOff(point) : ""}
  </section>
  <section aria-labelledby="static-sources-title">
    <h2 id="static-sources-title">Źródła danych</h2>
    <ul><li>${link("https://open-meteo.com/", "Pogoda · Open-Meteo")}</li>
    ${air ? `<li>${link(air, "Czujniki powietrza")}</li>` : ""}
    <li>${link("https://hydro.imgw.pl/", "Stany wód · IMGW")}</li></ul>
  </section>${footer}`;
}
