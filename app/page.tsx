"use client";

import { useCallback, useMemo, useState } from "react";
import { Clock3, Radio, Sparkles } from "lucide-react";
import { ArchiveRail } from "@/components/archive-rail";
import { MainNewsTable, SectionArticleTable } from "@/components/article-table";
import { FilterBar, MultiRowFilterBar } from "@/components/filter-bar";
import { LoadStatusBanner } from "@/components/load-status-banner";
import { SiteHeader } from "@/components/site-header";
import homeBootstrapData from "@/data/generated/home-bootstrap.json";
import { useBriefingLoader } from "@/hooks/use-briefing-loader";
import {
  activeResearchSources,
  getActiveResearchItems,
  getNewsGroupCounts,
  getPublicItemCount,
  getResearchCounts,
  getTechBlogCounts,
  getTechBlogSourceRows,
  getVisibleItems,
  newsGroups,
  techSourcesFor,
  usesCurrentSourcePolicy,
} from "@/lib/briefing-selectors";
import type { BriefingManifestEntry, PublicBriefing } from "@/lib/briefing-types";
import { seedBriefingCache } from "@/lib/public-data-client";
import { getPublicExecutiveSummary } from "@/lib/source-display";

const researchSources = ["전체", ...activeResearchSources];
const groupFilters = ["전체", ...newsGroups];

const homeBootstrap = homeBootstrapData as {
  latestBriefing: PublicBriefing;
  manifest: BriefingManifestEntry[];
};
const latestBriefing = homeBootstrap.latestBriefing;
const manifest = homeBootstrap.manifest;

seedBriefingCache(latestBriefing);

export default function Home() {
  const [selectedId, setSelectedId] = useState(latestBriefing.id);
  const [newsGroup, setNewsGroup] = useState("전체");
  const [researchSource, setResearchSource] = useState("전체");
  const [techBlogSource, setTechBlogSource] = useState("전체");

  const resetFilters = useCallback(() => {
    setNewsGroup("전체");
    setResearchSource("전체");
    setTechBlogSource("전체");
  }, []);

  const {
    selected,
    loadingId,
    loadError,
    getBriefingHref,
    selectBriefing,
    retrySelectedBriefing,
  } = useBriefingLoader({
    latestBriefing,
    manifest,
    selectedId,
    setSelectedId,
    onResetFilters: resetFilters,
  });

  const currentSourcePolicy = usesCurrentSourcePolicy(selected);
  const activeTechBlogSources = techSourcesFor(selected);
  const techBlogSourceRows = getTechBlogSourceRows(selected);

  const visibleItems = useMemo(() => getVisibleItems(selected.items), [selected.items]);
  const groupCounts = useMemo(() => getNewsGroupCounts(visibleItems), [visibleItems]);
  const filteredItems = useMemo(
    () => visibleItems.filter((item) => newsGroup === "전체" || item.newsGroup === newsGroup),
    [visibleItems, newsGroup],
  );

  const activeResearchItems = useMemo(() => getActiveResearchItems(selected), [selected]);
  const researchCounts = useMemo(() => getResearchCounts(activeResearchItems), [activeResearchItems]);
  const filteredResearch = useMemo(
    () => activeResearchItems.filter(
      (item) => researchSource === "전체" || item.source === researchSource,
    ),
    [activeResearchItems, researchSource],
  );

  const techBlogCounts = useMemo(
    () => getTechBlogCounts(selected.techBlogs, activeTechBlogSources),
    [selected, activeTechBlogSources],
  );
  const filteredTechBlogs = useMemo(
    () => selected.techBlogs.filter(
      (item) => activeTechBlogSources.includes(item.source)
        && (techBlogSource === "전체" || item.source === techBlogSource),
    ),
    [selected, techBlogSource, activeTechBlogSources],
  );

  const publicItemCount = getPublicItemCount(selected);

  return (
    <main className="briefing-app">
      <SiteHeader active="briefings" />

      <div className="app-grid">
        <ArchiveRail
          entries={manifest}
          selectedId={selectedId}
          onSelect={selectBriefing}
          getHref={getBriefingHref}
        />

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

          {loadingId && (
            <LoadStatusBanner
              variant="loading"
              message={`브리핑(${loadingId})을 불러오는 중입니다...`}
            />
          )}
          {loadError && (
            <LoadStatusBanner
              variant="error"
              message={loadError}
              onRetry={retrySelectedBriefing}
            />
          )}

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
                        <span>{currentSourcePolicy ? "MAIN NEWS" : "TEXT TABLE"}</span>
                        {currentSourcePolicy ? (
                          <h2>Main News</h2>
                        ) : (
                          <h2>AI·Memory·Storage 주요 뉴스</h2>
                        )}
                      </div>
                    </div>

                    <FilterBar
                      className="category-filter"
                      ariaLabel="뉴스 상위 그룹 필터"
                      options={groupFilters}
                      selected={newsGroup}
                      totalCount={visibleItems.length}
                      counts={groupCounts}
                      onSelect={setNewsGroup}
                    />

                    <MainNewsTable briefingId={selected.id} items={filteredItems} />
                  </section>

                  <section className="news-section tech-blog-section">
                    <div className="news-heading">
                      <div>
                        <span>TECH BLOG</span>
                        <h2>Tech Blog</h2>
                      </div>
                    </div>

                    <MultiRowFilterBar
                      gridClassName="tech-blog-filter-grid"
                      rowClassName="category-filter tech-blog-filter tech-blog-filter-row"
                      ariaLabel="Tech Blog 출처 필터"
                      currentSourcePolicy={currentSourcePolicy}
                      rows={techBlogSourceRows}
                      selected={techBlogSource}
                      totalCount={selected.techBlogs.length}
                      counts={techBlogCounts}
                      onSelect={setTechBlogSource}
                    />

                    <SectionArticleTable
                      briefingId={selected.id}
                      items={filteredTechBlogs}
                      wrapperClassName="news-table tech-blog-table"
                      sourceCellClassName="tech-blog-source-cell"
                      kickerLabel="TECH BLOG"
                      keyPrefix="tech-blog"
                    />
                  </section>

                  <section className="news-section market-research-section">
                    <div className="news-heading">
                      <div>
                        <span>{currentSourcePolicy || selected.id === "2026-10-16-0900" ? "GLOBAL MARKET RESEARCH" : "GLOBAL RESEARCH"}</span>
                        {currentSourcePolicy ? (
                          <h2>Global Market Research</h2>
                        ) : (
                          <h2>글로벌 시장조사</h2>
                        )}
                      </div>
                    </div>

                    <FilterBar
                      className="category-filter research-filter"
                      ariaLabel="시장조사 출처 필터"
                      options={researchSources}
                      selected={researchSource}
                      totalCount={activeResearchItems.length}
                      counts={researchCounts}
                      onSelect={setResearchSource}
                    />

                    <SectionArticleTable
                      briefingId={selected.id}
                      items={filteredResearch}
                      wrapperClassName="news-table research-table"
                      sourceCellClassName="research-source-cell"
                      kickerLabel={selected.id === "2026-10-16-0900" ? "GLOBAL MARKET RESEARCH" : "GLOBAL RESEARCH"}
                      keyPrefix="research"
                    />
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
