/**
 * Single Source of Truth (SSOT) for public display constants ONLY.
 *
 * Intentionally excludes all private R4 collection, classification, scoring,
 * time-window, and scheduling logic owned by GPT/Dot.
 */

export const NEWS_GROUPS = Object.freeze([
  "일반",
  "China",
  "Physical AI/Automotive",
]);

export const APPROVED_TECH_BLOG_SOURCES = Object.freeze([
  "Samsung Semiconductor",
  "SK hynix",
  "Micron",
  "CXMT",
  "Kioxia",
  "Sandisk",
]);

export const LEGACY_TECH_BLOG_SOURCES = Object.freeze([
  "AWS",
  "Google",
  "Meta",
  "Microsoft",
  "AMD",
  "NVIDIA",
  "Huawei",
  "Anthropic",
  "OpenAI",
  "Gemini",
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

export const PROHIBITED_PUBLIC_DOMAINS = Object.freeze([
  "t.me",
  "telegram.me",
  "telemetr.io",
  "tgstat.com",
  "tg.me",
]);

export const CURRENT_SOURCE_POLICY_START = "2026-11-20-0900";
export const REVIEWED_PUBLIC_COPY_START = "2026-12-28-0900";
