import {
  APPROVED_GLOBAL_RESEARCH_SOURCES,
  APPROVED_TECH_BLOG_SOURCES,
  CURRENT_SOURCE_POLICY_START,
  LEGACY_TECH_BLOG_SOURCES,
  NEWS_GROUPS,
} from "./public-display-constants.mjs";
import type {
  BriefingNewsItem,
  BriefingSectionItem,
  NewsGroup,
  PublicBriefing,
  VisibleNewsItem,
} from "./briefing-types";

export const newsGroups = NEWS_GROUPS as readonly NewsGroup[];
export const activeResearchSources = APPROVED_GLOBAL_RESEARCH_SOURCES as readonly string[];
export const approvedTechBlogSources = APPROVED_TECH_BLOG_SOURCES as readonly string[];
export const legacyTechBlogSources = LEGACY_TECH_BLOG_SOURCES as readonly string[];

export function getNewsGroup(category: string): NewsGroup {
  if (category === "China") return "China";
  if (category === "China AI / Industry") return "China";
  if (category === "Physical AI/Automotive") return "Physical AI/Automotive";
  if (category === "Physical AI / Automotive") return "Physical AI/Automotive";
  return "일반";
}

export function getVisibleItems(items: readonly BriefingNewsItem[]): VisibleNewsItem[] {
  return newsGroups.flatMap((newsGroup) =>
    items
      .filter((item) => getNewsGroup(item.category) === newsGroup)
      .sort((a, b) => a.rank - b.rank)
      .slice(0, 5)
      .map((item, index) => ({ ...item, newsGroup, displayRank: index + 1 })),
  );
}

export function getVisibleItemCount(items: readonly BriefingNewsItem[]): number {
  return getVisibleItems(items).length;
}

export function usesCurrentSourcePolicy(briefing: Pick<PublicBriefing, "id">): boolean {
  return briefing.id.localeCompare(CURRENT_SOURCE_POLICY_START) >= 0;
}

export function techSourcesFor(briefing: Pick<PublicBriefing, "id">): readonly string[] {
  return usesCurrentSourcePolicy(briefing)
    ? approvedTechBlogSources
    : legacyTechBlogSources;
}

export function getTechBlogSourceRows(briefing: Pick<PublicBriefing, "id">): string[][] {
  const currentSourcePolicy = usesCurrentSourcePolicy(briefing);
  const techBlogSources = ["전체", ...techSourcesFor(briefing)];
  return currentSourcePolicy
    ? [techBlogSources]
    : [techBlogSources.slice(0, 6), techBlogSources.slice(6, 12), techBlogSources.slice(12)];
}

export function getActiveResearchItems(
  briefing: Pick<PublicBriefing, "marketResearch">,
): BriefingSectionItem[] {
  return briefing.marketResearch.filter((item) =>
    activeResearchSources.includes(item.source),
  );
}

export function getPublicItemCount(
  briefing: Pick<PublicBriefing, "id" | "items" | "techBlogs" | "marketResearch">,
): number {
  const allowedTech = techSourcesFor(briefing);
  return (
    getVisibleItemCount(briefing.items)
    + briefing.techBlogs.filter((item) => allowedTech.includes(item.source)).length
    + briefing.marketResearch.filter((item) => activeResearchSources.includes(item.source)).length
  );
}

export function getLatestBriefing<T extends Pick<PublicBriefing, "id" | "status">>(
  briefings: readonly T[],
): T {
  const completed = briefings.filter((briefing) => briefing.status !== "PENDING");
  const pool = completed.length > 0 ? completed : briefings;
  return pool.reduce(
    (latest, candidate) => (candidate.id.localeCompare(latest.id) > 0 ? candidate : latest),
    pool[0],
  );
}

export function getNewsGroupCounts(visibleItems: readonly VisibleNewsItem[]): Record<string, number> {
  return Object.fromEntries(
    newsGroups.map((itemGroup) => [
      itemGroup,
      visibleItems.filter((item) => item.newsGroup === itemGroup).length,
    ]),
  );
}

export function getResearchCounts(activeResearchItems: readonly BriefingSectionItem[]): Record<string, number> {
  return Object.fromEntries(
    activeResearchSources.map((source) => [
      source,
      activeResearchItems.filter((item) => item.source === source).length,
    ]),
  );
}

export function getTechBlogCounts(
  techBlogs: readonly BriefingSectionItem[],
  activeTechBlogSources: readonly string[],
): Record<string, number> {
  return Object.fromEntries(
    activeTechBlogSources.map((source) => [
      source,
      techBlogs.filter((item) => item.source === source).length,
    ]),
  );
}
