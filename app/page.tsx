"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Archive,
  CalendarDays,
  Clock3,
  Radio,
  Sparkles,
} from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { briefings } from "@/data/combined-briefings";
import { getArticleTags, type TaggableArticle } from "@/lib/article-tags";
import {
  getPublicExecutiveSummary,
  getPublicArticleTitle,
  getPublicArticleSummary,
  getPublicSourceName,
  isPublicArticleUrl,
} from "@/lib/source-display";
import { SiteHeader } from "@/components/site-header";

const categoryShort: Record<string, string> = {
  일반: "일반",
  China: "China",
  "Physical AI/Automotive": "Physical AI/Automotive",
  "AI Model / Agent": "AI·Agent",
  "GPU / ASIC / Compute": "GPU·ASIC",
  "DC / Network / Power": "DC·Network",
  "Memory / HBM / DRAM": "Memory",
  "Storage / NAND / SSD": "Storage",
  "China AI / Industry": "China AI",
  "Physical AI / Automotive": "Physical AI/Automotive",
};

const newsGroups = ["일반", "China", "Physical AI/Automotive"] as const;

const getNewsGroup = (category: string) => {
  if (category === "China") return "China";
  if (category === "China AI / Industry") return "China";
  if (category === "Physical AI/Automotive") return "Physical AI/Automotive";
  if (category === "Physical AI / Automotive") return "Physical AI/Automotive";
  return "일반";
};

const getVisibleItems = (items: (typeof briefings)[number]["items"]) =>
  newsGroups.flatMap((newsGroup) =>
    items
      .filter((item) => getNewsGroup(item.category) === newsGroup)
      .sort((a, b) => a.rank - b.rank)
      .slice(0, 5)
      .map((item, index) => ({ ...item, newsGroup, displayRank: index + 1 })),
  );

const getVisibleItemCount = (items: (typeof briefings)[number]["items"]) =>
  getVisibleItems(items).length;

const ArticleTags = ({ item }: { item: TaggableArticle }) => (
  <div className="article-tags" aria-label="기사 태그">
    <strong>#Tag</strong>
    <div>
      {getArticleTags(item).map((tag) => (
        <span key={tag}>#{tag}</span>
      ))}
    </div>
  </div>
);

const ArticlePublicationDate = ({ value }: { value?: string }) =>
  value ? <time className="block text-xs text-muted-foreground" dateTime={value}>{value}</time> : null;

const activeResearchSources = [
  "TrendForce",
  "Omdia",
  "SemiAnalysis",
  "TechInsights",
] as const;

const researchSources = ["전체", ...activeResearchSources];

const legacyTechBlogSources = [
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
] as const;

const approvedTechBlogSources = [
  "Samsung Semiconductor",
  "SK hynix",
  "Micron",
  "CXMT",
  "Kioxia",
  "Sandisk",
] as const;

const currentSourcePolicyStart = "2026-11-20-0900";
const usesCurrentSourcePolicy = (briefing: (typeof briefings)[number]) =>
  briefing.id.localeCompare(currentSourcePolicyStart) >= 0;
const techSourcesFor = (briefing: (typeof briefings)[number]): readonly string[] =>
  usesCurrentSourcePolicy(briefing) ? approvedTechBlogSources : legacyTechBlogSources;

const getPublicItemCount = (briefing: (typeof briefings)[number]) =>
  getVisibleItemCount(briefing.items)
  + briefing.techBlogs.filter((item) =>
    techSourcesFor(briefing).includes(item.source),
  ).length
  + briefing.marketResearch.filter((item) =>
    activeResearchSources.includes(item.source as (typeof activeResearchSources)[number]),
  ).length;

const completedBriefings = briefings.filter((briefing) => briefing.status !== "PENDING");
const latestBriefing = completedBriefings.reduce(
  (latest, candidate) => candidate.id.localeCompare(latest.id) > 0 ? candidate : latest,
  completedBriefings[0] ?? briefings[0],
);

