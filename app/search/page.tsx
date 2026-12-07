"use client";

import { useMemo, useState } from "react";
import { ArrowUpRight, FileSearch, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { SiteHeader } from "@/components/site-header";
import { SiteLink } from "@/components/site-link";
import {
  buildSearchIndex,
  searchArticles,
  type SearchSection,
} from "@/lib/search-index";
import {
  getPublicArticleTitle,
  getPublicArticleSummary,
  isPublicArticleUrl,
} from "@/lib/source-display";

const searchIndex = buildSearchIndex();
const sectionFilters: Array<"전체" | SearchSection> = [
  "전체",
  "주요 뉴스",
  "글로벌 시장조사",
  "Tech Blog",
];

export default function SearchPage() {
  const [query, setQuery] = useState("");
  const [section, setSection] = useState<"전체" | SearchSection>("전체");
  const results = useMemo(
    () => searchArticles(searchIndex, query, section),
    [query, section],
  );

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
              onChange={(event) => setQuery(event.target.value)}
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
                onClick={() => setSection(filter)}
                aria-pressed={section === filter}
              >
                {filter}
              </button>
            ))}
          </div>
        </div>

        <div className="search-result-heading" aria-live="polite">
          <div>
            <strong>{results.length}</strong>
            <span>건 검색됨</span>
          </div>
          <p>전체 아카이브 {searchIndex.length}건</p>
        </div>

        {results.length > 0 ? (
          <div className="search-results">
            {results.map((item) => (
              <article className="search-result-card" key={item.id}>
                <div className="search-result-meta">
                  <span>{item.section}</span>
                  <strong>{item.category}</strong>
                  <time>{item.date} · {item.time}</time>
                </div>

                <div className="search-result-body">
                  {isPublicArticleUrl(item.url) ? (
                    <a href={item.url} target="_blank" rel="noreferrer">
                      <h2>{getPublicArticleTitle(item.title, item.source)}</h2>
                      <ArrowUpRight size={18} aria-hidden="true" />
                    </a>
                  ) : (
                    <h2>{getPublicArticleTitle(item.title, item.source)}</h2>
                  )}
                  <div className="search-source">{item.source}</div>
                  <p>{getPublicArticleSummary(item.summary, item.source)}</p>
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
