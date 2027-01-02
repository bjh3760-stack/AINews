/**
 * Public repository path allowlist guard and built Pages dist/client trace scanner.
 */

import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import {
  FORBIDDEN_PATH_RULES,
  PUBLIC_ALLOWED_DATA_FILES,
  PUBLIC_ALLOWED_DIR_PREFIXES,
  PUBLIC_ALLOWED_ROOT_FILES,
  TRANSITION_LEGACY_PATH_RULES,
  scanTextForForbiddenTraces,
} from "./legacy-manifest.mjs";

const ALLOWED_ROOT_FILE_SET = new Set(PUBLIC_ALLOWED_ROOT_FILES);
const ALLOWED_DATA_FILE_SET = new Set(PUBLIC_ALLOWED_DATA_FILES);
const SCANNABLE_BUILD_EXT_RE = /\.(?:html|js|mjs|css|json|txt|xml)$/i;

export function isAllowlistedPublicPath(repoPath) {
  const normalized = String(repoPath ?? "").replace(/^\.\//, "");
  if (!normalized) return false;
  if (ALLOWED_ROOT_FILE_SET.has(normalized)) return true;
  if (ALLOWED_DATA_FILE_SET.has(normalized)) return true;
  return PUBLIC_ALLOWED_DIR_PREFIXES.some((prefix) => normalized.startsWith(prefix));
}

export function validatePublicPaths(repoPaths, options = {}) {
  const mode = options.mode === "transition" ? "transition" : "strict";
  if (!Array.isArray(repoPaths)) {
    return {
      ok: false,
      mode,
      checkedCount: 0,
      errors: [{ code: "INVALID_PATH_LIST", path: "$", detail: "Path list must be an array" }],
      legacySummary: {},
      legacyGroupTotals: {},
    };
  }

  const errors = [];
  const legacySummary = {};
  const legacyGroupTotals = {};

  for (const rawPath of repoPaths) {
    const repoPath = String(rawPath ?? "").replace(/^\.\//, "");
    if (!repoPath) continue;

    if (mode === "transition") {
      const legacyMatch = TRANSITION_LEGACY_PATH_RULES.find((rule) => rule.pattern.test(repoPath));
      if (legacyMatch) {
        legacySummary[legacyMatch.bucket] = (legacySummary[legacyMatch.bucket] ?? 0) + 1;
        legacyGroupTotals[legacyMatch.group] = (legacyGroupTotals[legacyMatch.group] ?? 0) + 1;
        continue;
      }
    }

    const forbidden = FORBIDDEN_PATH_RULES.find((rule) => rule.pattern.test(repoPath));
    if (forbidden) {
      errors.push({
        code: forbidden.code,
        path: repoPath,
        detail: `Path "${repoPath}" violates forbidden public path policy`,
      });
      continue;
    }

    if (!isAllowlistedPublicPath(repoPath)) {
      errors.push({
        code: "NON_ALLOWLISTED_PUBLIC_PATH",
        path: repoPath,
        detail: `Path "${repoPath}" is outside the public repository allowlist`,
      });
    }
  }

  return {
    ok: errors.length === 0,
    mode,
    checkedCount: repoPaths.length,
    errors,
    legacySummary,
    legacyGroupTotals,
  };
}

async function collectFilesRecursive(dir, baseDir = dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const results = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...(await collectFilesRecursive(full, baseDir)));
    } else if (entry.isFile()) {
      results.push({ full, rel: path.relative(baseDir, full).replace(/\\/g, "/") });
    }
  }
  return results;
}

export async function validateBuiltPagesDir(distDir) {
  const errors = [];
  const root = path.resolve(distDir);
  let files = [];
  try {
    const info = await stat(root);
    if (!info.isDirectory()) {
      return {
        ok: false,
        distDir: root,
        filesScanned: 0,
        errors: [{ code: "DIST_DIR_NOT_DIRECTORY", path: root, detail: "Build output path is not a directory" }],
      };
    }
    files = await collectFilesRecursive(root);
  } catch (error) {
    return {
      ok: false,
      distDir: root,
      filesScanned: 0,
      errors: [{ code: "DIST_DIR_UNREADABLE", path: root, detail: error.message }],
    };
  }

  const requiredPages = ["index.html", "search/index.html"];
  const relSet = new Set(files.map((f) => f.rel));
  for (const reqPage of requiredPages) {
    if (!relSet.has(reqPage)) {
      errors.push({ code: "MISSING_BUILT_PAGE", path: reqPage, detail: `Required Pages output "${reqPage}" is missing` });
    }
  }

  let filesScanned = 0;
  for (const file of files) {
    if (!SCANNABLE_BUILD_EXT_RE.test(file.rel)) continue;
    const text = await readFile(file.full, "utf8");
    filesScanned += 1;

    if (requiredPages.includes(file.rel) && text.trim().length < 200) {
      errors.push({ code: "EMPTY_BUILT_PAGE", path: file.rel, detail: `Built page "${file.rel}" is unexpectedly empty` });
    }
    if (file.rel === "index.html" && !text.includes("/AINews/search/")) {
      errors.push({ code: "MISSING_SEARCH_NAV_LINK", path: file.rel, detail: "Home HTML missing /AINews/search/ navigation link" });
    }
    if (file.rel === "search/index.html" && !text.includes("/AINews/")) {
      errors.push({ code: "MISSING_HOME_NAV_LINK", path: file.rel, detail: "Search HTML missing /AINews/ navigation link" });
    }

    for (const trace of scanTextForForbiddenTraces(text, file.rel)) {
      errors.push(trace);
    }
  }

  return {
    ok: errors.length === 0,
    distDir: root,
    filesScanned,
    errors,
  };
}