export default function Home() {
  const [selectedId, setSelectedId] = useState(latestBriefing.id);
  const [newsGroup, setNewsGroup] = useState("전체");
  const [researchSource, setResearchSource] = useState("전체");
  const [techBlogSource, setTechBlogSource] = useState("전체");
  const selected = briefings.find((briefing) => briefing.id === selectedId) ?? briefings[0];
  const currentSourcePolicy = usesCurrentSourcePolicy(selected);
  const activeTechBlogSources = techSourcesFor(selected);
  const techBlogSources = ["전체", ...activeTechBlogSources];
  const techBlogSourceRows = currentSourcePolicy
    ? [techBlogSources]
    : [techBlogSources.slice(0, 6), techBlogSources.slice(6, 12), techBlogSources.slice(12)];
  const dates = Array.from(new Set(briefings.map((briefing) => briefing.date)));
  const visibleItems = useMemo(() => getVisibleItems(selected.items), [selected.items]);
  const groupFilters = ["전체", ...newsGroups];
  const groupCounts = useMemo(
    () => Object.fromEntries(
      newsGroups.map((itemGroup) => [
        itemGroup,
        visibleItems.filter((item) => item.newsGroup === itemGroup).length,
      ]),
    ) as Record<string, number>,
    [visibleItems],
  );
  const filteredItems = useMemo(
    () => visibleItems.filter((item) => newsGroup === "전체" || item.newsGroup === newsGroup),
    [visibleItems, newsGroup],
  );
  const activeResearchItems = useMemo(
    () => selected.marketResearch.filter((item) =>
      activeResearchSources.includes(item.source as (typeof activeResearchSources)[number]),
    ),
    [selected],
  );
  const researchCounts = useMemo(
    () => Object.fromEntries(
      activeResearchSources.map((source) => [
        source,
        activeResearchItems.filter((item) => item.source === source).length,
      ]),
    ) as Record<string, number>,
    [activeResearchItems],
  );
  const filteredResearch = useMemo(
    () => activeResearchItems.filter(
      (item) => researchSource === "전체" || item.source === researchSource,
    ),
    [activeResearchItems, researchSource],
  );
  const techBlogCounts = useMemo(
    () => Object.fromEntries(
      activeTechBlogSources.map((source) => [
        source,
        selected.techBlogs.filter((item) => item.source === source).length,
      ]),
    ) as Record<string, number>,
    [selected],
  );
  const filteredTechBlogs = useMemo(
    () => selected.techBlogs.filter(
      (item) => activeTechBlogSources.includes(item.source)
        && (techBlogSource === "전체" || item.source === techBlogSource),
    ),
    [selected, techBlogSource, activeTechBlogSources],
  );
  const publicItemCount = getPublicItemCount(selected);

  useEffect(() => {
    const requestedId = new URLSearchParams(window.location.search).get("briefing");
    if (requestedId && briefings.some((briefing) => briefing.id === requestedId)) {
      const frame = window.requestAnimationFrame(() => setSelectedId(requestedId));
      return () => window.cancelAnimationFrame(frame);
    }
  }, []);

  const selectBriefing = (id: string) => {
    setSelectedId(id);
    setNewsGroup("전체");
    setResearchSource("전체");
    setTechBlogSource("전체");
  };

  return (
    <main className="briefing-app">
      <SiteHeader active="briefings" />

      <div className="app-grid">
        <aside className="archive-rail">
          <div className="archive-heading">
            <div>
              <Archive size={16} />
              <strong>BRIEFING DB</strong>
            </div>
            <span>{briefings.length} snapshots</span>
          </div>

          <nav aria-label="날짜와 시간별 브리핑">
            {dates.map((date) => (
              <section className="archive-date" key={date}>
                <div className="date-row">
                  <CalendarDays size={14} />
                  <strong>{date}</strong>
                  <span>{briefings.find((item) => item.date === date)?.weekday}</span>
                </div>
                <div className="time-list">
                  {briefings
                    .filter((briefing) => briefing.date === date)
                    .map((briefing) => (
                      <button
                        key={briefing.id}
                        className={briefing.id === selected.id ? "time-tab active" : "time-tab"}
                        onClick={() => selectBriefing(briefing.id)}
                        aria-pressed={briefing.id === selected.id}
                      >
                        <span className="timeline-dot" />
                        <Clock3 size={13} />
                        <strong>{briefing.time}</strong>
                        <small>{getPublicItemCount(briefing)}건</small>
                      </button>
                    ))}
                </div>
              </section>
            ))}
          </nav>

        </aside>

        <section className="main-panel">
          <div className="briefing-header">
            <div>
              <div className="briefing-kicker">
                <Radio size={14} />
                LATEST BRIEFING
              </div>
              <h1>{selected.date} <span>{selected.time}</span></h1>
              <p>AI · Memory · Storage Intelligence</p>
            </div>
          </div>

          <div className="briefing-layout">
            <div className="primary-column">
              {selected.status === "PENDING" ? (
                <section className="pending-state">
                  <div className="pending-icon"><Clock3 size={28} /></div>
                  <span>WAITING FOR 14:00 KST</span>
                  <h2>14:00 브리핑은 아직 수집 전입니다</h2>
                  <p>신규 기사 없음</p>
                </section>
              ) : (
                <>
                  <section className="executive-card">
                    <div className="section-title">
                      <div><Sparkles size={19} /><span>EXECUTIVE SUMMARY</span></div>
                      <small>총 {publicItemCount}건</small>
                    </div>
                    <ol>
                      {getPublicExecutiveSummary(selected.executiveSummary).map((summary, index) => (
                        <li key={summary}>
                          <span>0{index + 1}</span>
                          <p>{summary}</p>
                        </li>
                      ))}
                    </ol>
                  </section>

                  <section className="news-section" id="news">
                    <div className="news-heading">
                      <div>
                        <span>{usesCurrentSourcePolicy(selected) ? "MAIN NEWS" : "TEXT TABLE"}</span>
                        {usesCurrentSourcePolicy(selected) ? (
                          <h2>Main News</h2>
                        ) : (
                          <h2>AI·Memory·Storage 주요 뉴스</h2>
                        )}
                      </div>
                    </div>

                    <div className="category-filter" aria-label="뉴스 상위 그룹 필터">
                      {groupFilters.map((item) => (
                        <button
                          key={item}
                          onClick={() => setNewsGroup(item)}
                          className={newsGroup === item ? "active" : ""}
                          aria-pressed={newsGroup === item}
                        >
                          {item === "전체"
                            ? `전체 · ${visibleItems.length}`
                            : `${item} · ${groupCounts[item] ?? 0}`}
                        </button>
                      ))}
                    </div>

                    <div className="news-table">
                      <Table>
                        <colgroup>
                          <col className="table-source-column" />
                          <col className="table-story-column" />
                        </colgroup>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Category / Source</TableHead>
                            <TableHead>Title / 핵심 내용</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {filteredItems.map((item) => (
                            <TableRow key={`${selected.id}-${item.newsGroup}-${item.category}-${item.displayRank}-${item.url ?? item.title}`}>
                              <TableCell className="source-cell">
                                <span>{categoryShort[item.category]}</span>
                                {isPublicArticleUrl(item.url) ? (
                                  <a href={item.url} target="_blank" rel="noreferrer">
                                    {getPublicSourceName(item.source)}
                                  </a>
                                ) : (
                                  <strong>{getPublicSourceName(item.source)}</strong>
                                )}
                                <ArticlePublicationDate value={item.publicationDate} />
                              </TableCell>
                              <TableCell className="story-cell">
                                {isPublicArticleUrl(item.url) ? (
                                  <a
                                    className="story-title-link"
                                    href={item.url}
                                    target="_blank"
                                    rel="noreferrer"
                                    aria-label={`${getPublicArticleTitle(item.title, item.source)} 원문 열기`}
                                  >
                                    {getPublicArticleTitle(item.title, item.source)}
                                  </a>
                                ) : (
                                  <strong className="story-title-text">{getPublicArticleTitle(item.title, item.source)}</strong>
                                )}
                                <p>{getPublicArticleSummary(item.summary, item.source)}</p>
                                <ArticleTags item={item} />
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  </section>

                  <section className="news-section tech-blog-section">
                    <div className="news-heading">
                      <div>
                        <span>TECH BLOG</span>
                        <h2>Tech Blog</h2>
                      </div>
                    </div>

                    <div className="tech-blog-filter-grid" aria-label="Tech Blog 출처 필터">
                      {techBlogSourceRows.map((sources, rowIndex) => (
                        <div
                          className="category-filter tech-blog-filter tech-blog-filter-row"
                          role="group"
                          aria-label={currentSourcePolicy ? "Tech Blog 출처 필터" : `Tech Blog 출처 필터 ${rowIndex + 1}열`}
                          key={`tech-blog-filter-row-${rowIndex + 1}`}
                        >
                          {rowIndex > 0 && (
                            <button
                              type="button"
                              className="tech-blog-filter-spacer"
                              tabIndex={-1}
                              aria-hidden="true"
                              disabled
                            >
                              {`전체 · ${selected.techBlogs.length}`}
                            </button>
                          )}
                          {sources.map((source) => (
                            <button
                              type="button"
                              key={source}
                              onClick={() => setTechBlogSource(source)}
                              className={techBlogSource === source ? "active" : ""}
                              aria-pressed={techBlogSource === source}
                            >
                              {source === "전체"
                                ? `전체 · ${selected.techBlogs.length}`
                                : `${source} · ${techBlogCounts[source] ?? 0}`}
                            </button>
                          ))}
                        </div>
                      ))}
                    </div>

                    <div className="news-table tech-blog-table">
                      {filteredTechBlogs.length > 0 ? (
                        <Table>
                          <colgroup>
                            <col className="table-source-column" />
                            <col className="table-story-column" />
                          </colgroup>
                          <TableHeader>
                            <TableRow>
                              <TableHead>Source</TableHead>
                              <TableHead>Title / 핵심 내용</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {filteredTechBlogs.map((item) => (
                              <TableRow key={`${selected.id}-tech-blog-${item.source}-${item.rank}`}>
                                <TableCell className="tech-blog-source-cell">
                                  <span>TECH BLOG</span>
                                  <a href={item.url} target="_blank" rel="noreferrer">{item.source}</a>
                                  <ArticlePublicationDate value={item.publicationDate} />
                                </TableCell>
                                <TableCell className="story-cell research-story-cell">
                                  <a
                                    className="story-title-link"
                                    href={item.url}
                                    target="_blank"
                                    rel="noreferrer"
                                    aria-label={`${getPublicArticleTitle(item.title, item.source)} 원문 열기`}
                                  >
                                    {getPublicArticleTitle(item.title, item.source)}
                                  </a>
                                  <p>{getPublicArticleSummary(item.summary, item.source)}</p>
                                  <ArticleTags item={item} />
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      ) : null}
                    </div>
                  </section>

                  <section className="news-section market-research-section">
                    <div className="news-heading">
                      <div>
                        <span>{usesCurrentSourcePolicy(selected) || selected.id === "2026-10-16-0900" ? "GLOBAL MARKET RESEARCH" : "GLOBAL RESEARCH"}</span>
                        {usesCurrentSourcePolicy(selected) ? (
                          <h2>Global Market Research</h2>
                        ) : (
                          <h2>글로벌 시장조사</h2>
                        )}
                      </div>
                    </div>

                    <div className="category-filter research-filter" aria-label="시장조사 출처 필터">
                      {researchSources.map((source) => (
                        <button
                          key={source}
                          onClick={() => setResearchSource(source)}
                          className={researchSource === source ? "active" : ""}
                          aria-pressed={researchSource === source}
                        >
                          {source === "전체"
                            ? `전체 · ${activeResearchItems.length}`
                            : `${source} · ${researchCounts[source] ?? 0}`}
                        </button>
                      ))}
                    </div>

                    <div className="news-table research-table">
                      {filteredResearch.length > 0 ? (
                        <Table>
                          <colgroup>
                            <col className="table-source-column" />
                            <col className="table-story-column" />
                          </colgroup>
                          <TableHeader>
                            <TableRow>
                              <TableHead>Source</TableHead>
                              <TableHead>Title / 핵심 내용</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {filteredResearch.map((item) => (
                              <TableRow key={`${selected.id}-research-${item.source}-${item.rank}`}>
                                <TableCell className="research-source-cell">
                                  <span>{selected.id === "2026-10-16-0900" ? "GLOBAL MARKET RESEARCH" : "GLOBAL RESEARCH"}</span>
                                  <a href={item.url} target="_blank" rel="noreferrer">{item.source}</a>
                                  <ArticlePublicationDate value={item.publicationDate} />
                                </TableCell>
                                <TableCell className="story-cell research-story-cell">
                                  <a
                                    className="story-title-link"
                                    href={item.url}
                                    target="_blank"
                                    rel="noreferrer"
                                    aria-label={`${getPublicArticleTitle(item.title, item.source)} 원문 열기`}
                                  >
                                    {getPublicArticleTitle(item.title, item.source)}
                                  </a>
                                  <p>{getPublicArticleSummary(item.summary, item.source)}</p>
                                  <ArticleTags item={item} />
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      ) : null}
                    </div>
                  </section>

                </>
              )}
            </div>
          </div>

          <footer>
            <div>AI Tech Daily Brief <span>×</span> Storage Intelligence</div>
            <span>Briefing Archive</span>
          </footer>
        </section>
      </div>
    </main>
  );
}
