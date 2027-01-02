import { briefings, type Briefing } from "@/data/combined-briefings";
import { getArticleTags } from "@/lib/article-tags";
import {
  hydrateSearchRecords,
  searchArticles,
  withSearchText,
  type CompactSearchRecord,
  type SearchRecord,
  type SearchSection,
} from "@/lib/search-client";
import {
  getDisplayArticleSummary,
  getDisplayArticleTitle,
  getPublicSourceName,
  isPublicArticleUrl,
} from "@/lib/source-display";

export { hydrateSearchRecords, searchArticles, type CompactSearchRecord, type SearchRecord, type SearchSection };

export function buildCompactSearchIndex(source: Briefing[] = briefings): CompactSearchRecord[] {
  return source.flatMap((briefing) => {
    const news: CompactSearchRecord[] = briefing.items.map((item, index) => ({
      id: `${briefing.id}-news-${index}`,
      briefingId: briefing.id,
      date: briefing.date,
      time: briefing.time,
      section: "주요 뉴스",
      category: item.category,
      source: getPublicSourceName(item.source),
      title: getDisplayArticleTitle(briefing.id, item.title, item.source),
      summary: getDisplayArticleSummary(briefing.id, item.summary, item.source),
      ...(isPublicArticleUrl(item.url) ? { url: item.url } : {}),
      tags: getArticleTags(item),
      rank: item.rank,
    }));

    const research: CompactSearchRecord[] = briefing.marketResearch.map((item, index) => ({
      id: `${briefing.id}-research-${index}`,
      briefingId: briefing.id,
      date: briefing.date,
      time: briefing.time,
      section: "글로벌 시장조사",
      category: "Global Research",
      source: item.source,
      title: getDisplayArticleTitle(briefing.id, item.title, item.source),
      summary: getDisplayArticleSummary(briefing.id, item.summary, item.source),
      ...(isPublicArticleUrl(item.url) ? { url: item.url } : {}),
      tags: getArticleTags(item),
      rank: item.rank,
    }));

    const blogs: CompactSearchRecord[] = briefing.techBlogs.map((item, index) => ({
      id: `${briefing.id}-blog-${index}`,
      briefingId: briefing.id,
      date: briefing.date,
      time: briefing.time,
      section: "Tech Blog",
      category: "Tech Channel",
      source: item.source,
      title: getDisplayArticleTitle(briefing.id, item.title, item.source),
      summary: getDisplayArticleSummary(briefing.id, item.summary, item.source),
      ...(isPublicArticleUrl(item.url) ? { url: item.url } : {}),
      tags: getArticleTags(item),
      rank: item.rank,
    }));

    return [...news, ...research, ...blogs];
  });
}

export function buildSearchIndex(source: Briefing[] = briefings): SearchRecord[] {
  return buildCompactSearchIndex(source).map(withSearchText);
}
