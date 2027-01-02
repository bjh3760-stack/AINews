/**
 * Optional isolated URL query-parameter helper for integrated search (?q=...&section=...).
 * Kept decoupled from default SearchPage UI per review agreement; opt-in only.
 */

import type { SearchSection } from "@/lib/search-client";

const VALID_SECTIONS = new Set<string>(["전체", "주요 뉴스", "글로벌 시장조사", "Tech Blog"]);

export type SearchUrlState = {
  query: string;
  section: "전체" | SearchSection;
};

export function parseSearchUrlParams(search: string): SearchUrlState {
  const params = new URLSearchParams(search);
  const rawQuery = params.get("q") ?? "";
  const rawSection = params.get("section") ?? "전체";
  const section = VALID_SECTIONS.has(rawSection)
    ? (rawSection as "전체" | SearchSection)
    : "전체";
  return { query: rawQuery, section };
}

export function buildSearchUrl(
  basePath: string,
  state: SearchUrlState,
): string {
  const normalizedBase = basePath.replace(/\/+$/, "");
  const params = new URLSearchParams();
  const trimmed = state.query.trim();
  if (trimmed) params.set("q", trimmed);
  if (state.section !== "전체") params.set("section", state.section);
  const qs = params.toString();
  return `${normalizedBase}/search/${qs ? `?${qs}` : ""}`;
}
