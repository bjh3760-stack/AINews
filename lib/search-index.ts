import { briefings, type Briefing } from "@/data/combined-briefings";
import { getArticleTags } from "@/lib/article-tags";
import {
  getDisplayArticleSummary,
  getDisplayArticleTitle,
  getPublicSourceName,
  isPublicArticleUrl,
} from "@/lib/source-display";

export type SearchSection = "주요 뉴스" | "글로벌 시장조사" | "Tech Blog";

export type SearchRecord = {
  id: string;
  briefingId: string;
  date: string;
  time: string;
  section: SearchSection;
  category: string;
  source: string;
  title: string;
  summary: string;
  url?: string;
  tags: string[];
  rank: number;
  searchText: string;
};

const normalize = (value: string) =>
  value
    .normalize("NFKC")
    .toLocaleLowerCase("ko-KR")
    .replace(/[#·/_,.–—()\[\]{}:;!?'“”‘’]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const withSearchText = (record: Omit<SearchRecord, "searchText">): SearchRecord => ({
  ...record,
  searchText: normalize([
    record.date,
    record.time,
    record.section,
    record.category,
    record.source,
    record.title,
    record.summary,
    ...record.tags,
  ].join(" ")),
});

export function buildSearchIndex(source: Briefing[] = briefings) {
  return source.flatMap((briefing) => {
    const news = briefing.items.map((item, index) => withSearchText({
      id: `${briefing.id}-news-${index}`,
      briefingId: briefing.id,
      date: briefing.date,
      time: briefing.time,
      section: "주요 뉴스",
      category: item.category,
      source: getPublicSourceName(item.source),
      title: getDisplayArticleTitle(briefing.id, item.title, item.source),
      summary: getDisplayArticleSummary(briefing.id, item.summary, item.source),
      url: isPublicArticleUrl(item.url) ? item.url : undefined,
      tags: getArticleTags(item),
      rank: item.rank,
    }));

    const research = briefing.marketResearch.map((item, index) => withSearchText({
      id: `${briefing.id}-research-${index}`,
      briefingId: briefing.id,
      date: briefing.date,
      time: briefing.time,
      section: "글로벌 시장조사",
      category: "Global Research",
      source: item.source,
      title: getDisplayArticleTitle(briefing.id, item.title, item.source),
      summary: getDisplayArticleSummary(briefing.id, item.summary, item.source),
      url: isPublicArticleUrl(item.url) ? item.url : undefined,
      tags: getArticleTags(item),
      rank: item.rank,
    }));

    const blogs = briefing.techBlogs.map((item, index) => withSearchText({
      id: `${briefing.id}-blog-${index}`,
      briefingId: briefing.id,
      date: briefing.date,
      time: briefing.time,
      section: "Tech Blog",
      category: "Tech Channel",
      source: item.source,
      title: getDisplayArticleTitle(briefing.id, item.title, item.source),
      summary: getDisplayArticleSummary(briefing.id, item.summary, item.source),
      url: isPublicArticleUrl(item.url) ? item.url : undefined,
      tags: getArticleTags(item),
      rank: item.rank,
    }));

    return [...news, ...research, ...blogs];
  });
}

export function searchArticles(
  records: SearchRecord[],
  query: string,
  section: "전체" | SearchSection,
) {
  const terms = normalize(query).split(" ").filter(Boolean);

  return records.filter((record) => {
    if (section !== "전체" && record.section !== section) return false;
    return terms.every((term) => record.searchText.includes(term));
  });
}
