#!/usr/bin/env node
/**
 * Deterministically generate split public data and compact search index from
 * untouched data/briefings.ts + data/github-snapshots/*.json.
 *
 * Adding a single snapshot JSON under data/github-snapshots/ automatically
 * updates:
 *   - data/generated/home-bootstrap.json   (latest briefing + full manifest)
 *   - data/generated/search-bootstrap.json (totalCount + initial 40 records)
 *   - public/data/months/YYYY-MM.json      (monthly lazy-load briefing bundles)
 *   - public/data/search-index.json        (compact full search index)
 */

import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import {
  publicBriefingProjectionPlugin,
  sanitizePublicWindowText,
} from "../lib/public-briefing-projection.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const INITIAL_SEARCH_COUNT = 40;

async function main() {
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
    const [{ briefings }, { buildCompactSearchIndex }, { getLatestBriefing, getPublicItemCount }] =
      await Promise.all([
        vite.ssrLoadModule("/data/combined-briefings.ts"),
        vite.ssrLoadModule("/lib/search-index.ts"),
        vite.ssrLoadModule("/lib/briefing-selectors.ts"),
      ]);

    const sanitizedBriefings = briefings.map((briefing) => ({
      ...briefing,
      window: sanitizePublicWindowText(briefing.window),
    }));

    const latestBriefing = getLatestBriefing(sanitizedBriefings);
    const manifest = sanitizedBriefings.map((briefing) => ({
      id: briefing.id,
      date: briefing.date,
      ...(briefing.dateLabel ? { dateLabel: briefing.dateLabel } : {}),
      weekday: briefing.weekday,
      time: briefing.time,
      status: briefing.status,
      publicItemCount: getPublicItemCount(briefing),
      month: briefing.id.slice(0, 7),
    }));

    const byMonth = new Map();
    for (const briefing of sanitizedBriefings) {
      const month = briefing.id.slice(0, 7);
      if (!byMonth.has(month)) byMonth.set(month, {});
      byMonth.get(month)[briefing.id] = briefing;
    }

    const compactSearchRecords = buildCompactSearchIndex(sanitizedBriefings);
    const searchBootstrap = {
      totalCount: compactSearchRecords.length,
      initialRecords: compactSearchRecords.slice(0, INITIAL_SEARCH_COUNT),
    };

    const generatedDir = path.join(root, "data/generated");
    const publicDataDir = path.join(root, "public/data");
    const monthsDir = path.join(publicDataDir, "months");

    await rm(generatedDir, { recursive: true, force: true });
    await rm(publicDataDir, { recursive: true, force: true });
    await mkdir(generatedDir, { recursive: true });
    await mkdir(monthsDir, { recursive: true });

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
      path.join(publicDataDir, "search-index.json"),
      JSON.stringify(compactSearchRecords),
      "utf8",
    );

    const months = [...byMonth.keys()].sort();
    for (const month of months) {
      await writeFile(
        path.join(monthsDir, `${month}.json`),
        JSON.stringify(byMonth.get(month)),
        "utf8",
      );
    }

    console.log(
      JSON.stringify({
        ok: true,
        briefings: sanitizedBriefings.length,
        latestBriefingId: latestBriefing.id,
        months: months.length,
        searchRecords: compactSearchRecords.length,
        initialSearchRecords: searchBootstrap.initialRecords.length,
      }),
    );
  } finally {
    await vite.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
