import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { retainReleaseAssets } from "../scripts/retain-release-assets.mjs";

const base = "https://example.test/gmina/";
const now = Date.parse("2026-11-29T09:00:00Z");
const manifest = "asset-releases.json";
const entry = "assets/index-new00001.js";
const previousEntry = "assets/index-old00001.js";
const olderEntry = "assets/index-old00002.js";
const expiredEntry = "assets/index-old00003.js";
const manifestEntry = (file, body) => ({ file, sha256: createHash("sha256").update(body).digest("hex") });

async function freshRelease(context) {
  const directory = await mkdtemp(join(tmpdir(), "ozimek-assets-"));
  context.after(() => rm(directory, { recursive: true, force: true }));
  await mkdir(join(directory, "assets"));
  await writeFile(join(directory, entry), "new dashboard");
  return directory;
}

function published(responses, requested = []) {
  return async url => {
    const file = url.pathname.slice(new URL(base).pathname.length);
    requested.push(file);
    return responses.has(file) ? new Response(responses.get(file)) : new Response(null, { status: 404 });
  };
}

test("a release can retain the entry script, lazy module, stylesheet and calendars of a site without a manifest", async context => {
  const directory = await freshRelease(context);
  const assets = [
    [previousEntry, 'import(`./Dashboard-old00001.js`); const file = `calendars/odpady-old00001.ics`;'],
    ["assets/Dashboard-old00001.js", "old dashboard"],
    ["assets/index-old00001.css", "body {}"],
    ["calendars/odpady-old00001.ics", "old calendar"],
  ];
  const request = published(new Map([
    ["", `<script src="/gmina/${previousEntry}"></script><link rel="stylesheet" href="/gmina/assets/index-old00001.css">`],
    ...assets,
  ]));
  const retained = await retainReleaseAssets(directory, base, { now, request });

  assert.deepEqual(retained.map(value => value.file).sort(), assets.map(([file]) => file).sort());
  assert.ok(retained.every(value => value.expiresAt >= now + 600_000));
  for (const [file, body] of assets) assert.equal(await readFile(join(directory, file), "utf8"), body);
});

test("successive releases retain previous files until they expire and keep the current entry intact", async context => {
  const directory = await freshRelease(context);
  const requested = [];
  const request = published(new Map([
    [manifest, JSON.stringify({
      version: 1,
      current: [manifestEntry(previousEntry, "old"), manifestEntry(entry, "new dashboard")],
      retained: [
        { ...manifestEntry(olderEntry, "older"), expiresAt: now + 600_000 },
        { ...manifestEntry(expiredEntry, "expired"), expiresAt: now - 1 },
      ],
    })],
    [previousEntry, "old"],
    [olderEntry, "older"],
  ]), requested);

  const retained = await retainReleaseAssets(directory, base, { now, request });
  assert.deepEqual(retained.map(value => value.file).sort(), [previousEntry, olderEntry].sort());
  assert.equal(retained.find(value => value.file === olderEntry).expiresAt, now + 600_000);
  assert.ok(!requested.includes(expiredEntry) && !requested.includes(entry));
  assert.equal(await readFile(join(directory, entry), "utf8"), "new dashboard");
  const output = JSON.parse(await readFile(join(directory, manifest), "utf8"));
  assert.deepEqual(output.current, [manifestEntry(entry, "new dashboard")]);
  assert.deepEqual(output.retained, retained);
});

test("a missing or changed prior asset stops the release", async context => {
  const directory = await freshRelease(context);
  for (const [extra, failure] of [[[], /HTTP 404/], [[[previousEntry, "wrong"]], /suma kontrolna/]]) {
    const request = published(new Map([
      [manifest, JSON.stringify({ version: 1, current: [manifestEntry(previousEntry, "old")], retained: [] })],
      ...extra,
    ]));
    await assert.rejects(retainReleaseAssets(directory, base, { now, request }), failure);
  }
  await assert.rejects(readFile(join(directory, manifest)), { code: "ENOENT" });
});
