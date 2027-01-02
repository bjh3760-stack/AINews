import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { publicBriefingProjectionPlugin } from "../lib/public-briefing-projection.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const sha256 = (text) => createHash("sha256").update(text).digest("hex");

const vite = await createServer({
  appType: "custom",
  configFile: false,
  root,
  resolve: { alias: { "@": root } },
  plugins: [publicBriefingProjectionPlugin()],
  server: { middlewareMode: true, hmr: false },
  logLevel: "error",
});

after(async () => {
  await vite.close();
});

const [
  { briefings },
  { buildCompactSearchIndex, buildSearchIndex, searchArticles },
  codec,
  client,
  urlSync,
] = await Promise.all([
  vite.ssrLoadModule("/data/combined-briefings.ts"),
  vite.ssrLoadModule("/lib/search-index.ts"),
  vite.ssrLoadModule("/lib/search-codec.ts"),
  vite.ssrLoadModule("/lib/public-data-client.ts"),
  vite.ssrLoadModule("/lib/search-url-sync.ts"),
]);

function createMockCacheStorage(initialEntries = []) {
  const cacheStore = new Map(initialEntries);
  const storage = {
    async open() {
      return {
        async match(url) {
          const full = new URL(url, "https://pages.invalid").href;
          const hit = cacheStore.get(full);
          return hit ? hit.clone() : undefined;
        },
        async put(url, res) {
          const full = new URL(url, "https://pages.invalid").href;
          cacheStore.set(full, res.clone());
        },
        async keys() {
          return [...cacheStore.keys()].map((u) => new Request(u));
        },
        async delete(req) {
          const u = typeof req === "string"
            ? new URL(req, "https://pages.invalid").href
            : req.url;
          return cacheStore.delete(u);
        },
      };
    },
  };
  return { cacheStore, storage };
}

async function loadRealShardFixtures() {
  const manifest = JSON.parse(
    await readFile(path.join(root, "public/data/search/manifest.json"), "utf8"),
  );
  const shardBodies = new Map();
  shardBodies.set("/AINews/data/search/manifest.json", JSON.stringify(manifest));
  shardBodies.set(
    `/AINews/data/${manifest.hot.file}`,
    await readFile(path.join(root, "public/data", manifest.hot.file), "utf8"),
  );
  for (const desc of manifest.coldShards) {
    shardBodies.set(
      `/AINews/data/${desc.file}`,
      await readFile(path.join(root, "public/data", desc.file), "utf8"),
    );
  }
  return { manifest, shardBodies };
}

test("computeHotCutoffDateKst uses deterministic UTC/KST calendar math across 30-day, year, and leap-year boundaries", () => {
  assert.equal(codec.computeHotCutoffDateKst("2027-01-02-0900", 30), "2026-12-03");
  assert.equal(codec.computeHotCutoffDateKst("2024-03-01-0900", 30), "2024-01-31");
  assert.equal(codec.computeHotCutoffDateKst("2025-03-01-0900", 30), "2025-01-30");
  assert.throws(() => codec.computeHotCutoffDateKst("invalid-id", 30));
});

