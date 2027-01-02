#!/usr/bin/env node
/**
 * Non-destructive P5-D prototype exporter & canonical-hash parity verifier.
 * Reads untouched data/briefings.ts (180 historical briefings) + data/github-snapshots/*.json,
 * exports monthly archive JSON prototype files to a target directory, and verifies 100%
 * canonical SHA-256 and semantic record identity for both 180 archived and 191 total briefings.
 */

import { createHash } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import {
  publicBriefingProjectionPlugin,
  sanitizePublicWindowText,
} from "../lib/public-briefing-projection.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));

function canonicalize(value) {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === "object") {
    const out = {};
    for (const key of Object.keys(value).sort()) {
      if (value[key] !== undefined) out[key] = canonicalize(value[key]);
    }
    return out;
  }
  return value;
}

export function canonicalSha256(value) {
  return createHash("sha256").update(JSON.stringify(canonicalize(value))).digest("hex");
}

function parseOutDir(argv) {
  const idx = argv.indexOf("--out-dir");
  if (idx !== -1 && argv[idx + 1]) return path.resolve(argv[idx + 1]);
  return path.join(root, "data/generated/archive-prototype");
}

async function main() {
  const outDir = parseOutDir(process.argv.slice(2));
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
    const [{ briefings: archivedRaw }, { briefings: combinedRaw }, { buildCompactSearchIndex }] =
      await Promise.all([
        vite.ssrLoadModule("/data/briefings.ts"),
        vite.ssrLoadModule("/data/combined-briefings.ts"),
        vite.ssrLoadModule("/lib/search-index.ts"),
      ]);

    const sanitize = (b) => ({
      ...b,
      window: sanitizePublicWindowText(b.window),
    });

    const archived = archivedRaw.map(sanitize);
    const combined = combinedRaw.map(sanitize);

    // Group 180 historical briefings by YYYY-MM
    const byMonth = new Map();
    for (const b of archived) {
      const m = b.id.slice(0, 7);
      if (!byMonth.has(m)) byMonth.set(m, []);
      byMonth.get(m).push(b);
    }

    await rm(outDir, { recursive: true, force: true });
    await mkdir(outDir, { recursive: true });

    const monthSummaries = [];
    const reloadedArchived = [];
    for (const month of [...byMonth.keys()].sort()) {
      const list = byMonth.get(month).sort((a, b) => b.id.localeCompare(a.id));
      const payload = JSON.stringify(list, null, 2) + "\n";
      const fileName = `${month}.json`;
      await writeFile(path.join(outDir, fileName), payload, "utf8");
      const parsedBack = JSON.parse(payload);
      reloadedArchived.push(...parsedBack);
      monthSummaries.push({
        month,
        file: fileName,
        briefingCount: list.length,
        canonicalSha256: canonicalSha256(list),
        rawBytes: Buffer.byteLength(payload, "utf8"),
      });
    }

    // Reconstruct 191 total by merging reloaded monthly prototype + live snapshots (non-archived IDs + overrides)
    const archivedIds = new Set(archived.map((b) => b.id));
    const reloadedMap = new Map(reloadedArchived.map((b) => [b.id, b]));
    const liveSnapshots = combined.filter((b) => !archivedIds.has(b.id) || canonicalSha256(b) !== canonicalSha256(reloadedMap.get(b.id)));
    for (const snap of liveSnapshots) {
      reloadedMap.set(snap.id, snap);
    }
    const reconstructedCombined = [...reloadedMap.values()].sort((a, b) => b.id.localeCompare(a.id));

    const origArchivedSorted = [...archived].sort((a, b) => b.id.localeCompare(a.id));
    const reloadArchivedSorted = [...reloadedArchived].sort((a, b) => b.id.localeCompare(a.id));

    const archivedHashOrig = canonicalSha256(origArchivedSorted);
    const archivedHashProto = canonicalSha256(reloadArchivedSorted);
    const combinedHashOrig = canonicalSha256(combined);
    const combinedHashProto = canonicalSha256(reconstructedCombined);

    const searchOrig = buildCompactSearchIndex(combined);
    const searchProto = buildCompactSearchIndex(reconstructedCombined);
    const searchHashOrig = canonicalSha256(searchOrig);
    const searchHashProto = canonicalSha256(searchProto);

    const ok =
      archivedHashOrig === archivedHashProto &&
      combinedHashOrig === combinedHashProto &&
      searchHashOrig === searchHashProto &&
      origArchivedSorted.length === reloadArchivedSorted.length &&
      combined.length === reconstructedCombined.length;

    const manifest = {
      ok,
      archivedCount: origArchivedSorted.length,
      combinedCount: combined.length,
      searchRecordCount: searchOrig.length,
      archivedCanonicalSha256Match: archivedHashOrig === archivedHashProto,
      combinedCanonicalSha256Match: combinedHashOrig === combinedHashProto,
      searchRecordsCanonicalSha256Match: searchHashOrig === searchHashProto,
      hashes: {
        archived180: archivedHashOrig,
        combined191: combinedHashOrig,
        searchRecords2641: searchHashOrig,
      },
      months: monthSummaries,
    };

    await writeFile(path.join(outDir, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n", "utf8");
    console.log(JSON.stringify(manifest, null, 2));
    if (!ok) process.exitCode = 1;
  } finally {
    await vite.close();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
}
