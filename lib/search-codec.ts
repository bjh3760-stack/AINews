import {
  withSearchText,
  type CompactSearchRecord,
  type SearchRecord,
  type SearchSection,
} from "@/lib/search-client";

export const HOT_SEARCH_WINDOW_DAYS = 30;
export const SEARCH_SHARD_FORMAT_VERSION = 2;

const VALID_SEARCH_SECTIONS = new Set<SearchSection>([
  "주요 뉴스",
  "글로벌 시장조사",
  "Tech Blog",
]);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const BRIEFING_ID_RE = /^\d{4}-\d{2}-\d{2}(?:-\d{4})?$/;
const MONTH_RE = /^\d{4}-\d{2}$/;
const SHA256_HEX_RE = /^[0-9a-f]{64}$/;
const MANIFEST_HASH_RE = /^[0-9a-f]{16,64}$/;
const SAFE_SHARD_FILE_RE = /^search\/[a-z0-9._-]+\.json$/;

export type PackedSearchRowV2 = [
  briefingIdx: number,
  sectionIdx: number,
  categoryIdx: number,
  sourceIdx: number,
  rank: number,
  title: string,
  summary: string,
  url: string,
  tags: string[],
  id: string,
];

export type PackedSearchShardV2 = {
  v: 2;
  shardId: string;
  s: SearchSection[];
  c: string[];
  o: string[];
  b: [briefingId: string, date: string, time: string][];
  r: PackedSearchRowV2[];
};

export type SearchShardDescriptor = {
  shardId: string;
  month?: string;
  file: string;
  sha256: string;
  count: number;
};

export type SearchManifestV2 = {
  version: 2;
  manifestHash: string;
  latestBriefingId: string;
  hotCutoffDateKst: string;
  hotWindowDays: number;
  totalCount: number;
  hot: SearchShardDescriptor;
  coldShards: SearchShardDescriptor[];
};

export type ShardPartitionExpectation =
  | { kind: "hot"; hotCutoffDateKst: string }
  | { kind: "cold"; hotCutoffDateKst: string; month: string };

export type DecodeShardOptions = {
  expectedCount?: number;
  expectedShardId?: string;
  expectedPartition?: ShardPartitionExpectation;
};

// Pure-JS FIPS 180-4 SHA-256 fallback for runtimes without crypto.subtle (e.g. non-HTTPS origins)
const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function sha256FallbackHex(bytes: Uint8Array): string {
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const buf = new Uint8Array(paddedLen);
  buf.set(bytes);
  buf[bytes.length] = 0x80;
  const view = new DataView(buf.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);
  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 = ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^ ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^ (w[i - 15] >>> 3);
      const s1 = ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^ ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i += 1) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((n) => n.toString(16).padStart(8, "0"))
    .join("");
}

export async function sha256HexBytes(bytes: Uint8Array): Promise<string> {
  if (typeof globalThis.crypto?.subtle?.digest === "function") {
    try {
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      const digest = await globalThis.crypto.subtle.digest("SHA-256", copy);
      return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
    } catch {
      // Fall through to pure-JS fallback
    }
  }
  return sha256FallbackHex(bytes);
}

function validateDescriptor(
  raw: unknown,
  kind: "hot" | "cold",
  seenIds: Set<string>,
  seenFiles: Set<string>,
): SearchShardDescriptor {
  if (!raw || typeof raw !== "object") {
    throw new Error(`Invalid ${kind} shard descriptor`);
  }
  const d = raw as Partial<SearchShardDescriptor>;
  if (typeof d.shardId !== "string" || !d.shardId) {
    throw new Error(`Missing shardId in ${kind} descriptor`);
  }
  if (kind === "hot" && d.shardId !== "hot") {
    throw new Error(`Hot descriptor shardId must be "hot", got "${d.shardId}"`);
  }
  if (kind === "cold") {
    const match = /^cold-(\d{4}-\d{2})$/.exec(d.shardId);
    if (!match) {
      throw new Error(`Invalid cold shardId: "${d.shardId}"`);
    }
    if (typeof d.month !== "string" || !MONTH_RE.test(d.month) || d.month !== match[1]) {
      throw new Error(`Cold shard month mismatch for "${d.shardId}": got "${String(d.month)}"`);
    }
  }
  if (seenIds.has(d.shardId)) {
    throw new Error(`Duplicate shardId in manifest: "${d.shardId}"`);
  }
  seenIds.add(d.shardId);

  if (typeof d.file !== "string" || !SAFE_SHARD_FILE_RE.test(d.file) || d.file.includes("..")) {
    throw new Error(`Invalid shard file path: "${String(d.file)}"`);
  }
  if (seenFiles.has(d.file)) {
    throw new Error(`Duplicate shard file in manifest: "${d.file}"`);
  }
  seenFiles.add(d.file);

  if (typeof d.sha256 !== "string" || !SHA256_HEX_RE.test(d.sha256)) {
    throw new Error(`Invalid sha256 for shard "${d.shardId}"`);
  }
  if (typeof d.count !== "number" || !Number.isInteger(d.count) || d.count < 0) {
    throw new Error(`Invalid count for shard "${d.shardId}"`);
  }

  return d as SearchShardDescriptor;
}

