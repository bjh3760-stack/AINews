import type { BriefingManifestEntry, PublicBriefing } from "@/lib/briefing-types";
import {
  hydrateSearchRecords,
  type CompactSearchRecord,
  type SearchRecord,
} from "@/lib/search-client";
import {
  decodeAndHydrateSearchShard,
  mergeDeduplicatedSearchRecords,
  sha256HexBytes,
  validateCompleteMergedSearch,
  validateSearchManifest,
  type SearchManifestV2,
  type SearchShardDescriptor,
  type ShardPartitionExpectation,
} from "@/lib/search-codec";

declare const __GITHUB_PAGES__: boolean | undefined;

export const SEARCH_CACHE_NAME = "ainews-search-shards-v2";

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

// Version-scoped in-memory shard cache keyed by `${manifestHash}:${file}:${sha256}`
const decodedShardCache = new Map<string, SearchRecord[]>();
let activeManifestHash: string | null = null;
let activeCoordinatorGen = 0;

export function resetPublicDataClientCaches() {
  briefingCache.clear();
  monthPromiseCache.clear();
  fullSearchPromise = null;
  decodedShardCache.clear();
  activeManifestHash = null;
  activeCoordinatorGen = 0;
}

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
  const monthRel = entry.monthFile || `months/${month}.json`;
  let pending = monthPromiseCache.get(monthRel);
  if (!pending) {
    const url = `${getPublicBasePath()}/data/${monthRel}`;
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
        monthPromiseCache.delete(monthRel);
        throw error;
      });
    monthPromiseCache.set(monthRel, pending);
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

export type TieredSearchProgress = {
  phase: "hot-ready" | "cold-progress" | "complete" | "partial-error";
  manifest: SearchManifestV2;
  records: SearchRecord[];
  loadedColdShards: number;
  totalColdShards: number;
  failedShards: SearchShardDescriptor[];
  errorReason?: string;
};

export type FetchLike = typeof fetch;

export type CacheStorageLike = {
  open: (name: string) => Promise<{
    match: (req: string) => Promise<Response | undefined>;
    put: (req: string, res: Response) => Promise<void>;
    keys: () => Promise<readonly Request[]>;
    delete: (req: Request | string) => Promise<boolean>;
  }>;
};

class ShardHttpError extends Error {
  status: number;
  constructor(status: number, url: string) {
    super(`HTTP ${status} loading ${url}`);
    this.name = "ShardHttpError";
    this.status = status;
  }
}

async function openSearchCache(cacheStorage?: CacheStorageLike | null) {
  const storage = cacheStorage !== undefined
    ? cacheStorage
    : (typeof caches !== "undefined" ? caches : null);
  if (!storage) return null;
  try {
    return await storage.open(SEARCH_CACHE_NAME);
  } catch {
    return null;
  }
}

/**
 * Evicts any cached shard URLs not referenced by the current manifest so stale
 * search versions never accumulate or leak across deployments.
 * Guarded by `canCommit()` so a slower/stale load can never evict an active manifest's shards.
 */
export async function evictStaleSearchCache(
  manifest: SearchManifestV2,
  basePath: string,
  cacheStorage?: CacheStorageLike | null,
  canCommit: () => boolean = () => true,
): Promise<number> {
  if (!canCommit()) return 0;
  const cache = await openSearchCache(cacheStorage);
  if (!cache || !canCommit()) return 0;
  const keepPaths = new Set<string>([
    `${basePath}/data/${manifest.hot.file}`,
    ...manifest.coldShards.map((s) => `${basePath}/data/${s.file}`),
  ]);
  let evicted = 0;
  try {
    const keys = await cache.keys();
    for (const req of keys) {
      if (!canCommit()) return evicted;
      const urlPath = new URL(req.url, "https://pages.invalid").pathname;
      if (!keepPaths.has(urlPath)) {
        await cache.delete(req);
        evicted += 1;
      }
    }
  } catch {
    return evicted;
  }
  return evicted;
}