test("generated versioned hot + monthly cold shards preserve 100% of records, 30-day boundary, SHA-256, and mixed Korean/English/Chinese search parity", async () => {
  const { manifest } = await loadRealShardFixtures();
  const validatedManifest = codec.validateSearchManifest(manifest);
  const expectedCompact = buildCompactSearchIndex(briefings);
  const expectedHydrated = buildSearchIndex(briefings);

  assert.equal(validatedManifest.version, 2);
  assert.equal(validatedManifest.totalCount, expectedCompact.length);
  assert.equal(validatedManifest.hotCutoffDateKst, codec.computeHotCutoffDateKst(validatedManifest.latestBriefingId, 30));

  const hotText = await readFile(path.join(root, "public/data", validatedManifest.hot.file), "utf8");
  assert.equal(await codec.sha256HexBytes(new TextEncoder().encode(hotText)), validatedManifest.hot.sha256);
  const hotDecoded = codec.decodeAndHydrateSearchShard(JSON.parse(hotText), {
    expectedCount: validatedManifest.hot.count,
    expectedShardId: "hot",
    expectedPartition: { kind: "hot", hotCutoffDateKst: validatedManifest.hotCutoffDateKst },
  });

  // Verify 30-day boundary: 2026-12-03 is in hot, 2026-12-02 is in cold-2026-12
  assert.ok(hotDecoded.every((r) => r.briefingId.slice(0, 10) >= validatedManifest.hotCutoffDateKst));

  const groups = new Map([["hot", hotDecoded]]);
  for (const desc of validatedManifest.coldShards) {
    const rawText = await readFile(path.join(root, "public/data", desc.file), "utf8");
    assert.equal(await codec.sha256HexBytes(new TextEncoder().encode(rawText)), desc.sha256);
    const decoded = codec.decodeAndHydrateSearchShard(JSON.parse(rawText), {
      expectedCount: desc.count,
      expectedShardId: desc.shardId,
      expectedPartition: {
        kind: "cold",
        hotCutoffDateKst: validatedManifest.hotCutoffDateKst,
        month: desc.month,
      },
    });
    groups.set(desc.shardId, decoded);
  }

  const complete = codec.validateCompleteMergedSearch(validatedManifest, groups);
  assert.equal(complete.ok, true);
  assert.equal(complete.records.length, expectedHydrated.length);

  for (let i = 0; i < complete.records.length; i += 1) {
    assert.equal(complete.records[i].id, expectedHydrated[i].id);
    assert.equal(complete.records[i].briefingId, expectedHydrated[i].briefingId);
    assert.equal(complete.records[i].title, expectedHydrated[i].title);
    assert.equal(complete.records[i].summary, expectedHydrated[i].summary);
    assert.equal(complete.records[i].url, expectedHydrated[i].url);
    assert.deepEqual(complete.records[i].tags, expectedHydrated[i].tags);
    assert.equal(complete.records[i].rank, expectedHydrated[i].rank);
  }

  // Exact archive-only mixed Korean/English query ("Micius-Flash-27B 가중치" -> 2026-12-02-1600-news-7)
  assert.equal(searchArticles(hotDecoded, "Micius-Flash-27B 가중치", "전체").length, 0);
  const archiveOnlyHits = searchArticles(complete.records, "Micius-Flash-27B 가중치", "전체");
  assert.ok(archiveOnlyHits.some((r) => r.id === "2026-12-02-1600-news-7"));

  // Multi-script & filter parity
  const queries = [
    ["Micius-Flash-27B 가중치", "전체"],
    ["크로스포인트", "전체"],
    ["DapuStor", "주요 뉴스"],
    ["HBM4", "전체"],
    ["MI355X", "전체"],
    ["TrendForce", "글로벌 시장조사"],
    ["Samsung", "Tech Blog"],
    ["中国", "전체"],
    ["KV Cache", "전체"],
  ];
  for (const [q, sec] of queries) {
    const got = searchArticles(complete.records, q, sec).map((r) => r.id);
    const exp = searchArticles(expectedHydrated, q, sec).map((r) => r.id);
    assert.deepEqual(got, exp, `Search mismatch for query="${q}", section="${sec}"`);
  }
});