export function validateSearchManifest(raw: unknown): SearchManifestV2 {
  if (!raw || typeof raw !== "object") {
    throw new Error("Invalid search manifest payload");
  }
  const m = raw as Partial<SearchManifestV2>;
  if (m.version !== SEARCH_SHARD_FORMAT_VERSION) {
    throw new Error(`Unsupported search manifest version: ${String(m.version)}`);
  }
  if (typeof m.manifestHash !== "string" || !MANIFEST_HASH_RE.test(m.manifestHash)) {
    throw new Error("Invalid manifestHash in SearchManifestV2");
  }
  if (typeof m.latestBriefingId !== "string" || !BRIEFING_ID_RE.test(m.latestBriefingId)) {
    throw new Error("Invalid latestBriefingId in SearchManifestV2");
  }
  if (typeof m.hotCutoffDateKst !== "string" || !DATE_RE.test(m.hotCutoffDateKst)) {
    throw new Error("Invalid hotCutoffDateKst in SearchManifestV2");
  }
  if (typeof m.hotWindowDays !== "number" || !Number.isInteger(m.hotWindowDays) || m.hotWindowDays < 0) {
    throw new Error("Invalid hotWindowDays in SearchManifestV2");
  }
  if (typeof m.totalCount !== "number" || !Number.isInteger(m.totalCount) || m.totalCount < 0) {
    throw new Error("Invalid totalCount in SearchManifestV2");
  }
  if (!Array.isArray(m.coldShards)) {
    throw new Error("Missing coldShards array in SearchManifestV2");
  }

  const seenIds = new Set<string>();
  const seenFiles = new Set<string>();
  const hot = validateDescriptor(m.hot, "hot", seenIds, seenFiles);
  const coldShards = m.coldShards.map((d) => validateDescriptor(d, "cold", seenIds, seenFiles));

  const expectedTotal = hot.count + coldShards.reduce((sum, d) => sum + d.count, 0);
  if (expectedTotal !== m.totalCount) {
    throw new Error(
      `Manifest totalCount mismatch: manifest declares ${m.totalCount}, descriptors sum to ${expectedTotal}`,
    );
  }

  return {
    version: 2,
    manifestHash: m.manifestHash,
    latestBriefingId: m.latestBriefingId,
    hotCutoffDateKst: m.hotCutoffDateKst,
    hotWindowDays: m.hotWindowDays,
    totalCount: m.totalCount,
    hot,
    coldShards,
  };
}

/**
 * Deterministic 30-day KST lookback cutoff anchored on the latest briefing ID (YYYY-MM-DD-HHMM).
 * Uses pure UTC calendar arithmetic on the KST date portion so host timezone/DST never drifts.
 */
