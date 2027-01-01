#!/usr/bin/env node
/**
 * Fail-closed validator for public AINews snapshots, changed/tree paths,
 * and built GitHub Pages artifacts.
 */

import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import {
  sha256Hex,
  validateBuiltPagesDir,
  validatePublicPaths,
  validatePublicSnapshot,
} from "../lib/public-snapshot-policy.mjs";

function parseArgs(argv) {
  const args = {
    snapshotsDir: "data/github-snapshots",
    strictFiles: new Set(),
    changedFilesFile: null,
    requireChangedFiles: false,
    treeJson: null,
    pathMode: "strict",
    distDir: null,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    const next = argv[i + 1];
    if (flag === "--snapshots-dir") {
      if (!next) throw new Error("--snapshots-dir requires a value");
      args.snapshotsDir = next;
      i += 1;
    } else if (flag === "--strict-files") {
      if (!next) throw new Error("--strict-files requires a value");
      for (const item of next.split(",").map((s) => s.trim()).filter(Boolean)) {
        args.strictFiles.add(item);
      }
      i += 1;
    } else if (flag === "--changed-files-file") {
      if (!next) throw new Error("--changed-files-file requires a value");
      args.changedFilesFile = next;
      i += 1;
    } else if (flag === "--require-changed-files") {
      args.requireChangedFiles = true;
    } else if (flag === "--tree-json") {
      if (!next) throw new Error("--tree-json requires a value");
      args.treeJson = next;
      i += 1;
    } else if (flag === "--path-mode") {
      if (!next || !["strict", "transition"].includes(next)) {
        throw new Error("--path-mode must be strict or transition");
      }
      args.pathMode = next;
      i += 1;
    } else if (flag === "--dist-dir") {
      if (!next) throw new Error("--dist-dir requires a value");
      args.distDir = next;
      i += 1;
    } else {
      throw new Error(`Unknown CLI argument: ${flag}`);
    }
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const allErrors = [];
  const allLegacyExceptions = [];

  // 1. Fail-closed changed-files path validation (strict allowlist + auto-strict changed snapshots)
  let changedPathReport = null;
  if (args.changedFilesFile) {
    let lines;
    try {
      lines = (await readFile(args.changedFilesFile, "utf8"))
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
    } catch (error) {
      allErrors.push({
        scope: "changed-paths",
        code: "CHANGED_FILES_UNREADABLE",
        path: args.changedFilesFile,
        detail: error.message,
      });
      lines = [];
    }
    if (args.requireChangedFiles && lines.length === 0) {
      allErrors.push({
        scope: "changed-paths",
        code: "EMPTY_CHANGED_FILES_LIST",
        path: args.changedFilesFile,
        detail: "Changed files list is empty while --require-changed-files is enforced",
      });
    }
    changedPathReport = validatePublicPaths(lines, { mode: "strict" });
    for (const err of changedPathReport.errors) allErrors.push({ scope: "changed-paths", ...err });
    for (const line of lines) {
      if (/^data\/github-snapshots\/[^/]+\.json$/.test(line)) {
        args.strictFiles.add(line);
      }
    }
  } else if (args.requireChangedFiles) {
    allErrors.push({
      scope: "changed-paths",
      code: "MISSING_CHANGED_FILES_ARG",
      path: "$",
      detail: "--require-changed-files requires --changed-files-file",
    });
  }

  // 2. Fail-closed snapshot validation (SHA-256 manifest gates legacy exception; all others strict)
  const snapshotDirPath = path.resolve(args.snapshotsDir);
  let entries = [];
  try {
    entries = (await readdir(snapshotDirPath))
      .filter((name) => name.endsWith(".json"))
      .sort();
  } catch (error) {
    allErrors.push({
      scope: "snapshots",
      code: "SNAPSHOTS_DIR_UNREADABLE",
      path: snapshotDirPath,
      detail: error.message,
    });
  }

  if (entries.length === 0) {
    allErrors.push({
      scope: "snapshots",
      code: "NO_SNAPSHOTS_FOUND",
      path: snapshotDirPath,
      detail: "Zero snapshot JSON files found in snapshots directory",
    });
  }

  const matchedStrictTargets = new Set();
  const snapshotReports = [];
  for (const name of entries) {
    const relPath = path.posix.join("data/github-snapshots", name);
    const fullPath = path.join(snapshotDirPath, name);
    const rawBuffer = await readFile(fullPath);
    const rawSha256 = sha256Hex(rawBuffer);
    let parsed;
    try {
      parsed = JSON.parse(rawBuffer.toString("utf8"));
    } catch (error) {
      allErrors.push({ scope: "snapshots", file: relPath, code: "JSON_PARSE_ERROR", detail: error.message });
      continue;
    }

    const forceStrict = args.strictFiles.has(relPath) || args.strictFiles.has(name);
    if (forceStrict) {
      matchedStrictTargets.add(relPath);
      matchedStrictTargets.add(name);
    }

    const report = validatePublicSnapshot(parsed, {
      fileName: name,
      rawSha256,
      forceStrict,
    });
    snapshotReports.push({
      file: relPath,
      id: report.id,
      mode: report.mode,
      sha256: rawSha256,
      errors: report.errors.length,
      legacyExceptions: report.legacyExceptions.length,
    });
    for (const err of report.errors) allErrors.push({ scope: "snapshots", file: relPath, ...err });
    for (const exc of report.legacyExceptions) allLegacyExceptions.push({ file: relPath, ...exc });
  }

  for (const requested of args.strictFiles) {
    if (!matchedStrictTargets.has(requested)) {
      allErrors.push({
        scope: "snapshots",
        code: "STRICT_FILE_NOT_FOUND",
        path: requested,
        detail: `Requested strict snapshot "${requested}" was not found in ${args.snapshotsDir}`,
      });
    }
  }

  // 3. Optional full-tree path validation (fail-closed if unreadable/invalid)
  let treePathReport = null;
  if (args.treeJson) {
    try {
      const paths = JSON.parse(await readFile(args.treeJson, "utf8"));
      treePathReport = validatePublicPaths(paths, { mode: args.pathMode });
      for (const err of treePathReport.errors) allErrors.push({ scope: "tree-paths", ...err });
    } catch (error) {
      allErrors.push({
        scope: "tree-paths",
        code: "TREE_JSON_UNREADABLE",
        path: args.treeJson,
        detail: error.message,
      });
    }
  }

  // 4. Optional built Pages artifact verification (fail-closed)
  let distReport = null;
  if (args.distDir) {
    distReport = await validateBuiltPagesDir(args.distDir);
    for (const err of distReport.errors) allErrors.push({ scope: "dist-pages", ...err });
  }

  const summary = {
    ok: allErrors.length === 0,
    snapshotsChecked: snapshotReports.length,
    strictSnapshots: snapshotReports.filter((r) => r.mode === "strict").length,
    legacySnapshots: snapshotReports.filter((r) => r.mode === "legacy").length,
    errorCount: allErrors.length,
    legacyExceptionCount: allLegacyExceptions.length,
    errors: allErrors,
    legacyExceptionsByCode: allLegacyExceptions.reduce((acc, item) => {
      acc[item.code] = (acc[item.code] ?? 0) + 1;
      return acc;
    }, {}),
    changedPathReport,
    treePathReport,
    distReport,
  };

  console.log(JSON.stringify(summary, null, 2));
  if (!summary.ok) process.exitCode = 1;
}

main().catch((error) => {
  console.error(JSON.stringify({ ok: false, fatal: error.message }, null, 2));
  process.exitCode = 1;
});