test("adversarial manifest & shard integrity: rejects tampered same-count bytes, duplicate IDs, bad paths/hashes, partition violations, and cross-shard duplicates", async () => {
  const { manifest, shardBodies } = await loadRealShardFixtures();

  // 1) Manifest validation failures
  assert.throws(() => codec.validateSearchManifest({ ...manifest, totalCount: manifest.totalCount + 1 }), /totalCount mismatch/);
  assert.throws(() => codec.validateSearchManifest({ ...manifest, hot: { ...manifest.hot, file: "../evil.json" } }), /Invalid shard file path/);
  assert.throws(() => codec.validateSearchManifest({ ...manifest, hot: { ...manifest.hot, sha256: "not-a-sha" } }), /Invalid sha256/);
  assert.throws(() => codec.validateSearchManifest({
    ...manifest,
    coldShards: [manifest.coldShards[0], manifest.coldShards[0]],
    totalCount: manifest.hot.count + manifest.coldShards[0].count * 2,
  }), /Duplicate shardId/);

  // 2) Same row count with 1 title tampered -> MUST fail SHA-256 verification and NEVER mark complete
  client.resetPublicDataClientCaches();
  const targetCold = manifest.coldShards[0];
  const coldObj = JSON.parse(shardBodies.get(`/AINews/data/${targetCold.file}`));
  const tamperedTitleObj = structuredClone(coldObj);
  tamperedTitleObj.r[0][5] = `${tamperedTitleObj.r[0][5]} TAMPERED`;
  const tamperedTitleBody = JSON.stringify(tamperedTitleObj);
  assert.equal(tamperedTitleObj.r.length, targetCold.count);

  // Pre-seed Cache API with corrupt same-filename payload AND simulate a stale HTTP cache
  // that keeps serving corrupt bytes unless fetchFn receives { cache: "no-store" }!
  const coldFullUrl = `https://pages.invalid/AINews/data/${targetCold.file}`;
  const { cacheStore: healCache, storage: healStorage } = createMockCacheStorage([
    [coldFullUrl, new Response(tamperedTitleBody, { status: 200 })],
  ]);
  const healCalls = [];
  const staleHttpUnlessNoStoreFetch = async (url, init) => {
    healCalls.push({ url: String(url), cache: init?.cache });
    if (String(url).endsWith(targetCold.file) && init?.cache !== "no-store") {
      // Simulate stale browser HTTP cache returning corrupt bytes when no-store is omitted
      return new Response(tamperedTitleBody, { status: 200 });
    }
    const body = shardBodies.get(String(url));
    if (!body) return new Response("not found", { status: 404 });
    return new Response(body, { status: 200, headers: { "Content-Type": "application/json" } });
  };
  const healed = await client.loadTieredSearchIndex({
    basePath: "/AINews",
    fetchFn: staleHttpUnlessNoStoreFetch,
    cacheStorage: healStorage,
  });
  assert.equal(healed.failedShards.length, 0);
  assert.equal(healed.records.length, manifest.totalCount);
  const recoveryCall = healCalls.find((c) => c.url.endsWith(targetCold.file));
  assert.ok(recoveryCall, "Corrupt cached shard must trigger network refetch");
  assert.equal(recoveryCall.cache, "no-store", "Corrupt Cache API recovery must pass { cache: 'no-store' }");
  const healedCachedText = await healCache.get(coldFullUrl).text();
  assert.equal(sha256(healedCachedText), targetCold.sha256);

  // Concurrent newer manifest guard: stale coordinator catching a corrupt cache entry MUST NOT
  // delete a valid cache entry written by a newer active coordinator under the same URL!
  client.resetPublicDataClientCaches();
  const sharedCacheStore = new Map();
  let deleteCallsAfterNewerActive = 0;
  let newerBActive = false;
  let releaseStaleMatch;
  const staleMatchGate = new Promise((resolve) => { releaseStaleMatch = resolve; });
  let firstMatchIntercepted = false;

  const raceCacheStorage = {
    async open() {
      return {
        async match(url) {
          const full = new URL(url, "https://pages.invalid").href;
          if (!firstMatchIntercepted && full === coldFullUrl) {
            firstMatchIntercepted = true;
            await staleMatchGate;
            // Return corrupt bytes to the now-stale coordinator A
            return new Response(tamperedTitleBody, { status: 200 });
          }
          const hit = sharedCacheStore.get(full);
          return hit ? hit.clone() : undefined;
        },
        async put(url, res) {
          const full = new URL(url, "https://pages.invalid").href;
          sharedCacheStore.set(full, res.clone());
        },
        async keys() {
          return [...sharedCacheStore.keys()].map((u) => new Request(u));
        },
        async delete(req) {
          const u = typeof req === "string" ? new URL(req, "https://pages.invalid").href : req.url;
          if (newerBActive && u === coldFullUrl) {
            deleteCallsAfterNewerActive += 1;
          }
          return sharedCacheStore.delete(u);
        },
      };
    },
  };

  const manifestNewer = structuredClone(manifest);
  manifestNewer.manifestHash = "9999999999999999"; // newer deployment sharing the same cold shard filename
  const fetchCleanBase = async (url) => {
    const body = shardBodies.get(String(url));
    return body ? new Response(body, { status: 200 }) : new Response("404", { status: 404 });
  };
  const fetchNewerBase = async (url) => {
    if (String(url).endsWith("search/manifest.json")) {
      return new Response(JSON.stringify(manifestNewer), { status: 200 });
    }
    const body = shardBodies.get(String(url));
    return body ? new Response(body, { status: 200 }) : new Response("404", { status: 404 });
  };

  const staleCoordA = client.loadTieredSearchIndex({
    basePath: "/AINews",
    fetchFn: fetchCleanBase,
    cacheStorage: raceCacheStorage,
  });
  await new Promise((r) => setTimeout(r, 15));
  const newerCoordB = await client.loadTieredSearchIndex({
    basePath: "/AINews",
    fetchFn: fetchNewerBase,
    cacheStorage: raceCacheStorage,
  });
  assert.equal(newerCoordB.failedShards.length, 0);
  assert.ok(sharedCacheStore.has(coldFullUrl));
  newerBActive = true;
  releaseStaleMatch();
  await staleCoordA;
  assert.equal(deleteCallsAfterNewerActive, 0, "Stale coordinator must NOT call cache.delete on newer manifest's shard");
  assert.ok(sharedCacheStore.has(coldFullUrl), "Newer manifest's valid cached shard must remain intact");

  // If network ALSO serves tampered same-count bytes -> explicit partial-error, NEVER complete!
  client.resetPublicDataClientCaches();
  const phasesTampered = [];
  const networkTamperedFetch = async (url) => {
    if (String(url).endsWith(targetCold.file)) {
      return new Response(tamperedTitleBody, { status: 200 });
    }
    const body = shardBodies.get(String(url));
    return body ? new Response(body, { status: 200 }) : new Response("not found", { status: 404 });
  };
  const tamperedRes = await client.loadTieredSearchIndex({
    basePath: "/AINews",
    fetchFn: networkTamperedFetch,
    cacheStorage: null,
    onUpdate: (p) => phasesTampered.push(p.phase),
  });
  assert.equal(tamperedRes.failedShards.length, 1);
  assert.equal(tamperedRes.failedShards[0].shardId, targetCold.shardId);
  assert.ok(!phasesTampered.includes("complete"), "Tampered shard must never emit complete");
  assert.equal(phasesTampered.at(-1), "partial-error");

  // 3) Duplicate ID inside a shard (same row count!) -> rejected even if manifest sha256 matched the tampered shard
  const dupInsideObj = structuredClone(coldObj);
  dupInsideObj.r[1][9] = dupInsideObj.r[0][9]; // replace 2nd row id with 1st row id
  assert.throws(
    () => codec.decodeSearchShard(dupInsideObj, { expectedCount: targetCold.count, expectedShardId: targetCold.shardId }),
    /Duplicate record ID/,
  );

  // 4) Cross-shard duplicate ID (same row count, valid per-shard hashes, but merged unique count = totalCount - 1)
  //    MUST fail completeness check and NEVER report ready/complete!
  client.resetPublicDataClientCaches();
  const hotObj = JSON.parse(shardBodies.get(`/AINews/data/${manifest.hot.file}`));
  const hotFirstId = hotObj.r[0][9];
  const crossDupColdObj = structuredClone(coldObj);
  crossDupColdObj.r[0][9] = hotFirstId; // unique inside cold shard, but duplicates hot shard's first ID!
  const crossDupColdBody = JSON.stringify(crossDupColdObj);
  const crossDupSha = sha256(crossDupColdBody);
  const crossDupManifest = structuredClone(manifest);
  crossDupManifest.coldShards[0].sha256 = crossDupSha;

  const crossPhases = [];
  const crossDupFetch = async (url) => {
    if (String(url).endsWith("search/manifest.json")) {
      return new Response(JSON.stringify(crossDupManifest), { status: 200 });
    }
    if (String(url).endsWith(targetCold.file)) {
      return new Response(crossDupColdBody, { status: 200 });
    }
    const body = shardBodies.get(String(url));
    return body ? new Response(body, { status: 200 }) : new Response("not found", { status: 404 });
  };
  const crossRes = await client.loadTieredSearchIndex({
    basePath: "/AINews",
    fetchFn: crossDupFetch,
    cacheStorage: null,
    onUpdate: (p) => crossPhases.push(p.phase),
  });
  assert.equal(crossRes.failedShards.length, 0);
  assert.equal(crossRes.records.length, manifest.totalCount - 1);
  assert.ok(crossRes.integrityError, "Cross-shard duplicate must set integrityError");
  assert.ok(!crossPhases.includes("complete"), "Cross-shard duplicate must NEVER emit complete");
  assert.equal(crossPhases.at(-1), "partial-error");

  // 5) Partition violation (hot record placed into cold shard) -> rejected
  const wrongPartObj = structuredClone(coldObj);
  wrongPartObj.b[0][0] = manifest.latestBriefingId;
  assert.throws(
    () => codec.decodeSearchShard(wrongPartObj, {
      expectedCount: targetCold.count,
      expectedShardId: targetCold.shardId,
      expectedPartition: {
        kind: "cold",
        hotCutoffDateKst: manifest.hotCutoffDateKst,
        month: targetCold.month,
      },
    }),
    /violates cold partition/,
  );

  // 6) Invalid row types / out-of-bounds dict index -> rejected
  const badTypeObj = structuredClone(coldObj);
  badTypeObj.r[0][5] = 12345; // title not string
  assert.throws(() => codec.decodeSearchShard(badTypeObj), /Invalid packed search row field types/);
});

