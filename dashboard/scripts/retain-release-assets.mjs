import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

const manifestName = "asset-releases.json";
const retentionMs = 60 * 60 * 1000;
const releasePath = /^(?:assets\/[\w.-]+-[\w-]{8}\.(?:js|css)|calendars\/odpady-[\w-]+\.ics)$/;
const checksum = contents => createHash("sha256").update(contents).digest("hex");

function validEntry(entry) {
  return typeof entry?.file === "string" && releasePath.test(entry.file)
    && typeof entry.sha256 === "string" && /^[a-f0-9]{64}$/.test(entry.sha256);
}

async function inventory(directory) {
  const folders = await Promise.all(["assets", "calendars"].map(async folder => {
    const names = await readdir(join(directory, folder)).catch(error => {
      if (error.code === "ENOENT") return [];
      throw error;
    });
    return names.map(name => `${folder}/${name}`).filter(file => releasePath.test(file));
  }));
  return Promise.all(folders.flat().sort().map(async file => ({
    file, sha256: checksum(await readFile(join(directory, file))),
  })));
}

async function bootstrap(base, get, getAsset) {
  const response = await get("");
  if (response.status === 404) return [];
  if (!response.ok) throw Error(`Poprzednia strona zwróciła HTTP ${response.status}.`);
  const html = await response.text();
  const queue = new Set();
  for (const match of html.matchAll(/\b(?:src|href)="([^"]+)"/g)) {
    const url = new URL(match[1], base);
    if (url.origin === base.origin && url.pathname.startsWith(base.pathname)) {
      const file = url.pathname.slice(base.pathname.length);
      if (releasePath.test(file)) queue.add(file);
    }
  }
  if (!queue.size) throw Error("Brak zasobów poprzedniego dashboardu w opublikowanym HTML.");

  // Before the first manifest, discover the dependencies in the published Vite entry.
  const entries = [];
  for (const file of queue) {
    const bytes = await getAsset(file);
    entries.push({ file, sha256: checksum(bytes) });
    if (!file.endsWith(".js")) continue;
    for (const match of bytes.toString("utf8").matchAll(/["'`]((?:\.\/|assets\/)?[\w.-]+-[\w-]{8}\.(?:js|css)|calendars\/odpady-[\w-]+\.ics)["'`]/g)) {
      const reference = match[1].replace(/^\.\//, "");
      const dependency = reference.includes("/") ? reference : `assets/${reference}`;
      if (releasePath.test(dependency)) queue.add(dependency);
    }
  }
  return entries;
}

export async function retainReleaseAssets(directory, publicUrl, { now = Date.now(), request = fetch } = {}) {
  const base = new URL(publicUrl);
  if (!base.pathname.endsWith("/")) throw Error("Publiczna ścieżka dashboardu musi kończyć się ukośnikiem.");
  const current = await inventory(directory);
  if (!current.some(({ file }) => file.startsWith("assets/") && file.endsWith(".js"))) {
    throw Error("Brak skryptów aktualnej kompilacji dashboardu.");
  }
  const currentHashes = new Map(current.map(({ file, sha256 }) => [file, sha256]));
  const downloaded = new Map();
  const get = (path, fresh = false) => {
    const url = new URL(path, base);
    if (fresh) url.searchParams.set("release-check", now);
    return request(url, { signal: AbortSignal.timeout(15000), redirect: "error" });
  };
  async function getAsset(file) {
    if (!downloaded.has(file)) {
      const response = await get(file);
      if (!response.ok) throw Error(`Poprzedni zasób ${file} zwrócił HTTP ${response.status}.`);
      downloaded.set(file, Buffer.from(await response.arrayBuffer()));
    }
    return downloaded.get(file);
  }

  const response = await get(manifestName, true);
  let previous;
  if (response.status === 404) {
    previous = { current: await bootstrap(base, path => get(path, true), getAsset), retained: [] };
  } else {
    if (!response.ok) throw Error(`Manifest poprzedniego wydania zwrócił HTTP ${response.status}.`);
    previous = await response.json();
    if (previous?.version !== 1 || !Array.isArray(previous.current) || !previous.current.length || !previous.current.every(validEntry)
      || !Array.isArray(previous.retained)
      || !previous.retained.every(entry => validEntry(entry) && Number.isFinite(entry.expiresAt))) {
      throw Error("Nieprawidłowy manifest zasobów poprzedniego wydania.");
    }
  }

  const retainedByFile = new Map(previous.retained.filter(entry => entry.expiresAt > now).map(entry => [entry.file, entry]));
  for (const entry of previous.current) retainedByFile.set(entry.file, { ...entry, expiresAt: now + retentionMs });
  const retained = [...retainedByFile.values()].filter(({ file, sha256 }) => {
    if (!currentHashes.has(file)) return true;
    if (currentHashes.get(file) !== sha256) throw Error(`Różne zawartości zasobu o tej samej nazwie: ${file}.`);
    return false;
  });

  // Check all downloaded inputs before copying any of them into the release.
  const copies = await Promise.all(retained.map(async ({ file, sha256 }) => {
    const bytes = await getAsset(file);
    if (checksum(bytes) !== sha256) throw Error(`Niezgodna suma kontrolna poprzedniego zasobu ${file}.`);
    return { file, bytes };
  }));
  await Promise.all(copies.map(async ({ file, bytes }) => {
    const path = join(directory, file);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, bytes);
  }));
  await writeFile(join(directory, manifestName), JSON.stringify({ version: 1, current, retained }, null, 2) + "\n");
  return retained;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [directory, publicUrl] = process.argv.slice(2);
  if (!directory || !publicUrl) throw Error("Użycie: retain-release-assets.mjs <katalog publikacji> <publiczny adres dashboardu>");
  const retained = await retainReleaseAssets(directory, publicUrl);
  console.log(`Zachowano ${retained.length} zasobów z wcześniejszych wydań.`);
}
