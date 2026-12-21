import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import { readLocalitiesWithSortingGuides, readPszok } from "./localities.mjs";
import { escapeHtml, staticCatalogue, staticLocality } from "./static-fallback.mjs";

const configFile = fileURLToPath(new URL("../vite.config.ts", import.meta.url));
const output = new URL("../dist/", import.meta.url);
const localities = readLocalitiesWithSortingGuides();
const points = readPszok();
await build({ configFile });

const template = await readFile(new URL("index.html", output), "utf8");
const fallback = /<!-- dashboard-fallback:start -->[\s\S]*?<!-- dashboard-fallback:end -->/;
if (!fallback.test(template)) throw Error("Brak miejsca na widok podstawowy w szablonie.");
const withFallback = content => template.replace(fallback, () => content);

await writeFile(new URL("index.html", output), withFallback(staticCatalogue(localities)));
await Promise.all(localities.map(async locality => {
  const { name, slug, municipality } = locality;
  const directory = new URL(`${slug}/`, output);
  const title = escapeHtml(`${name} · Dashboard miejscowości`);
  const description = escapeHtml(`Pogoda, powietrze, stany wód i terminy odbioru odpadów. ${name}, ${municipality}.`);
  const html = withFallback(staticLocality(locality, points.get(municipality))).replace(/<title>.*?<\/title>/, () => `<title>${title}</title>`)
    .replace(/(<meta name="description" content=")[^"]*/, (_, start) => start + description);
  await mkdir(directory, { recursive: true });
  await writeFile(new URL("index.html", directory), html);
}));
console.log(`Zbudowano katalog i ${localities.length} stron miejscowości.`);