test("adversarial manifest race, cache write/eviction isolation, and old-manifest 404 deployment rollover retry", async () => {
  const { manifest, shardBodies } = await loadRealShardFixtures();

  // Build simulated deployment v2 manifest with rotated hot filename & manifestHash
  const manifestV2 = structuredClone(manifest);
  manifestV2.manifestHash = "ffffffffffffffff";
  const oldHotFile = manifest.hot.file;
  const newHotFile = "search/hot.ffffffffff.json";
  manifestV2.hot.file = newHotFile;

  const targetCold = manifest.coldShards[0];
  const oldColdFile = targetCold.file;
  const newColdFile = `search/${targetCold.shardId}.eeeeeeeeee.json`;
  manifestV2.coldShards[0].file = newColdFile;

  const bodiesV2 = new Map(shardBodies);
  bodiesV2.set("/AINews/data/search/manifest.json", JSON.stringify(manifestV2));
  bodiesV2.set(`/AINews/data/${newHotFile}`, shardBodies.get(`/AINews/data/${oldHotFile}`));
  bodiesV2.set(`/AINews/data/${newColdFile}`, shardBodies.get(`/AINews/data/${oldColdFile}`));
  // Old hashed cold file is gone (404) after deployment rollover
  bodiesV2.delete(`/AINews/data/${oldColdFile}`);

  // 1) Manifest race: Request A (manifest v1, delayed) resolves AFTER Request B (manifest v2).
  //    Request A MUST NOT write v1 hot shard into cache or evict v2 shards!
  client.resetPublicDataClientCaches();
  const { cacheStore, storage } = createMockCacheStorage();
  let releaseDelayedV1;
  const delayedV1Gate = new Promise((resolve) => { releaseDelayedV1 = resolve; });

  const fetchV1Delayed = async (url) => {
    if (String(url).endsWith(oldHotFile)) {
      await delayedV1Gate;
    }
    const body = shardBodies.get(String(url));
    return body ? new Response(body, { status: 200 }) : new Response("404", { status: 404 });
  };
  const fetchV2Fast = async (url) => {
    const body = bodiesV2.get(String(url));
    return body ? new Response(body, { status: 200 }) : new Response("404", { status: 404 });
  };

  const reqA = client.loadTieredSearchIndex({
    basePath: "/AINews",
    fetchFn: fetchV1Delayed,
    cacheStorage: storage,
  });
  // Yield so reqA fetches manifest v1 and pauses on oldHotFile
  await new Promise((r) => setTimeout(r, 15));
  const reqB = await client.loadTieredSearchIndex({
    basePath: "/AINews",
    fetchFn: fetchV2Fast,
    cacheStorage: storage,
  });
  assert.equal(reqB.failedShards.length, 0);
  assert.equal(reqB.manifest.manifestHash, manifestV2.manifestHash);
  assert.ok(cacheStore.has(`https://pages.invalid/AINews/data/${newHotFile}`));

  // Release delayed reqA -> must NOT evict v2's newHotFile or write v1's oldHotFile
  releaseDelayedV1();
  const resA = await reqA;
  assert.equal(resA.records.length, 0);
  assert.ok(cacheStore.has(`https://pages.invalid/AINews/data/${newHotFile}`), "Stale load must not evict active manifest cache");
  assert.ok(!cacheStore.has(`https://pages.invalid/AINews/data/${oldHotFile}`), "Stale load must not write stale shard into cache");

  // 2) Old-manifest 404 deployment rollover on retry:
  //    Initial load hits 503 on v1 cold shard -> deployment rolls over to v2 (old cold returns 404) ->
  //    retry automatically reloads manifest v2 and succeeds with all 2,641 records!
  client.resetPublicDataClientCaches();
  const { storage: rolloverStorage } = createMockCacheStorage();
  let deployedV2 = false;
  const rolloverFetch = async (url) => {
    if (!deployedV2) {
      if (String(url).endsWith(oldColdFile)) {
        return new Response('{"error":"503"}', { status: 503 });
      }
      const b = shardBodies.get(String(url));
      return b ? new Response(b, { status: 200 }) : new Response("404", { status: 404 });
    }
    const b = bodiesV2.get(String(url));
    return b ? new Response(b, { status: 200 }) : new Response("404", { status: 404 });
  };

  const partial = await client.loadTieredSearchIndex({
    basePath: "/AINews",
    fetchFn: rolloverFetch,
    cacheStorage: rolloverStorage,
  });
  assert.equal(partial.failedShards.length, 1);
  assert.equal(partial.records.length, manifest.totalCount - targetCold.count);

  // Deployment rolls over before user clicks Retry
  deployedV2 = true;
  const recovered = await client.loadTieredSearchIndex({
    basePath: "/AINews",
    fetchFn: rolloverFetch,
    cacheStorage: rolloverStorage,
    existingManifest: partial.manifest,
    existingGroups: partial.groups,
    retryOnlyShards: partial.failedShards,
  });
  assert.equal(recovered.failedShards.length, 0);
  assert.equal(recovered.manifest.manifestHash, manifestV2.manifestHash);
  assert.equal(recovered.records.length, manifestV2.totalCount);
});

