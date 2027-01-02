/**
 * Pinned legacy snapshot manifest, public allowlists, and forbidden trace rules.
 * Split from lib/public-snapshot-policy.mjs with zero policy or exception changes.
 */

import { createHash } from "node:crypto";
import {
  APPROVED_GLOBAL_RESEARCH_SOURCES,
  APPROVED_TECH_BLOG_SOURCES,
  PROHIBITED_PUBLIC_DOMAINS,
} from "../public-display-constants.mjs";

export { APPROVED_GLOBAL_RESEARCH_SOURCES, APPROVED_TECH_BLOG_SOURCES };
export const PROHIBITED_DOMAINS = PROHIBITED_PUBLIC_DOMAINS;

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

export const FORBIDDEN_PATH_RULES = Object.freeze([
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

export const TRANSITION_LEGACY_PATH_RULES = Object.freeze([
  { bucket: "briefing_internal", group: "isolation_required", pattern: /^\.briefing-internal\// },
  { bucket: "migration_export", group: "isolation_required", pattern: /^migration-export\// },
  { bucket: "wrangler_state", group: "isolation_required", pattern: /^\.wrangler\// },
  { bucket: "openai_state", group: "isolation_required", pattern: /^\.openai\// },
  { bucket: "site_tarball", group: "isolation_required", pattern: /^site-\d{8}-\d{4}\.tar$/ },
  { bucket: "tsbuildinfo", group: "isolation_required", pattern: /^tsconfig\.tsbuildinfo$/ },
  { bucket: "legacy_cloudflare_d1", group: "legacy_cloudflare_runtime", pattern: /^(?:db\/|drizzle\/|drizzle\.config\.ts$|examples\/|worker\/)/ },
]);

export function sha256Hex(content) {
  return createHash("sha256").update(content).digest("hex");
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
