/**
 * Snapshot JSON schema, URL normalization, and fail-closed strict/legacy validation.
 */

import {
  APPROVED_GLOBAL_RESEARCH_SOURCES,
  APPROVED_TECH_BLOG_SOURCES,
  FORBIDDEN_JSON_KEYS,
  INTERNAL_SUMMARY_PATTERNS,
  ITEM_KEY_ALLOWLIST,
  LEGACY_ONLY_ITEM_KEYS,
  LEGACY_SNAPSHOT_SHA256_MANIFEST,
  PROHIBITED_DOMAINS,
  SNAPSHOT_TOP_LEVEL_ALLOWLIST,
  SOURCE_CANONICAL_ALIASES,
  scanTextForForbiddenTraces,
} from "./legacy-manifest.mjs";

const SNAPSHOT_ID_RE = /^\d{4}-\d{2}-\d{2}-\d{4}$/;
const TRACKING_PARAM_RE = /^(?:utm_|fbclid$|gclid$|mc_cid$|mc_eid$)/i;

const TOP_LEVEL_SET = new Set(SNAPSHOT_TOP_LEVEL_ALLOWLIST);
const FORBIDDEN_KEY_SET = new Set(FORBIDDEN_JSON_KEYS);
const TECH_BLOG_SET = new Set(APPROVED_TECH_BLOG_SOURCES);
const GLOBAL_RESEARCH_SET = new Set(APPROVED_GLOBAL_RESEARCH_SOURCES);