test("useBriefingLoader increments requestSeqRef before cached briefing early return", async () => {
  const src = await readFile(path.join(root, "hooks/use-briefing-loader.ts"), "utf8");
  const seqIdx = src.indexOf("const seq = ++requestSeqRef.current;");
  const cacheIdx = src.indexOf("const cached = getCachedBriefing(id);");
  assert.ok(seqIdx > 0 && cacheIdx > 0, "Expected sequence counter and cache lookup in useBriefingLoader");
  assert.ok(seqIdx < cacheIdx, "requestSeqRef must increment before checking getCachedBriefing(id) to prevent stale in-flight overwrites");
});

test("isolated optional search URL query sync helper parses and serializes safely", () => {
  assert.deepEqual(urlSync.parseSearchUrlParams("?q=HBM4&section=%EC%A3%BC%EC%9A%94+%EB%89%B4%EC%8A%A4"), {
    query: "HBM4",
    section: "주요 뉴스",
  });
  assert.deepEqual(urlSync.parseSearchUrlParams("?q=test&section=invalid"), {
    query: "test",
    section: "전체",
  });
  assert.equal(
    urlSync.buildSearchUrl("/AINews", { query: "  HBM4 ", section: "전체" }),
    "/AINews/search/?q=HBM4",
  );
  assert.equal(
    urlSync.buildSearchUrl("/AINews", { query: "", section: "전체" }),
    "/AINews/search/",
  );
});