function partitionExpectationFor(
  manifest: SearchManifestV2,
  descriptor: SearchShardDescriptor,
): ShardPartitionExpectation {
  if (descriptor.shardId === manifest.hot.shardId) {
    return { kind: "hot", hotCutoffDateKst: manifest.hotCutoffDateKst };
  }
  return {
    kind: "cold",
    hotCutoffDateKst: manifest.hotCutoffDateKst,
    month: descriptor.month ?? descriptor.shardId.replace(/^cold-/, ""),
  };
}

async function readResponseBytesAndText(response: Response): Promise<{ bytes: Uint8Array; text: string }> {
  if (typeof response.arrayBuffer === "function") {
    const ab = await response.arrayBuffer();
    const bytes = new Uint8Array(ab);
    const text = new TextDecoder("utf-8").decode(bytes);
    return { bytes, text };
  }
  const text = await response.text();
  const bytes = new TextEncoder().encode(text);
  return { bytes, text };
}

async function verifyAndDecodeShardResponse(
  response: Response,
  manifest: SearchManifestV2,
  descriptor: SearchShardDescriptor,
): Promise<{ hydrated: SearchRecord[]; rawBytes: Uint8Array }> {
  const { bytes, text } = await readResponseBytesAndText(response);
  const actualSha = await sha256HexBytes(bytes);
  if (actualSha !== descriptor.sha256) {
    throw new Error(
      `SHA-256 mismatch for shard "${descriptor.shardId}": expected ${descriptor.sha256}, got ${actualSha}`,
    );
  }
  const parsed = JSON.parse(text);
  const hydrated = decodeAndHydrateSearchShard(parsed, {
    expectedCount: descriptor.count,
    expectedShardId: descriptor.shardId,
    expectedPartition: partitionExpectationFor(manifest, descriptor),
  });
  return { hydrated, rawBytes: bytes };
}

async function fetchAndDecodeShard(
  manifest: SearchManifestV2,
  descriptor: SearchShardDescriptor,
  basePath: string,
  fetchFn: FetchLike,
  cacheStorage: CacheStorageLike | null | undefined,
  forceNetwork: boolean,
  canCommit: () => boolean,
): Promise<SearchRecord[]> {
  const memKey = `${manifest.manifestHash}:${descriptor.file}:${descriptor.sha256}`;
  if (!forceNetwork) {
    const memHit = decodedShardCache.get(memKey);
    if (memHit) return memHit;
  }

  const url = `${basePath}/data/${descriptor.file}`;
  const cache = await openSearchCache(cacheStorage);
  let bypassHttpCache = forceNetwork;

  // 1. Try Cache API first with full cryptographic SHA-256 + schema + partition verification
  if (cache && !forceNetwork) {
    try {
      const cachedResp = await cache.match(url);
      if (cachedResp && cachedResp.ok) {
        const { hydrated } = await verifyAndDecodeShardResponse(cachedResp, manifest, descriptor);
        if (canCommit()) {
          decodedShardCache.set(memKey, hydrated);
        }
        return hydrated;
      }
    } catch {
      // Corrupt or stale cached content under same filename ->
      // force HTTP cache bypass (no-store) and evict only if this coordinator is still active.
      bypassHttpCache = true;
      if (canCommit()) {
        try {
          await cache.delete(url);
        } catch {
          // Ignore storage delete error
        }
      }
    }
  }

  // 2. Network fetch (always cache: "no-store" when recovering from corrupt cache or explicit forceNetwork)
  const response = await fetchFn(url, bypassHttpCache ? { cache: "no-store" } : undefined);
  if (!response.ok) {
    throw new ShardHttpError(response.status, url);
  }

  const { hydrated, rawBytes } = await verifyAndDecodeShardResponse(response, manifest, descriptor);

  // 3. Only commit verified bytes to Cache API & in-memory cache if this manifest/load is still active
  if (cache && canCommit()) {
    try {
      const verifiedCopy = new Uint8Array(rawBytes.byteLength);
      verifiedCopy.set(rawBytes);
      const cacheResponse = new Response(verifiedCopy, {
        status: 200,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "X-AINews-Shard-SHA256": descriptor.sha256,
        },
      });
      await cache.put(url, cacheResponse);
    } catch {
      // Quota or opaque storage error is non-fatal
    }
  }

  if (canCommit()) {
    decodedShardCache.set(memKey, hydrated);
  }
  return hydrated;
}

