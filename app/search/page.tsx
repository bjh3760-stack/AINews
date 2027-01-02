"use client";

import { useDeferredValue, useMemo, useState } from "react";
import { ArrowUpRight, FileSearch, Search } from "lucide-react";
import { LoadStatusBanner } from "@/components/load-status-banner";
import { Input } from "@/components/ui/input";
import { SiteHeader } from "@/components/site-header";
import { SiteLink } from "@/components/site-link";
import searchBootstrapData from "@/data/generated/search-bootstrap.json";
import { useSearchIndex } from "@/hooks/use-search-index";
import {
  SEARCH_PAGE_SIZE,
  hydrateSearchRecords,
  searchArticles,
  type CompactSearchRecord,
  type SearchSection,
} from "@/lib/search-client";
import { isPublicArticleUrl } from "@/lib/source-display";

const searchBootstrap = searchBootstrapData as {
  totalCount: number;
  initialRecords: CompactSearchRecord[];
};
const initialHydrated = hydrateSearchRecords(searchBootstrap.initialRecords);

const sectionFilters: Array<"전체" | SearchSection> = [
  "전체",
  "주요 뉴스",
  "글로벌 시장조사",
  "Tech Blog",
];

export default function SearchPage() {
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const [section, setSection] = useState<"전체" | SearchSection>("전체");
  const [visibleCount, setVisibleCount] = useState(SEARCH_PAGE_SIZE);

  const {
    records,
    indexStatus,
    indexError,
    coldProgress,
    retryIndex,
  } = useSearchIndex(initialHydrated);

  const results = useMemo(
    () => searchArticles(records, deferredQuery, section),
    [records, deferredQuery, section],
  );

  const visibleResults = useMemo(
    () => results.slice(0, visibleCount),
    [results, visibleCount],
  );

  const indexLoaded = indexStatus === "ready";
  const isFetching = indexStatus === "loading" || indexStatus === "partial";
  const hasActiveFilter = deferredQuery.trim().length > 0 || section !== "전체";
  const totalArchiveCount = indexLoaded ? records.length : searchBootstrap.totalCount;
  const displayedMatchCount =
    !indexLoaded && !hasActiveFilter && indexStatus !== "error"
      ? searchBootstrap.totalCount
      : results.length;
  const loadedRemainingCount = Math.max(0, results.length - visibleResults.length);
  const remainingCount = Math.max(0, displayedMatchCount - visibleResults.length);
  const showLoadMore = indexStatus === "error" ? loadedRemainingCount > 0 : remainingCount > 0;

  const handleQueryChange = (nextQuery: string) => {
    setQuery(nextQuery);
    setVisibleCount(SEARCH_PAGE_SIZE);
  };

  const handleSectionChange = (nextSection: "전체" | SearchSection) => {
    setSection(nextSection);
    setVisibleCount(SEARCH_PAGE_SIZE);
  };

  const loadingBannerMessage = indexStatus === "partial"
    ? `최근 30일 포함 ${records.length}건 검색 가능 · 과거 아카이브(${coldProgress.loaded}/${coldProgress.total}개 월) 불러오는 중입니다. 완료 시 자동 갱신됩니다.`
    : hasActiveFilter
      ? `전체 아카이브(${totalArchiveCount}건) 검색 색인을 불러오는 중입니다. 현재 결과는 최신 ${initialHydrated.length}건 기준 임시 결과이며, 완료 시 자동 갱신됩니다.`
      : `전체 아카이브(${totalArchiveCount}건) 검색 색인을 불러오는 중입니다. 완료 전에는 최신 ${initialHydrated.length}건만 먼저 표시됩니다.`;

  return (
    <main className="briefing-app search-app">
      <SiteHeader active="search" />

      <section className="search-shell">
        <div className="search-intro">
          <span>BRIEFING ARCHIVE SEARCH</span>
          <h1>통합검색</h1>
          <p>주요 뉴스·글로벌 시장조사·Tech Blog의 제목, 본문, 출처와 태그를 한 번에 검색합니다.</p>
        </div>

        <div className="search-controls">
          <label className="search-input-wrap" htmlFor="archive-search">
            <Search size={23} aria-hidden="true" />
            <Input
              id="archive-search"
              type="search"
              value={query}
              onChange={(event) => handleQueryChange(event.target.value)}
              placeholder="예: HBM4, KV Cache, NVIDIA, QLC"
              autoComplete="off"
            />
          </label>

          <div className="search-section-filter" aria-label="검색 영역 필터">
            {sectionFilters.map((filter) => (
              <button
                key={filter}
                type="button"
                className={section === filter ? "active" : ""}
                onClick={() => handleSectionChange(filter)}
                aria-pressed={section === filter}
              >
                {filter}
              </button>
            ))}
          </div>
        </div>

        {isFetching && (
          <LoadStatusBanner
            variant="loading"
            dataStatus={indexStatus}
            message={loadingBannerMessage}
          />
        )}

        {indexStatus === "error" && indexError && (
          <LoadStatusBanner
            variant="error"
            dataStatus="error"
            message={indexError}
            onRetry={retryIndex}
          />
        )}

        <div
          className="search-result-heading"
          aria-live="polite"
          data-search-index-status={indexStatus}
        >
          <div>
            <strong>{displayedMatchCount}</strong>
            <span>
              {indexLoaded
                ? "건 검색됨"
                : indexStatus === "partial"
                  ? `건 검색됨 (${records.length}건 로드됨 · 과거 로딩 중)`
                  : indexStatus === "error"
                    ? `건 검색됨 (부분 로드 ${records.length}건 기준 · 일부 누락)`
                    : hasActiveFilter
                      ? `건 검색됨 (초기 ${initialHydrated.length}건 임시)`
                      : "건 (전체 색인 로딩 중)"}
            </span>
          </div>
          <p>
            {indexLoaded
              ? `전체 아카이브 ${totalArchiveCount}건`
              : isFetching
                ? `전체 아카이브 ${totalArchiveCount}건 색인 로딩 중...`
                : `현재 ${records.length}건만 검색됨 (전체 ${totalArchiveCount}건 미완료)`}
          </p>
        </div>

        {visibleResults.length > 0 ? (
          <>
            <div className="search-results">
              {visibleResults.map((item) => (
                <article className="search-result-card" key={item.id}>
                  <div className="search-result-meta">
                    <span>{item.section}</span>
                    <strong>{item.category}</strong>
                    <time>{item.date} · {item.time}</time>
                  </div>

                  <div className="search-result-body">
                    {isPublicArticleUrl(item.url) ? (
                      <a href={item.url} target="_blank" rel="noreferrer">
                        <h2>{item.title}</h2>
                        <ArrowUpRight size={18} aria-hidden="true" />
                      </a>
                    ) : (
                      <h2>{item.title}</h2>
                    )}
                    <div className="search-source">{item.source}</div>
                    <p>{item.summary}</p>
                    <div className="article-tags search-tags" aria-label="기사 태그">
                      <strong>#Tag</strong>
                      <div>
                        {item.tags.map((tag) => <span key={tag}>#{tag}</span>)}
                      </div>
                    </div>
                    <SiteLink className="briefing-backlink" href={`/?briefing=${item.briefingId}#news`}>
                      해당 브리핑 보기
                    </SiteLink>
                  </div>
                </article>
              ))}
            </div>

            {showLoadMore && (
              <div className="search-load-more-wrap">
                <button
                  type="button"
                  className="search-load-more"
                  disabled={!indexLoaded && indexStatus !== "error" && loadedRemainingCount === 0}
                  onClick={() => setVisibleCount((prev) => prev + SEARCH_PAGE_SIZE)}
                >
                  {indexLoaded
                    ? `${Math.min(SEARCH_PAGE_SIZE, remainingCount)}건 더 보기 (남은 ${remainingCount}건)`
                    : loadedRemainingCount > 0
                      ? `${Math.min(SEARCH_PAGE_SIZE, loadedRemainingCount)}건 더 보기 (로드된 결과 중 남은 ${loadedRemainingCount}건)`
                      : "전체 색인 불러오는 중..."}
                </button>
              </div>
            )}
          </>
        ) : isFetching ? (
          <div className="search-empty-state loading" role="status" aria-live="polite">
            <FileSearch size={30} aria-hidden="true" />
            <strong>전체 아카이브({totalArchiveCount}건)에서 검색 중입니다...</strong>
            <span>
              {indexStatus === "partial"
                ? `현재 로드된 ${records.length}건에는 일치 항목이 없으며, 과거 아카이브 로딩이 완료되면 결과가 자동으로 표시됩니다.`
                : `최신 ${initialHydrated.length}건에는 일치 항목이 없으며, 전체 색인 로딩이 완료되면 결과가 자동으로 표시됩니다.`}
            </span>
          </div>
        ) : indexStatus === "error" ? (
          <div className="search-empty-state error" role="alert">
            <FileSearch size={30} aria-hidden="true" />
            <strong>전체 검색 색인을 불러오지 못했습니다.</strong>
            <span>현재 {records.length}건에서만 검색되어 과거 기사가 누락될 수 있습니다.</span>
            <button
              type="button"
              className="status-retry-btn"
              onClick={retryIndex}
            >
              다시 시도
            </button>
          </div>
        ) : (
          <div className="search-empty-state">
            <FileSearch size={30} aria-hidden="true" />
            <strong>검색 결과가 없습니다.</strong>
            <span>업체명, 기술명 또는 제품명을 바꿔 검색해 보세요.</span>
          </div>
        )}
      </section>
    </main>
  );
}
