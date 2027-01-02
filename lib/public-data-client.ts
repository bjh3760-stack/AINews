import type { BriefingManifestEntry, PublicBriefing } from "@/lib/briefing-types";
import {
  hydrateSearchRecords,
  type CompactSearchRecord,
  type SearchRecord,
} from "@/lib/search-client";

declare const __GITHUB_PAGES__: boolean | undefined;

export function getPublicBasePath(): string {
  if (typeof __GITHUB_PAGES__ !== "undefined" && __GITHUB_PAGES__) {
    return "/AINews";
  }
  if (typeof window !== "undefined" && window.location.pathname.startsWith("/AINews")) {
    return "/AINews";
  }
  return "";
}

const briefingCache = new Map<string, PublicBriefing>();
const monthPromiseCache = new Map<string, Promise<Record<string, PublicBriefing>>>();
let fullSearchPromise: Promise<SearchRecord[]> | null = null;

export function seedBriefingCache(briefing: PublicBriefing) {
  if (briefing?.id && !briefingCache.has(briefing.id)) {
    briefingCache.set(briefing.id, briefing);
  }
}

export function getCachedBriefing(id: string): PublicBriefing | undefined {
  return briefingCache.get(id);
}

export async function loadBriefingById(
  id: string,
  manifest: readonly BriefingManifestEntry[],
): Promise<PublicBriefing | null> {
  const cached = briefingCache.get(id);
  if (cached) return cached;

  const entry = manifest.find((item) => item.id === id);
  if (!entry) return null;

  const month = entry.month || id.slice(0, 7);
  let pending = monthPromiseCache.get(month);
  if (!pending) {
    const url = `${getPublicBasePath()}/data/months/${month}.json`;
    pending = fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status} loading ${url}`);
        return res.json() as Promise<Record<string, PublicBriefing>>;
      })
      .then((bundle) => {
        for (const [key, value] of Object.entries(bundle)) {
          briefingCache.set(key, value);
        }
        return bundle;
      })
      .catch((error) => {
        monthPromiseCache.delete(month);
        throw error;
      });
    monthPromiseCache.set(month, pending);
  }

  const bundle = await pending;
  return bundle[id] ?? briefingCache.get(id) ?? null;
}

export function loadFullSearchIndex(options?: { force?: boolean }): Promise<SearchRecord[]> {
  if (options?.force) {
    fullSearchPromise = null;
  }
  if (!fullSearchPromise) {
    const url = `${getPublicBasePath()}/data/search-index.json`;
    fullSearchPromise = fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status} loading ${url}`);
        return res.json() as Promise<CompactSearchRecord[]>;
      })
      .then((compact) => hydrateSearchRecords(compact))
      .catch((error) => {
        fullSearchPromise = null;
        throw error;
      });
  }
  return fullSearchPromise;
}
