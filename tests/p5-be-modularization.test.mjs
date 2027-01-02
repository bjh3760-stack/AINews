import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import * as barrel from "../lib/public-snapshot-policy.mjs";
import * as legacyManifest from "../lib/policy/legacy-manifest.mjs";
import * as pathGuard from "../lib/policy/path-dist-guard.mjs";
import * as snapshotValidator from "../lib/policy/snapshot-validator.mjs";

const execFileAsync = promisify(execFile);
const root = fileURLToPath(new URL("..", import.meta.url));

test("public-snapshot-policy barrel preserves all modular sub-module exports identically", () => {
  for (const [key, val] of Object.entries(legacyManifest)) {
    assert.strictEqual(barrel[key], val, `Missing or mismatched legacy-manifest export: ${key}`);
  }
  for (const [key, val] of Object.entries(snapshotValidator)) {
    assert.strictEqual(barrel[key], val, `Missing or mismatched snapshot-validator export: ${key}`);
  }
  for (const [key, val] of Object.entries(pathGuard)) {
    assert.strictEqual(barrel[key], val, `Missing or mismatched path-dist-guard export: ${key}`);
  }
});

test("ArchiveRail uses single SVG symbol sprite without repeating inline icon geometry", async () => {
  const src = await readFile(path.join(root, "components/archive-rail.tsx"), "utf8");
  assert.match(src, /<symbol id="archive-icon-calendar"/);
  assert.match(src, /<symbol id="archive-icon-clock"/);
  assert.match(src, /<use href="#archive-icon-calendar"/);
  assert.match(src, /<use href="#archive-icon-clock"/);
  assert.doesNotMatch(src, /CalendarDays|Clock3/);
});

test("app/layout.tsx has no residual development preview metadata", async () => {
  const layout = await readFile(path.join(root, "app/layout.tsx"), "utf8");
  assert.doesNotMatch(layout, /codex-preview/);
});

test("generate-public-data --check-fresh verifies transitive source deps and exact SHA-256 of every generated output (fail-closed on missing, tampered, or stale)", async () => {
  const scriptPath = path.join(root, "scripts/generate-public-data.mjs");
  const { stdout } = await execFileAsync(process.execPath, [scriptPath, "--check-fresh"], { cwd: root });
  const okJson = JSON.parse(stdout);
  assert.equal(okJson.ok, true);
  assert.equal(okJson.fresh, true);
  assert.ok(okJson.briefings >= 191);
  assert.ok(okJson.verifiedOutputsCount >= 10);

  // Verify transitive dependencies are tracked in the fingerprint closure
  for (const requiredDep of [
    "lib/article-tags.ts",
    "lib/search-client.ts",
    "lib/briefing-selectors.ts",
    "lib/public-display-constants.mjs",
    "lib/source-display.ts",
    "data/briefings.ts",
  ]) {
    assert.ok(
      okJson.watchedFiles.includes(requiredDep),
      `Missing transitive dependency in source fingerprint: ${requiredDep}`,
    );
  }

  // 1) Missing fingerprint -> fail closed
  const fpPath = path.join(root, "data/generated/.source-fingerprint.json");
  const fpBackup = await readFile(fpPath, "utf8");
  try {
    await rm(fpPath);
    await assert.rejects(
      execFileAsync(process.execPath, [scriptPath, "--check-fresh"], { cwd: root }),
      (err) => err.code === 1 && String(err.stderr).includes("MISSING_FINGERPRINT"),
    );
  } finally {
    await writeFile(fpPath, fpBackup, "utf8");
  }

  // 2) Tampered generated output (public/data/search-index.json -> "[]") -> fail closed
  const searchIndexPath = path.join(root, "public/data/search-index.json");
  const searchIndexBackup = await readFile(searchIndexPath);
  try {
    await writeFile(searchIndexPath, "[]", "utf8");
    await assert.rejects(
      execFileAsync(process.execPath, [scriptPath, "--check-fresh"], { cwd: root }),
      (err) => err.code === 1 && String(err.stderr).includes("OUTPUT_HASH_MISMATCH"),
    );
  } finally {
    await writeFile(searchIndexPath, searchIndexBackup);
  }

  // 3) Missing generated output -> fail closed
  try {
    await rm(searchIndexPath);
    await assert.rejects(
      execFileAsync(process.execPath, [scriptPath, "--check-fresh"], { cwd: root }),
      (err) => err.code === 1 && String(err.stderr).includes("MISSING_GENERATED_OUTPUT"),
    );
  } finally {
    await writeFile(searchIndexPath, searchIndexBackup);
  }

  // 4) Modified transitive source dependency (lib/article-tags.ts) -> fail closed
  const tagsPath = path.join(root, "lib/article-tags.ts");
  const tagsBackup = await readFile(tagsPath, "utf8");
  try {
    await writeFile(tagsPath, `${tagsBackup}\n// tamper-check\n`, "utf8");
    await assert.rejects(
      execFileAsync(process.execPath, [scriptPath, "--check-fresh"], { cwd: root }),
      (err) => err.code === 1 && String(err.stderr).includes("STALE_GENERATED_DATA"),
    );
  } finally {
    await writeFile(tagsPath, tagsBackup, "utf8");
  }

  // Confirm restored workspace passes cleanly again
  const { stdout: finalOut } = await execFileAsync(process.execPath, [scriptPath, "--check-fresh"], { cwd: root });
  assert.equal(JSON.parse(finalOut).fresh, true);
});