async function fetchFreshManifest(
  basePath: string,
  fetchFn: FetchLike,
): Promise<SearchManifestV2> {
  const manifestUrl = `${basePath}/data/search/manifest.json`;
  const mRes = await fetchFn(manifestUrl, { cache: "no-cache" });
  if (!mRes.ok) {
    throw new ShardHttpError(mRes.status, manifestUrl);
  }
  return validateSearchManifest(await mRes.json());
}

export async function loadTieredSearchIndex(options: {
  basePath?: string;
  fetchFn?: FetchLike;
  cacheStorage?: CacheStorageLike | null;
  forceManifest?: boolean;
  retryOnlyShards?: readonly SearchShardDescriptor[];
  existingManifest?: SearchManifestV2 | null;
  existingGroups?: ReadonlyMap<string, SearchRecord[]>;
  isStale?: () => boolean;
  onUpdate?: (progress: TieredSearchProgress) => void;
  _rolloverAttempted?: boolean;
} = {}): Promise<{
  manifest: SearchManifestV2;
  records: SearchRecord[];
  groups: Map<string, SearchRecord[]>;
  failedShards: SearchShardDescriptor[];
  integrityError?: string;
}> {
  const basePath = options.basePath ?? getPublicBasePath();
  const fetchFn = options.fetchFn ?? fetch;
  const externalIsStale = options.isStale ?? (() => false);
  const myGen = ++activeCoordinatorGen;

  const isStale = () => externalIsStale() || activeCoordinatorGen !== myGen;

  // 1. Fetch fresh versioned manifest (no-cache so deployments invalidate promptly)
  let manifest: SearchManifestV2;
  const usingExistingManifestRetry = Boolean(
    options.existingManifest &&
      options.retryOnlyShards &&
      options.retryOnlyShards.length > 0 &&
      !options.forceManifest,
  );
  if (usingExistingManifestRetry) {
    manifest = validateSearchManifest(options.existingManifest);
  } else {
    manifest = await fetchFreshManifest(basePath, fetchFn);
  }

  if (isStale()) {
    return { manifest, records: [], groups: new Map(), failedShards: [] };
  }

  const canCommit = () => !isStale() && activeManifestHash === manifest.manifestHash;

  // Evict stale cache entries when manifestHash rotates (strictly guarded by canCommit)
  if (activeManifestHash && activeManifestHash !== manifest.manifestHash) {
    for (const key of decodedShardCache.keys()) {
      if (!key.startsWith(`${manifest.manifestHash}:`)) {
        decodedShardCache.delete(key);
      }
    }
  }
  activeManifestHash = manifest.manifestHash;
  void evictStaleSearchCache(manifest, basePath, options.cacheStorage, canCommit);

  const groups = new Map<string, SearchRecord[]>(
    options.existingManifest?.manifestHash === manifest.manifestHash && options.existingGroups
      ? options.existingGroups
      : [],
  );

  const orderedMerge = () => {
    const ordered: SearchRecord[][] = [];
    const hotGroup = groups.get(manifest.hot.shardId);
    if (hotGroup) ordered.push(hotGroup);
    for (const cold of manifest.coldShards) {
      const g = groups.get(cold.shardId);
      if (g) ordered.push(g);
    }
    return mergeDeduplicatedSearchRecords(ordered);
  };

  // 2. Load 30-day Hot shard first for fast recent-month interactivity
  if (!groups.has(manifest.hot.shardId)) {
    const hotRecords = await fetchAndDecodeShard(
      manifest,
      manifest.hot,
      basePath,
      fetchFn,
      options.cacheStorage,
      Boolean(options.forceManifest),
      canCommit,
    );
    if (isStale()) {
      return { manifest, records: [], groups, failedShards: [] };
    }
    groups.set(manifest.hot.shardId, hotRecords);

    if (manifest.coldShards.length === 0) {
      const check = validateCompleteMergedSearch(manifest, groups);
      if (check.ok) {
        options.onUpdate?.({
          phase: "complete",
          manifest,
          records: check.records,
          loadedColdShards: 0,
          totalColdShards: 0,
          failedShards: [],
        });
        return { manifest, records: check.records, groups, failedShards: [] };
      }
      options.onUpdate?.({
        phase: "partial-error",
        manifest,
        records: check.records,
        loadedColdShards: 0,
        totalColdShards: 0,
        failedShards: [manifest.hot],
        errorReason: check.reason,
      });
      return {
        manifest,
        records: check.records,
        groups,
        failedShards: [manifest.hot],
        integrityError: check.reason,
      };
    }

    options.onUpdate?.({
      phase: "hot-ready",
      manifest,
      records: orderedMerge(),
      loadedColdShards: 0,
      totalColdShards: manifest.coldShards.length,
      failedShards: [],
    });
  }

  // 3. Load remaining/failed cold monthly shards in parallel
  const targets = options.retryOnlyShards && options.retryOnlyShards.length > 0
    ? options.retryOnlyShards.filter((s) => s.shardId !== manifest.hot.shardId)
    : manifest.coldShards.filter((s) => !groups.has(s.shardId));

  const failedShards: SearchShardDescriptor[] = [];
  let sawDeploymentRollover404 = false;
  let loadedCold = manifest.coldShards.filter((s) => groups.has(s.shardId)).length;

  await Promise.all(
    targets.map(async (descriptor) => {
      try {
        const recs = await fetchAndDecodeShard(
          manifest,
          descriptor,
          basePath,
          fetchFn,
          options.cacheStorage,
          Boolean(options.retryOnlyShards?.length),
          canCommit,
        );
        if (isStale()) return;
        groups.set(descriptor.shardId, recs);
        loadedCold += 1;
        options.onUpdate?.({
          phase: "cold-progress",
          manifest,
          records: orderedMerge(),
          loadedColdShards: loadedCold,
          totalColdShards: manifest.coldShards.length,
          failedShards: [...failedShards],
        });
      } catch (err) {
        if (isStale()) return;
        if (err instanceof ShardHttpError && (err.status === 404 || err.status === 410)) {
          sawDeploymentRollover404 = true;
        }
        failedShards.push(descriptor);
      }
    }),
  );

  if (isStale()) {
    return { manifest, records: [], groups, failedShards };
  }

  // 4. If retrying against an old manifest hit 404/410 (new deployment rotated hashes),
  //    automatically reload fresh manifest once and recover cleanly.
  if (
    usingExistingManifestRetry &&
    sawDeploymentRollover404 &&
    !options._rolloverAttempted
  ) {
    return loadTieredSearchIndex({
      basePath,
      fetchFn,
      cacheStorage: options.cacheStorage,
      forceManifest: true,
      isStale: externalIsStale,
      onUpdate: options.onUpdate,
      _rolloverAttempted: true,
    });
  }

  // 5. Final strict completeness & cross-shard uniqueness check before EVER reporting "complete"
  if (failedShards.length > 0) {
    const partialRecords = orderedMerge();
    options.onUpdate?.({
      phase: "partial-error",
      manifest,
      records: partialRecords,
      loadedColdShards: manifest.coldShards.filter((s) => groups.has(s.shardId)).length,
      totalColdShards: manifest.coldShards.length,
      failedShards,
    });
    return { manifest, records: partialRecords, groups, failedShards };
  }

  const completeness = validateCompleteMergedSearch(manifest, groups);
  if (!completeness.ok) {
    options.onUpdate?.({
      phase: "partial-error",
      manifest,
      records: completeness.records,
      loadedColdShards: manifest.coldShards.filter((s) => groups.has(s.shardId)).length,
      totalColdShards: manifest.coldShards.length,
      failedShards: [],
      errorReason: completeness.reason,
    });
    return {
      manifest,
      records: completeness.records,
      groups,
      failedShards: [],
      integrityError: completeness.reason,
    };
  }

  options.onUpdate?.({
    phase: "complete",
    manifest,
    records: completeness.records,
    loadedColdShards: manifest.coldShards.length,
    totalColdShards: manifest.coldShards.length,
    failedShards: [],
  });

  return { manifest, records: completeness.records, groups, failedShards: [] };
}
