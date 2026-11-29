import type { DataSource } from "../../scripts/lib/sources.ts";

const sourcePrefix = (slug: string) => `ozimek-test-v1:${slug}:`;
export const sourceStorageKey = (slug: string, type: DataSource) => sourcePrefix(slug) + type;
export const pollenStorageKey = (slug: string) => `ozimek-test-pollen-v1:${slug}`;
export const waterHistoryStorageKey = (slug: string) => `ozimek-test-river-history-v1:${slug}`;

export function forgetStoredData(key: string) {
  try { localStorage.removeItem(key); } catch { /* Storage can be disabled. */ }
}

export function clearLocalityData(slug: string) {
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(sourcePrefix(slug))) forgetStoredData(key);
    }
  } catch { /* Storage can be disabled. */ }
  forgetStoredData(pollenStorageKey(slug));
  forgetStoredData(waterHistoryStorageKey(slug));
}