const normalizeKeyName = (key) => String(key ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

export function isPublicHttpUrl(value) {
  if (typeof value !== "string" || !value.trim()) return false;
  try {
    const parsed = new URL(value.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase().replace(/\.$/, "");
    return !PROHIBITED_DOMAINS.some((domain) => host === domain || host.endsWith(`.${domain}`));
  } catch {
    return false;
  }
}

export function findUrlNormalizationIssues(value) {
  const issues = [];
  if (typeof value !== "string" || !value.trim()) return issues;
  try {
    const parsed = new URL(value.trim());
    if (parsed.hash) issues.push(`URL fragment present (${parsed.hash})`);
    for (const key of parsed.searchParams.keys()) {
      if (TRACKING_PARAM_RE.test(key)) issues.push(`Tracking query parameter present (${key})`);
    }
  } catch {
    issues.push("Malformed URL");
  }
  return issues;
}

function scanForbiddenKeys(value, pathPrefix, findings) {
  if (Array.isArray(value)) {
    value.forEach((entry, index) => scanForbiddenKeys(entry, `${pathPrefix}[${index}]`, findings));
    return;
  }
  if (!value || typeof value !== "object") return;
  for (const [key, nested] of Object.entries(value)) {
    const nextPath = pathPrefix ? `${pathPrefix}.${key}` : key;
    if (FORBIDDEN_KEY_SET.has(normalizeKeyName(key))) {
      findings.push({ code: "FORBIDDEN_KEY", path: nextPath, detail: `Forbidden private key "${key}"` });
    }
    scanForbiddenKeys(nested, nextPath, findings);
  }
}

function scanForbiddenStrings(value, pathPrefix, findings) {
  if (typeof value === "string") {
    findings.push(...scanTextForForbiddenTraces(value, pathPrefix));
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((entry, index) => scanForbiddenStrings(entry, `${pathPrefix}[${index}]`, findings));
    return;
  }
  if (value && typeof value === "object") {
    for (const [key, nested] of Object.entries(value)) {
      scanForbiddenStrings(nested, pathPrefix ? `${pathPrefix}.${key}` : key, findings);
    }
  }
}

/**
 * Date-independent mode resolution (fail-closed):
 * Only an exact filename + SHA-256 match in legacyManifest qualifies as "legacy".
 * Any new snapshot (regardless of date) or modified legacy snapshot is "strict".
 */
export function resolveSnapshotMode(options = {}) {
  if (options.forceStrict === true || options.mode === "strict") return "strict";
  if (options.mode === "legacy") return "legacy";
  const manifest = options.legacyManifest ?? LEGACY_SNAPSHOT_SHA256_MANIFEST;
  const base = String(options.fileName ?? "").replace(/^.*\//, "");
  if (
    base &&
    typeof options.rawSha256 === "string" &&
    Object.hasOwn(manifest, base) &&
    manifest[base] === options.rawSha256
  ) {
    return "legacy";
  }
  return "strict";
}

export function validatePublicSnapshot(snapshot, options = {}) {
  const fileName = options.fileName ?? "";
  const errors = [];
  const legacyExceptions = [];

  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) {
    return {
      ok: false,
      mode: "strict",
      id: null,
      errors: [{ code: "INVALID_JSON_OBJECT", path: "$", detail: "Snapshot must be a JSON object" }],
      legacyExceptions,
    };
  }

  const mode = resolveSnapshotMode(options);
  const addPolicyFinding = (finding) => {
    if (mode === "strict") errors.push(finding);
    else legacyExceptions.push(finding);
  };

  if (typeof snapshot.id !== "string" || !SNAPSHOT_ID_RE.test(snapshot.id)) {
    errors.push({ code: "INVALID_SNAPSHOT_ID", path: "id", detail: `Invalid snapshot id "${snapshot.id}"` });
  }
  if (fileName) {
    const base = fileName.replace(/^.*\//, "");
    if (!/^\d{4}-\d{2}-\d{2}-\d{4}\.json$/.test(base)) {
      errors.push({ code: "INVALID_SNAPSHOT_FILENAME", path: "$file", detail: `Unexpected filename "${base}"` });
    } else if (typeof snapshot.id === "string" && base !== `${snapshot.id}.json`) {
      errors.push({
        code: "FILENAME_ID_MISMATCH",
        path: "id",
        detail: `Filename "${base}" does not match snapshot id "${snapshot.id}"`,
      });
    }
  }

  for (const key of Object.keys(snapshot)) {
    if (!TOP_LEVEL_SET.has(key)) {
      errors.push({
        code: "NON_ALLOWLISTED_TOP_LEVEL_KEY",
        path: key,
        detail: `Top-level key "${key}" is outside the public snapshot allowlist`,
      });
    }
  }

  scanForbiddenKeys(snapshot, "", errors);
  scanForbiddenStrings(snapshot, "", errors);

  for (const requiredArray of ["executiveSummary", "items", "techBlogs", "marketResearch"]) {
    if (!Array.isArray(snapshot[requiredArray])) {
      errors.push({
        code: "MISSING_REQUIRED_ARRAY",
        path: requiredArray,
        detail: `Field "${requiredArray}" must be an array`,
      });
    }
  }

  if (Array.isArray(snapshot.executiveSummary)) {
    snapshot.executiveSummary.forEach((line, index) => {
      if (typeof line !== "string" || !line.trim()) {
        errors.push({
          code: "INVALID_EXECUTIVE_SUMMARY_ITEM",
          path: `executiveSummary[${index}]`,
          detail: "Executive summary entry must be a non-empty string",
        });
        return;
      }
      if (INTERNAL_SUMMARY_PATTERNS.some((pattern) => pattern.test(line))) {
        errors.push({
          code: "INTERNAL_SUMMARY_LEAK",
          path: `executiveSummary[${index}]`,
          detail: "Internal collection/audit phrasing detected in executiveSummary",
        });
      }
    });
  }

  const sections = [
    { key: "items", allowedKeys: new Set(ITEM_KEY_ALLOWLIST.items), legacyKeys: new Set(LEGACY_ONLY_ITEM_KEYS.items) },
    { key: "techBlogs", allowedKeys: new Set(ITEM_KEY_ALLOWLIST.techBlogs), legacyKeys: new Set(LEGACY_ONLY_ITEM_KEYS.techBlogs) },
    { key: "marketResearch", allowedKeys: new Set(ITEM_KEY_ALLOWLIST.marketResearch), legacyKeys: new Set(LEGACY_ONLY_ITEM_KEYS.marketResearch) },
  ];

  for (const section of sections) {
    const list = Array.isArray(snapshot[section.key]) ? snapshot[section.key] : [];
    list.forEach((item, index) => {
      const itemPath = `${section.key}[${index}]`;
      if (!item || typeof item !== "object" || Array.isArray(item)) {
        errors.push({ code: "INVALID_ARTICLE_OBJECT", path: itemPath, detail: "Article must be an object" });
        return;
      }

      for (const key of Object.keys(item)) {
        if (section.allowedKeys.has(key)) continue;
        if (section.legacyKeys.has(key)) {
          addPolicyFinding({
            code: "LEGACY_EXTRA_ITEM_KEY",
            path: `${itemPath}.${key}`,
            detail: `Key "${key}" is deprecated for new public snapshots`,
          });
        } else {
          errors.push({
            code: "NON_ALLOWLISTED_ITEM_KEY",
            path: `${itemPath}.${key}`,
            detail: `Key "${key}" is outside the public item allowlist`,
          });
        }
      }

      if (typeof item.title !== "string" || !item.title.trim()) {
        errors.push({ code: "MISSING_TITLE", path: `${itemPath}.title`, detail: "Title is required" });
      }
      if (typeof item.summary !== "string" || !item.summary.trim()) {
        errors.push({ code: "MISSING_SUMMARY", path: `${itemPath}.summary`, detail: "Summary is required" });
      }
      if (typeof item.source !== "string" || !item.source.trim()) {
        errors.push({ code: "MISSING_SOURCE", path: `${itemPath}.source`, detail: "Source is required" });
      } else {
        if (section.key === "techBlogs" && !TECH_BLOG_SET.has(item.source)) {
          errors.push({
            code: "UNAPPROVED_TECH_BLOG_SOURCE",
            path: `${itemPath}.source`,
            detail: `Tech Blog source "${item.source}" is not in the approved 6-source allowlist`,
          });
        }
        if (section.key === "marketResearch" && !GLOBAL_RESEARCH_SET.has(item.source)) {
          errors.push({
            code: "UNAPPROVED_RESEARCH_SOURCE",
            path: `${itemPath}.source`,
            detail: `Market Research source "${item.source}" is not in the approved 4-source allowlist`,
          });
        }
        if (Object.hasOwn(SOURCE_CANONICAL_ALIASES, item.source)) {
          addPolicyFinding({
            code: "NON_CANONICAL_SOURCE_NAME",
            path: `${itemPath}.source`,
            detail: `Source "${item.source}" should be normalized to "${SOURCE_CANONICAL_ALIASES[item.source]}"`,
          });
        }
      }

      const rawUrl = item.url;
      if (rawUrl === null || rawUrl === undefined || (typeof rawUrl === "string" && !rawUrl.trim())) {
        addPolicyFinding({
          code: item.source === "업계동향" ? "UNVERIFIED_AGGREGATE_MISSING_URL" : "MISSING_ORIGINAL_URL",
          path: `${itemPath}.url`,
          detail: `Original public URL missing (source="${item.source ?? ""}", title="${item.title ?? ""}")`,
        });
      } else if (!isPublicHttpUrl(rawUrl)) {
        errors.push({
          code: "PROHIBITED_OR_INVALID_URL",
          path: `${itemPath}.url`,
          detail: `URL "${rawUrl}" is invalid or uses a prohibited domain`,
        });
      } else {
        const normIssues = findUrlNormalizationIssues(rawUrl);
        for (const detail of normIssues) {
          addPolicyFinding({
            code: "NON_CANONICAL_URL",
            path: `${itemPath}.url`,
            detail: `${detail}: ${rawUrl}`,
          });
        }
      }
    });
  }

  return {
    ok: errors.length === 0,
    mode,
    id: snapshot.id ?? null,
    errors,
    legacyExceptions,
  };
}
