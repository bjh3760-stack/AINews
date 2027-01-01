/**
 * Public release policy validator for AINews (fail-closed).
 *
 * - Any newly added or modified snapshot is ALWAYS validated in strict mode
 *   regardless of its date.
 * - Previously published legacy snapshots receive non-destructive exception
 *   reporting ONLY when both filename and raw bytes match the pinned SHA-256
 *   manifest (and strict mode is not explicitly requested).
 * - Forbidden string scanning targets concrete private/operational traces
 *   so legitimate technical vocabulary (e.g. LLM tokens, model weights,
 *   benchmark scores, or news about Telegram apps) never triggers false positives.
 */

import { createHash } from "node:crypto";
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";

export const LEGACY_SNAPSHOT_SHA256_MANIFEST = Object.freeze({
  "2026-12-28-0900.json": "2bdd88029defde44a3a1d0b4dc99b5fdd50e14d1028ca05415380574fc105a2e",
  "2026-12-28-1600.json": "989810dc80f21100249f7c1cd17df5ccf916db8e628caa3b6e08b036e4d2bae0",
  "2026-12-29-0900.json": "2b30796ec0c1f0773a0ba0ddd95b0dec3b077585723c958eaf5ed87254894ace",
  "2026-12-29-1600.json": "32f9c18ad9c4fec4a98a66b2bb9b365ace5f10e4e558ca74e267624762379fc1",
  "2026-12-30-0900.json": "566b6df2681f51763805ae7b07c39d3ce34d839dd28d925ffeda629fa9929734",
  "2026-12-30-1600.json": "fb8985c4f7a871978528062f84e3fb23e512b3a83fa17ce88bea61037461c32d",
  "2026-12-31-0900.json": "032a6a3fd31679b7ff57a81e7e361c81ce7d63780bcae4fd84a91254153c08da",
  "2026-12-31-1600.json": "591c9d01d636ead89a732277d166beb25e48a4de12434ed24c26c85998be923e",
  "2027-01-01-0900.json": "33691ac1eed460cf338022d5eaef31fdad43c6c32c6aea6df9952c2f4974805b",
  "2027-01-01-1600.json": "64a433c2b651aa4451e858a7a3fd357037e68e40ec544bc6fab467690e71744c",
});

export const APPROVED_TECH_BLOG_SOURCES = Object.freeze([
  "Samsung Semiconductor",
  "SK hynix",
  "Micron",
  "CXMT",
  "Kioxia",
  "Sandisk",
]);

export const APPROVED_GLOBAL_RESEARCH_SOURCES = Object.freeze([
  "TrendForce",
  "Omdia",
  "SemiAnalysis",
  "TechInsights",
]);

export const SNAPSHOT_TOP_LEVEL_ALLOWLIST = Object.freeze([
  "id",
  "date",
  "dateLabel",
  "weekday",
  "time",
  "window",
  "status",
  "capacitySignal",
  "bandwidthSignal",
  "technologySignal",
  "executiveSummary",
  "items",
  "techBlogs",
  "marketResearch",
]);

export const ITEM_KEY_ALLOWLIST = Object.freeze({
  items: Object.freeze([
    "rank",
    "title",
    "summary",
    "companies",
    "source",
    "url",
    "category",
    "publicationDate",
  ]),
  techBlogs: Object.freeze([
    "rank",
    "title",
    "summary",
    "companies",
    "source",
    "url",
    "publicationDate",
  ]),
  marketResearch: Object.freeze([
    "rank",
    "title",
    "summary",
    "companies",
    "source",
    "url",
    "publicationDate",
  ]),
});

export const LEGACY_ONLY_ITEM_KEYS = Object.freeze({
  items: Object.freeze(["priority"]),
  techBlogs: Object.freeze([]),
  marketResearch: Object.freeze([]),
});

export const FORBIDDEN_JSON_KEYS = Object.freeze([
  "score",
  "scores",
  "totalscore",
  "rawscore",
  "weights",
  "weight",
  "feedback",
  "reviewer",
  "reviewnotes",
  "rating",
  "ratings",
  "candidateid",
  "candidates",
  "rawtext",
  "rawpost",
  "rawposts",
  "telegram",
  "telegramhandle",
  "channelhandle",
  "chatid",
  "audit",
  "auditlog",
  "attemptlog",
  "checkpoint",
  "credentials",
  "credential",
  "token",
  "secret",
  "apikey",
  "password",
  "privatenote",
  "privatelog",
]);

export const PROHIBITED_DOMAINS = Object.freeze([
  "t.me",
  "telegram.me",
  "telemetr.io",
  "tgstat.com",
  "tg.me",
]);

export const FORBIDDEN_PUBLIC_PATTERNS = Object.freeze([
  {
    code: "PROHIBITED_TELEGRAM_LINK",
    pattern: /(?:https?:\/\/|(?<![a-z0-9.-]))(?:t\.me|telegram\.me|tg\.me|telemetr\.io|tgstat\.com)\//i,
    label: "prohibited Telegram/aggregator URL",
  },
  {
    code: "PRIVATE_TELEGRAM_HANDLE",
    pattern: /(?:^|[^a-z0-9_])@?(?:chinadagudong|hanachina|kwusa|meritz_tech|china_kis|globaltechmoon|kisemicon|joonsungkim|autoteamkorea)(?![a-z0-9_])/i,
    label: "private Telegram channel handle",
  },
  {
    code: "INTERNAL_OPERATIONAL_TRACE",
    pattern: /(?:\.briefing-internal\b|\boperational-state\.tar\.gz\b|\bpublished-item-ledger\.json\b|\btelegram-state\.json\b|\b72H_COMPARE_SKIPPED_NO_LEDGER\b)/i,
    label: "internal operational artifact trace",
  },
  {
    code: "CREDENTIAL_TOKEN_TRACE",
    pattern: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b|\bsk-(?:proj|live|test|svcacct)-[A-Za-z0-9_-]{20,}\b|\bsk-[A-Za-z0-9]{32,}\b|\bAIza[0-9A-Za-z_-]{35}\b/,
    label: "credential/API token pattern",
  },
]);