export function computeHotCutoffDateKst(
  latestBriefingId: string,
  windowDays: number = HOT_SEARCH_WINDOW_DAYS,
): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(latestBriefingId ?? ""));
  if (!match) {
    throw new Error(`Invalid briefing ID for hot cutoff: ${latestBriefingId}`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const baseUtcMs = Date.UTC(year, month - 1, day);
  const cutoffMs = baseUtcMs - Math.max(0, windowDays) * 86_400_000;
  const d = new Date(cutoffMs);
  const yyyy = String(d.getUTCFullYear()).padStart(4, "0");
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

export function partitionSearchRecords(
  records: readonly CompactSearchRecord[],
  latestBriefingId: string,
  windowDays: number = HOT_SEARCH_WINDOW_DAYS,
): {
  hotCutoffDateKst: string;
  hotRecords: CompactSearchRecord[];
  coldByMonth: Map<string, CompactSearchRecord[]>;
} {
  const hotCutoffDateKst = computeHotCutoffDateKst(latestBriefingId, windowDays);
  const hotRecords: CompactSearchRecord[] = [];
  const coldByMonth = new Map<string, CompactSearchRecord[]>();

  for (const rec of records) {
    const kstDate = rec.briefingId.slice(0, 10);
    if (kstDate >= hotCutoffDateKst) {
      hotRecords.push(rec);
    } else {
      const month = rec.briefingId.slice(0, 7);
      const bucket = coldByMonth.get(month);
      if (bucket) {
        bucket.push(rec);
      } else {
        coldByMonth.set(month, [rec]);
      }
    }
  }

  return { hotCutoffDateKst, hotRecords, coldByMonth };
}

export function encodeSearchShard(
  shardId: string,
  records: readonly CompactSearchRecord[],
): PackedSearchShardV2 {
  const sections: SearchSection[] = [];
  const sectionMap = new Map<SearchSection, number>();
  const categories: string[] = [];
  const categoryMap = new Map<string, number>();
  const sources: string[] = [];
  const sourceMap = new Map<string, number>();
  const briefings: [string, string, string][] = [];
  const briefingMap = new Map<string, number>();

  const rows: PackedSearchRowV2[] = records.map((rec) => {
    let sIdx = sectionMap.get(rec.section);
    if (sIdx === undefined) {
      sIdx = sections.length;
      sections.push(rec.section);
      sectionMap.set(rec.section, sIdx);
    }

    let cIdx = categoryMap.get(rec.category);
    if (cIdx === undefined) {
      cIdx = categories.length;
      categories.push(rec.category);
      categoryMap.set(rec.category, cIdx);
    }

    let oIdx = sourceMap.get(rec.source);
    if (oIdx === undefined) {
      oIdx = sources.length;
      sources.push(rec.source);
      sourceMap.set(rec.source, oIdx);
    }

    let bIdx = briefingMap.get(rec.briefingId);
    if (bIdx === undefined) {
      bIdx = briefings.length;
      briefings.push([rec.briefingId, rec.date, rec.time]);
      briefingMap.set(rec.briefingId, bIdx);
    }

    return [
      bIdx,
      sIdx,
      cIdx,
      oIdx,
      rec.rank,
      rec.title,
      rec.summary,
      rec.url ?? "",
      rec.tags,
      rec.id,
    ];
  });

  return {
    v: 2,
    shardId,
    s: sections,
    c: categories,
    o: sources,
    b: briefings,
    r: rows,
  };
}

export function decodeSearchShard(
  packed: unknown,
  countOrOptions?: number | DecodeShardOptions,
): CompactSearchRecord[] {
  const opts: DecodeShardOptions =
    typeof countOrOptions === "number"
      ? { expectedCount: countOrOptions }
      : (countOrOptions ?? {});

  if (!packed || typeof packed !== "object") {
    throw new Error("Invalid search shard payload");
  }
  const shard = packed as Partial<PackedSearchShardV2>;
  if (
    shard.v !== 2 ||
    typeof shard.shardId !== "string" ||
    !shard.shardId ||
    !Array.isArray(shard.s) ||
    !Array.isArray(shard.c) ||
    !Array.isArray(shard.o) ||
    !Array.isArray(shard.b) ||
    !Array.isArray(shard.r)
  ) {
    throw new Error("Malformed PackedSearchShardV2 structure");
  }
  if (opts.expectedShardId && shard.shardId !== opts.expectedShardId) {
    throw new Error(`Shard ID mismatch: expected "${opts.expectedShardId}", got "${shard.shardId}"`);
  }
  if (typeof opts.expectedCount === "number" && shard.r.length !== opts.expectedCount) {
    throw new Error(`Shard record count mismatch: expected ${opts.expectedCount}, got ${shard.r.length}`);
  }

  for (let i = 0; i < shard.s.length; i += 1) {
    if (typeof shard.s[i] !== "string" || !VALID_SEARCH_SECTIONS.has(shard.s[i])) {
      throw new Error(`Invalid section dictionary entry at index ${i}`);
    }
  }
  for (let i = 0; i < shard.c.length; i += 1) {
    if (typeof shard.c[i] !== "string") {
      throw new Error(`Invalid category dictionary entry at index ${i}`);
    }
  }
  for (let i = 0; i < shard.o.length; i += 1) {
    if (typeof shard.o[i] !== "string") {
      throw new Error(`Invalid source dictionary entry at index ${i}`);
    }
  }
  for (let i = 0; i < shard.b.length; i += 1) {
    const entry = shard.b[i];
    if (
      !Array.isArray(entry) ||
      entry.length !== 3 ||
      typeof entry[0] !== "string" ||
      !BRIEFING_ID_RE.test(entry[0]) ||
      typeof entry[1] !== "string" ||
      typeof entry[2] !== "string"
    ) {
      throw new Error(`Invalid briefing dictionary tuple at index ${i}`);
    }
  }

  const seenRecordIds = new Set<string>();
  return shard.r.map((row, idx) => {
    if (!Array.isArray(row) || row.length !== 10) {
      throw new Error(`Malformed packed search row at index ${idx}`);
    }
    const [bIdx, sIdx, cIdx, oIdx, rank, title, summary, url, tags, id] = row;
    if (
      !Number.isInteger(bIdx) || bIdx < 0 || bIdx >= shard.b!.length ||
      !Number.isInteger(sIdx) || sIdx < 0 || sIdx >= shard.s!.length ||
      !Number.isInteger(cIdx) || cIdx < 0 || cIdx >= shard.c!.length ||
      !Number.isInteger(oIdx) || oIdx < 0 || oIdx >= shard.o!.length
    ) {
      throw new Error(`Out-of-bounds dictionary reference at row ${idx}`);
    }
    if (
      typeof rank !== "number" || !Number.isFinite(rank) ||
      typeof title !== "string" ||
      typeof summary !== "string" ||
      typeof url !== "string" ||
      !Array.isArray(tags) ||
      !tags.every((t) => typeof t === "string") ||
      typeof id !== "string" ||
      id.trim().length === 0
    ) {
      throw new Error(`Invalid packed search row field types at index ${idx}`);
    }
    if (seenRecordIds.has(id)) {
      throw new Error(`Duplicate record ID "${id}" inside shard "${shard.shardId}"`);
    }
    seenRecordIds.add(id);

    const brief = shard.b![bIdx];
    if (opts.expectedPartition) {
      const kstDate = brief[0].slice(0, 10);
      if (opts.expectedPartition.kind === "hot") {
        if (kstDate < opts.expectedPartition.hotCutoffDateKst) {
          throw new Error(
            `Record "${id}" (${kstDate}) violates hot partition cutoff ${opts.expectedPartition.hotCutoffDateKst}`,
          );
        }
      } else {
        const recMonth = brief[0].slice(0, 7);
        if (kstDate >= opts.expectedPartition.hotCutoffDateKst || recMonth !== opts.expectedPartition.month) {
          throw new Error(
            `Record "${id}" (${brief[0]}) violates cold partition ${opts.expectedPartition.month} (< ${opts.expectedPartition.hotCutoffDateKst})`,
          );
        }
      }
    }

    const rec: CompactSearchRecord = {
      id,
      briefingId: brief[0],
      date: brief[1],
      time: brief[2],
      section: shard.s![sIdx],
      category: shard.c![cIdx],
      source: shard.o![oIdx],
      title,
      summary,
      ...(url ? { url } : {}),
      tags,
      rank,
    };
    return rec;
  });
}

export function decodeAndHydrateSearchShard(
  packed: unknown,
  countOrOptions?: number | DecodeShardOptions,
): SearchRecord[] {
  return decodeSearchShard(packed, countOrOptions).map(withSearchText);
}

/**
 * Deduplicate records by stable record.id while preserving deterministic order across
 * hot + newest-to-oldest monthly cold shards (zero duplicate cards even on overlap).
 */
export function mergeDeduplicatedSearchRecords(
  groups: readonly (readonly SearchRecord[])[],
): SearchRecord[] {
  const seen = new Set<string>();
  const merged: SearchRecord[] = [];
  for (const group of groups) {
    for (const rec of group) {
      if (!rec?.id || seen.has(rec.id)) continue;
      seen.add(rec.id);
      merged.push(rec);
    }
  }
  return merged;
}

/**
 * Strict completeness & cross-shard uniqueness verification required before marking
 * a tiered search load as "complete" / "ready".
 */
export function validateCompleteMergedSearch(
  manifest: SearchManifestV2,
  groups: ReadonlyMap<string, SearchRecord[]>,
): {
  ok: boolean;
  records: SearchRecord[];
  duplicateIds: string[];
  missingShards: string[];
  reason?: string;
} {
  const descriptors: SearchShardDescriptor[] = [manifest.hot, ...manifest.coldShards];
  const missingShards: string[] = [];
  const seen = new Set<string>();
  const duplicateIds: string[] = [];
  const merged: SearchRecord[] = [];

  for (const desc of descriptors) {
    const group = groups.get(desc.shardId);
    if (!group) {
      missingShards.push(desc.shardId);
      continue;
    }
    for (const rec of group) {
      if (!rec?.id) continue;
      if (seen.has(rec.id)) {
        duplicateIds.push(rec.id);
        continue;
      }
      seen.add(rec.id);
      merged.push(rec);
    }
  }

  if (missingShards.length > 0) {
    return {
      ok: false,
      records: merged,
      duplicateIds,
      missingShards,
      reason: `Missing required search shards: ${missingShards.join(", ")}`,
    };
  }
  if (duplicateIds.length > 0) {
    return {
      ok: false,
      records: merged,
      duplicateIds,
      missingShards,
      reason: `Cross-shard duplicate record IDs detected (${duplicateIds.length})`,
    };
  }
  if (merged.length !== manifest.totalCount) {
    return {
      ok: false,
      records: merged,
      duplicateIds,
      missingShards,
      reason: `Merged record count mismatch: expected ${manifest.totalCount}, got ${merged.length}`,
    };
  }

  return { ok: true, records: merged, duplicateIds: [], missingShards: [] };
}
