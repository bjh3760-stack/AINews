#!/usr/bin/env node
/**
 * Deterministically generate split public data, versioned 30-day hot + monthly cold
 * dictionary-packed search shards, content-hashed monthly briefing bundles, and
 * backwards-compatible compact search-index.json from untouched data/briefings.ts
 * + data/github-snapshots/*.json.
 *
 * Supports --check-fresh to fail closed if:
 *   1) Any transitive source dependency (data, snapshots, tagger, selectors, display
 *      constants, projection, codec, generator) has changed since generation, OR
 *   2) Any generated output file under data/generated/ or public/data/ is missing,
 *      extra/unexpected, or fails its exact SHA-256 hash check.
 */

import { createHash } from "node:crypto";
import { access, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import {
  publicBriefingProjectionPlugin,
  sanitizePublicWindowText,
} from "../lib/public-briefing-projection.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const INITIAL_SEARCH_COUNT = 40;
const FINGERPRINT_FILE = "data/generated/.source-fingerprint.json";

const sha256 = (input) => createHash("sha256").update(input).digest("hex");

const IMPORT_SPECIFIER_RE =
  /(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g;

const ENTRY_SOURCE_ROOTS = [
  "scripts/generate-public-data.mjs",
  "data/combined-briefings.ts",
  "lib/public-briefing-projection.mjs",
  "lib/search-index.ts",
  "lib/briefing-selectors.ts",
  "lib/search-codec.ts",
];

async function resolveLocalImport(fromRelPath, specifier) {
  let baseTarget;
  if (specifier.startsWith("@/")) {
    baseTarget = path.join(root, specifier.slice(2));
  } else if (specifier.startsWith("./") || specifier.startsWith("../")) {
    baseTarget = path.resolve(path.dirname(path.join(root, fromRelPath)), specifier);
  } else {
    return null;
  }

  const candidates = [
    baseTarget,
    `${baseTarget}.ts`,
    `${baseTarget}.tsx`,
    `${baseTarget}.mjs`,
    `${baseTarget}.js`,
    `${baseTarget}.json`,
    path.join(baseTarget, "index.ts"),
    path.join(baseTarget, "index.mjs"),
    path.join(baseTarget, "index.js"),
  ];
  for (const candidate of candidates) {
    try {
      await access(candidate);
      const rel = path.relative(root, candidate).split(path.sep).join("/");
      if (!rel.startsWith("..") && !rel.startsWith("node_modules/")) {
        return rel;
      }
    } catch {
      // Try next extension
    }
  }
  return null;
}

async function collectTransitiveSourceFiles() {
  const visited = new Set();
  const queue = [...ENTRY_SOURCE_ROOTS];

  while (queue.length > 0) {
    const rel = queue.shift();
    if (!rel || visited.has(rel)) continue;
    visited.add(rel);

    if (!/\.(?:ts|tsx|mjs|js)$/.test(rel)) continue;
    const text = await readFile(path.join(root, rel), "utf8");
    IMPORT_SPECIFIER_RE.lastIndex = 0;
    let match;
    while ((match = IMPORT_SPECIFIER_RE.exec(text)) !== null) {
      const spec = match[1] || match[2];
      if (!spec) continue;
      const resolved = await resolveLocalImport(rel, spec);
      if (resolved && !visited.has(resolved)) {
        queue.push(resolved);
      }
    }
  }

  const snapsDir = path.join(root, "data/github-snapshots");
  const snapNames = (await readdir(snapsDir))
    .filter((name) => name.endsWith(".json"))
    .sort();
  for (const name of snapNames) {
    visited.add(`data/github-snapshots/${name}`);
  }

  return {
    files: [...visited].sort(),
    snapshotCount: snapNames.length,
  };
}

async function computeSourceFingerprint() {
  const { files, snapshotCount } = await collectTransitiveSourceFiles();
  const hasher = createHash("sha256");
  for (const rel of files) {
    const content = await readFile(path.join(root, rel));
    hasher.update(`${rel}:${sha256(content)}\n`);
  }
  return {
    sourceSha256: hasher.digest("hex"),
    snapshotCount,
    watchedFiles: files,
  };
}

async function listFilesRecursive(relDir, excludeRel = new Set()) {
  const absDir = path.join(root, relDir);
  const out = [];
  async function walk(curAbs) {
    let entries;
    try {
      entries = await readdir(curAbs, { withFileTypes: true });
    } catch {
      return;
    }
    for (const ent of entries) {
      const childAbs = path.join(curAbs, ent.name);
      const childRel = path.relative(root, childAbs).split(path.sep).join("/");
      if (ent.isDirectory()) {
        await walk(childAbs);
      } else if (ent.isFile() && !excludeRel.has(childRel)) {
        out.push(childRel);
      }
    }
  }
  await walk(absDir);
  return out.sort();
}

async function computeGeneratedOutputHashes() {
  const exclude = new Set([FINGERPRINT_FILE]);
  const files = [
    ...(await listFilesRecursive("data/generated", exclude)),
    ...(await listFilesRecursive("public/data", exclude)),
  ].sort();
  const outputs = {};
  for (const rel of files) {
    const content = await readFile(path.join(root, rel));
    outputs[rel] = sha256(content);
  }
  return outputs;
}

async function verifyFresh() {
  const fpPath = path.join(root, FINGERPRINT_FILE);
  let recorded;
  try {
    recorded = JSON.parse(await readFile(fpPath, "utf8"));
  } catch {
    console.error(JSON.stringify({ ok: false, reason: "MISSING_FINGERPRINT" }));
    process.exitCode = 1;
    return;
  }

  const current = await computeSourceFingerprint();
  if (recorded.sourceSha256 !== current.sourceSha256) {
    console.error(
      JSON.stringify({
        ok: false,
        reason: "STALE_GENERATED_DATA",
        expected: current.sourceSha256,
        actual: recorded.sourceSha256,
      }),
    );
    process.exitCode = 1;
    return;
  }

  if (!recorded.outputs || typeof recorded.outputs !== "object") {
    console.error(JSON.stringify({ ok: false, reason: "MISSING_OUTPUT_HASH_MANIFEST" }));
    process.exitCode = 1;
    return;
  }

  const expectedOutputs = recorded.outputs;
  const actualOutputs = await computeGeneratedOutputHashes();
  const expectedKeys = Object.keys(expectedOutputs).sort();
  const actualKeys = Object.keys(actualOutputs).sort();

  for (const rel of expectedKeys) {
    if (!(rel in actualOutputs)) {
      console.error(JSON.stringify({ ok: false, reason: "MISSING_GENERATED_OUTPUT", file: rel }));
      process.exitCode = 1;
      return;
    }
    if (actualOutputs[rel] !== expectedOutputs[rel]) {
      console.error(
        JSON.stringify({
          ok: false,
          reason: "OUTPUT_HASH_MISMATCH",
          file: rel,
          expected: expectedOutputs[rel],
          actual: actualOutputs[rel],
        }),
      );
      process.exitCode = 1;
      return;
    }
  }

  for (const rel of actualKeys) {
    if (!(rel in expectedOutputs)) {
      console.error(JSON.stringify({ ok: false, reason: "UNEXPECTED_GENERATED_OUTPUT", file: rel }));
      process.exitCode = 1;
      return;
    }
  }

  console.log(
    JSON.stringify({
      ok: true,
      fresh: true,
      sourceSha256: current.sourceSha256,
      watchedFilesCount: current.watchedFiles.length,
      watchedFiles: current.watchedFiles,
      verifiedOutputsCount: expectedKeys.length,
      briefings: recorded.briefings,
      searchRecords: recorded.searchRecords,
      months: recorded.months?.length ?? 0,
      searchShards: recorded.searchShardFiles?.length ?? 0,
    }),
  );
}

async function generateAll() {
  const sourceFp = await computeSourceFingerprint();
  const vite = await createServer({
    appType: "custom",
    configFile: false,
    root,
    resolve: { alias: { "@": root } },
    plugins: [publicBriefingProjectionPlugin()],
    server: { middlewareMode: true, hmr: false },
    logLevel: "error",
  });

  try {
    const [
      { briefings },
      { buildCompactSearchIndex },
      { getLatestBriefing, getPublicItemCount },
      { encodeSearchShard, partitionSearchRecords, HOT_SEARCH_WINDOW_DAYS, SEARCH_SHARD_FORMAT_VERSION },
    ] = await Promise.all([
      vite.ssrLoadModule("/data/combined-briefings.ts"),
      vite.ssrLoadModule("/lib/search-index.ts"),
      vite.ssrLoadModule("/lib/briefing-selectors.ts"),
      vite.ssrLoadModule("/lib/search-codec.ts"),
    ]);

    const sanitizedBriefings = briefings.map((briefing) => ({
      ...briefing,
      window: sanitizePublicWindowText(briefing.window),
    }));

    const latestBriefing = getLatestBriefing(sanitizedBriefings);

    const byMonth = new Map();
    for (const briefing of sanitizedBriefings) {
      const month = briefing.id.slice(0, 7);
      if (!byMonth.has(month)) byMonth.set(month, {});
      byMonth.get(month)[briefing.id] = briefing;
    }

    const generatedDir = path.join(root, "data/generated");
    const publicDataDir = path.join(root, "public/data");
    const monthsDir = path.join(publicDataDir, "months");
    const searchDir = path.join(publicDataDir, "search");

    await rm(generatedDir, { recursive: true, force: true });
    await rm(publicDataDir, { recursive: true, force: true });
    await mkdir(generatedDir, { recursive: true });
    await mkdir(monthsDir, { recursive: true });
    await mkdir(searchDir, { recursive: true });

    const months = [...byMonth.keys()].sort();
    const monthHashedFileMap = new Map();
    const hashedMonthFiles = [];
    for (const month of months) {
      const raw = JSON.stringify(byMonth.get(month));
      const hash10 = sha256(raw).slice(0, 10);
      const hashedRel = `months/${month}.${hash10}.json`;
      monthHashedFileMap.set(month, hashedRel);
      hashedMonthFiles.push(hashedRel);
      await writeFile(path.join(monthsDir, `${month}.json`), raw, "utf8");
      await writeFile(path.join(monthsDir, `${month}.${hash10}.json`), raw, "utf8");
    }

    const manifest = sanitizedBriefings.map((briefing) => {
      const month = briefing.id.slice(0, 7);
      return {
        id: briefing.id,
        date: briefing.date,
        ...(briefing.dateLabel ? { dateLabel: briefing.dateLabel } : {}),
        weekday: briefing.weekday,
        time: briefing.time,
        status: briefing.status,
        publicItemCount: getPublicItemCount(briefing),
        month,
        monthFile: monthHashedFileMap.get(month),
      };
    });

    const compactSearchRecords = buildCompactSearchIndex(sanitizedBriefings);
    const searchBootstrap = {
      totalCount: compactSearchRecords.length,
      initialRecords: compactSearchRecords.slice(0, INITIAL_SEARCH_COUNT),
    };

    const { hotCutoffDateKst, hotRecords, coldByMonth } = partitionSearchRecords(
      compactSearchRecords,
      latestBriefing.id,
      HOT_SEARCH_WINDOW_DAYS,
    );

    const hotPacked = JSON.stringify(encodeSearchShard("hot", hotRecords));
    const hotSha = sha256(hotPacked);
    const hotFile = `search/hot.${hotSha.slice(0, 10)}.json`;
    await writeFile(path.join(publicDataDir, hotFile), hotPacked, "utf8");

    const coldMonthsDesc = [...coldByMonth.keys()].sort((a, b) => b.localeCompare(a));
    const coldShards = [];
    for (const month of coldMonthsDesc) {
      const records = coldByMonth.get(month);
      const shardId = `cold-${month}`;
      const packed = JSON.stringify(encodeSearchShard(shardId, records));
      const shardSha = sha256(packed);
      const file = `search/${shardId}.${shardSha.slice(0, 10)}.json`;
      await writeFile(path.join(publicDataDir, file), packed, "utf8");
      coldShards.push({
        shardId,
        month,
        file,
        sha256: shardSha,
        count: records.length,
      });
    }

    const manifestPayloadBase = {
      version: SEARCH_SHARD_FORMAT_VERSION,
      latestBriefingId: latestBriefing.id,
      hotCutoffDateKst,
      hotWindowDays: HOT_SEARCH_WINDOW_DAYS,
      totalCount: compactSearchRecords.length,
      hot: {
        shardId: "hot",
        file: hotFile,
        sha256: hotSha,
        count: hotRecords.length,
      },
      coldShards,
    };
    const manifestHash = sha256(JSON.stringify(manifestPayloadBase)).slice(0, 16);
    const searchManifest = {
      ...manifestPayloadBase,
      manifestHash,
    };

    await writeFile(
      path.join(generatedDir, "home-bootstrap.json"),
      JSON.stringify({ latestBriefing, manifest }),
      "utf8",
    );
    await writeFile(
      path.join(generatedDir, "search-bootstrap.json"),
      JSON.stringify(searchBootstrap),
      "utf8",
    );
    await writeFile(
      path.join(publicDataDir, "manifest.json"),
      JSON.stringify(manifest),
      "utf8",
    );
    await writeFile(
      path.join(searchDir, "manifest.json"),
      JSON.stringify(searchManifest),
      "utf8",
    );
    await writeFile(
      path.join(publicDataDir, "search-index.json"),
      JSON.stringify(compactSearchRecords),
      "utf8",
    );

    const searchShardFiles = [hotFile, ...coldShards.map((s) => s.file)];
    const outputs = await computeGeneratedOutputHashes();

    await writeFile(
      path.join(root, FINGERPRINT_FILE),
      JSON.stringify({
        ...sourceFp,
        briefings: sanitizedBriefings.length,
        latestBriefingId: latestBriefing.id,
        searchRecords: compactSearchRecords.length,
        months,
        hashedMonthFiles,
        searchShardFiles,
        searchManifestHash: manifestHash,
        outputs,
      }),
      "utf8",
    );

    console.log(
      JSON.stringify({
        ok: true,
        briefings: sanitizedBriefings.length,
        latestBriefingId: latestBriefing.id,
        months: months.length,
        searchRecords: compactSearchRecords.length,
        initialSearchRecords: searchBootstrap.initialRecords.length,
        hotCutoffDateKst,
        hotSearchRecords: hotRecords.length,
        coldShardCount: coldShards.length,
        searchManifestHash: manifestHash,
        watchedFilesCount: sourceFp.watchedFiles.length,
        outputsCount: Object.keys(outputs).length,
      }),
    );
  } finally {
    await vite.close();
  }
}

async function main() {
  if (process.argv.includes("--check-fresh")) {
    await verifyFresh();
    return;
  }
  await generateAll();
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