export const INTERNAL_SUMMARY_PATTERNS = Object.freeze([
  /^선별\s*뉴스\s*요약\s*:/i,
  /이전\s*회차\s*결과.*최신\s*회차/i,
  /공개\s*가능한\s*신규\s*(선별\s*)?후보/i,
  /Window\s*내\s*검증\s*가능한\s*신규\s*공개\s*후보/i,
]);

export const SOURCE_CANONICAL_ALIASES = Object.freeze({
  Ijiwei: "ijiwei",
  "Tom’s Hardware": "Tom's Hardware",
});

export const PUBLIC_ALLOWED_ROOT_FILES = Object.freeze([
  ".gitignore",
  ".npmrc",
  "README.md",
  "components.json",
  "eslint.config.mjs",
  "next.config.ts",
  "package.json",
  "package-lock.json",
  "postcss.config.mjs",
  "tsconfig.json",
  "vite.config.ts",
]);

export const PUBLIC_ALLOWED_DIR_PREFIXES = Object.freeze([
  ".github/workflows/",
  "app/",
  "build/",
  "components/",
  "data/github-snapshots/",
  "docs/",
  "hooks/",
  "lib/",
  "public/",
  "scripts/",
  "tests/",
  "vendor/",
]);

export const PUBLIC_ALLOWED_DATA_FILES = Object.freeze([
  "data/briefings.ts",
  "data/combined-briefings.ts",
  "data/toms-catchup.ts",
]);

const FORBIDDEN_PATH_RULES = Object.freeze([
  { code: "FORBIDDEN_INTERNAL_DIR", pattern: /^\.briefing-internal(?:\/|$)/i },
  { code: "FORBIDDEN_MIGRATION_EXPORT", pattern: /^migration-export(?:\/|$)/i },
  { code: "FORBIDDEN_OPENAI_DIR", pattern: /^\.openai(?:\/|$)/i },
  { code: "FORBIDDEN_WRANGLER_DIR", pattern: /^\.wrangler(?:\/|$)/i },
  { code: "FORBIDDEN_ARCHIVE_BLOB", pattern: /\.(?:tar|tgz|tar\.gz|zip|sqlite|sqlite-shm|sqlite-wal)$/i },
  { code: "FORBIDDEN_ENV_FILE", pattern: /(?:^|\/)\.env(?:\.(?!example$|template$).+)?$/i },
  {
    code: "FORBIDDEN_PRIVATE_ARTIFACT",
    pattern: /(?:^|\/)(?:.*(?:ledger|feedback|rating|scorecard|candidate|credential|secret|token).*|review[-_].*\.html)$/i,
  },
]);

const TRANSITION_LEGACY_PATH_RULES = Object.freeze([
  { bucket: "briefing_internal", group: "isolation_required", pattern: /^\.briefing-internal\// },
  { bucket: "migration_export", group: "isolation_required", pattern: /^migration-export\// },
  { bucket: "wrangler_state", group: "isolation_required", pattern: /^\.wrangler\// },
  { bucket: "openai_state", group: "isolation_required", pattern: /^\.openai\// },
  { bucket: "site_tarball", group: "isolation_required", pattern: /^site-\d{8}-\d{4}\.tar$/ },
  { bucket: "tsbuildinfo", group: "isolation_required", pattern: /^tsconfig\.tsbuildinfo$/ },
  { bucket: "legacy_cloudflare_d1", group: "legacy_cloudflare_runtime", pattern: /^(?:db\/|drizzle\/|drizzle\.config\.ts$|examples\/|worker\/)/ },
]);

const SNAPSHOT_ID_RE = /^\d{4}-\d{2}-\d{2}-\d{4}$/;
const TRACKING_PARAM_RE = /^(?:utm_|fbclid$|gclid$|mc_cid$|mc_eid$)/i;

const TOP_LEVEL_SET = new Set(SNAPSHOT_TOP_LEVEL_ALLOWLIST);
const FORBIDDEN_KEY_SET = new Set(FORBIDDEN_JSON_KEYS);
const TECH_BLOG_SET = new Set(APPROVED_TECH_BLOG_SOURCES);
const GLOBAL_RESEARCH_SET = new Set(APPROVED_GLOBAL_RESEARCH_SOURCES);
const ALLOWED_ROOT_FILE_SET = new Set(PUBLIC_ALLOWED_ROOT_FILES);
const ALLOWED_DATA_FILE_SET = new Set(PUBLIC_ALLOWED_DATA_FILES);

const normalizeKeyName = (key) => String(key ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

export function sha256Hex(content) {
  return createHash("sha256").update(content).digest("hex");
}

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

export function scanTextForForbiddenTraces(text, pathPrefix = "$") {
  const findings = [];
  if (typeof text !== "string" || !text) return findings;
  for (const rule of FORBIDDEN_PUBLIC_PATTERNS) {
    const match = text.match(rule.pattern);
    if (match) {
      findings.push({
        code: rule.code,
        path: pathPrefix,
        detail: `Contains ${rule.label} (${match[0].trim()})`,
      });
    }
  }
  return findings;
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

const SCANNABLE_BUILD_EXT_RE = /\.(?:html|js|mjs|css|json|txt|xml)$/i;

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
