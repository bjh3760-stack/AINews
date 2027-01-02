/**
 * Public release policy validator barrel for AINews (fail-closed).
 * Re-exports all symbols from modular sub-files under lib/policy/ for 100%
 * backwards compatibility with existing scripts and tests.
 */

export {
  APPROVED_GLOBAL_RESEARCH_SOURCES,
  APPROVED_TECH_BLOG_SOURCES,
  FORBIDDEN_JSON_KEYS,
  FORBIDDEN_PATH_RULES,
  FORBIDDEN_PUBLIC_PATTERNS,
  INTERNAL_SUMMARY_PATTERNS,
  ITEM_KEY_ALLOWLIST,
  LEGACY_ONLY_ITEM_KEYS,
  LEGACY_SNAPSHOT_SHA256_MANIFEST,
  PROHIBITED_DOMAINS,
  PUBLIC_ALLOWED_DATA_FILES,
  PUBLIC_ALLOWED_DIR_PREFIXES,
  PUBLIC_ALLOWED_ROOT_FILES,
  SNAPSHOT_TOP_LEVEL_ALLOWLIST,
  SOURCE_CANONICAL_ALIASES,
  TRANSITION_LEGACY_PATH_RULES,
  scanTextForForbiddenTraces,
  sha256Hex,
} from "./policy/legacy-manifest.mjs";

export {
  findUrlNormalizationIssues,
  isPublicHttpUrl,
  resolveSnapshotMode,
  validatePublicSnapshot,
} from "./policy/snapshot-validator.mjs";

export {
  isAllowlistedPublicPath,
  validateBuiltPagesDir,
  validatePublicPaths,
} from "./policy/path-dist-guard.mjs";
