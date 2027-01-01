import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  REVIEWED_PUBLIC_COPY_START,
  getDisplayArticleSummary,
  getDisplayArticleTitle,
  isReviewedPublicBriefing,
} from "../lib/source-display.ts";

test("preserves reviewed attribution copy for snapshots on or after 2026-12-28-0900", () => {
  assert.equal(isReviewedPublicBriefing(REVIEWED_PUBLIC_COPY_START), true);
  assert.equal(isReviewedPublicBriefing("2027-01-01-1600"), true);
  assert.equal(isReviewedPublicBriefing("2026-12-27-1600"), false);

  const reviewedSummary =
    "TechNews는 Anthropic이 지난해 11월 소개한 사례를 분석함. Claude Mythos Preview가 연산 커널을 이식함.";
  const reviewedTitle = "TechNews: Anthropic 프리필 커널 AMD MI355X 이식";

  assert.equal(
    getDisplayArticleSummary("2027-01-01-1600", reviewedSummary, "TechNews"),
    reviewedSummary,
  );
  assert.equal(
    getDisplayArticleTitle("2027-01-01-1600", reviewedTitle, "TechNews"),
    reviewedTitle,
  );
});

test("strips legacy source/date prefixes identically for pre-2026-12-28-0900 briefings", () => {
  const legacySummary = "게시일: 2026-10-05. TechNews는 HBM4 패키징 수율 개선을 보도함.";
  const legacyTitle = "[TechNews] HBM4 패키징 수율 개선";

  assert.equal(
    getDisplayArticleSummary("2026-10-05-1400", legacySummary, "TechNews"),
    "HBM4 패키징 수율 개선을 보도함.",
  );
  assert.equal(
    getDisplayArticleTitle("2026-10-05-1400", legacyTitle, "TechNews"),
    "HBM4 패키징 수율 개선",
  );
});

test("enforces single-pass normalization: Home ArticleTable and search-index normalize once, SearchPage renders pre-normalized fields directly", async () => {
  const [homePage, articleTable, searchPage, searchIndex] = await Promise.all([
    readFile(new URL("../app/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../components/article-table.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/search/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../lib/search-index.ts", import.meta.url), "utf8"),
  ]);

  for (const [label, source] of [
    ["components/article-table.tsx", articleTable],
    ["lib/search-index.ts", searchIndex],
  ]) {
    assert.match(source, /\bgetDisplayArticleTitle\b/, `${label} must call getDisplayArticleTitle`);
    assert.match(source, /\bgetDisplayArticleSummary\b/, `${label} must call getDisplayArticleSummary`);
  }

  // SearchPage must NOT re-normalize already normalized SearchRecord fields.
  assert.doesNotMatch(searchPage, /\bgetPublicArticleTitle\b/);
  assert.doesNotMatch(searchPage, /\bgetPublicArticleSummary\b/);
  assert.doesNotMatch(searchPage, /\bgetDisplayArticleTitle\b/);
  assert.doesNotMatch(searchPage, /\bgetDisplayArticleSummary\b/);
  assert.match(searchPage, /<h2>\{item\.title\}<\/h2>/);
  assert.match(searchPage, /<p>\{item\.summary\}<\/p>/);
  assert.doesNotMatch(homePage, /const reviewed = selected\.id >=/, "cutoff must live in lib/public-display-constants.mjs");
});
