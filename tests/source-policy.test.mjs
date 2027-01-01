import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  APPROVED_GLOBAL_RESEARCH_SOURCES,
  APPROVED_TECH_BLOG_SOURCES,
  LEGACY_TECH_BLOG_SOURCES,
} from "../lib/public-display-constants.mjs";

test("narrows only Tech Blog and keeps Main News plus Global Market Research visible", async () => {
  const [page, selectors, filterBar, css] = await Promise.all([
    readFile(new URL("../app/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../lib/briefing-selectors.ts", import.meta.url), "utf8"),
    readFile(new URL("../components/filter-bar.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/globals.css", import.meta.url), "utf8"),
  ]);
  const expectedTechOrder = [
    "Samsung Semiconductor", "SK hynix", "Micron", "CXMT", "Kioxia", "Sandisk",
  ];

  assert.deepEqual([...APPROVED_TECH_BLOG_SOURCES], expectedTechOrder);
  assert.deepEqual([...APPROVED_GLOBAL_RESEARCH_SOURCES], [
    "TrendForce", "Omdia", "SemiAnalysis", "TechInsights",
  ]);
  assert.ok(!APPROVED_TECH_BLOG_SOURCES.includes("Tom's Hardware"));
  assert.ok(!APPROVED_TECH_BLOG_SOURCES.some((s) => /Oracle|Alibaba|ZhipuAI/.test(s)));
  assert.equal(APPROVED_TECH_BLOG_SOURCES.length, 6);
  assert.equal(LEGACY_TECH_BLOG_SOURCES.length, 16);

  assert.match(selectors, /usesCurrentSourcePolicy\(briefing\)\s*\?\s*approvedTechBlogSources\s*:\s*legacyTechBlogSources/);
  assert.match(selectors, /currentSourcePolicy\s*\?\s*\[techBlogSources\]/);
  assert.match(selectors, /techBlogSources\.slice\(0, 6\)/);
  assert.match(selectors, /techBlogSources\.slice\(6, 12\)/);
  assert.match(selectors, /techBlogSources\.slice\(12\)/);
  assert.match(page, /<h2>Tech Blog<\/h2>/);
  assert.match(page, /<h2>AI·Memory·Storage 주요 뉴스<\/h2>/);
  assert.match(page, /<h2>글로벌 시장조사<\/h2>/);
  assert.doesNotMatch(page, /!currentSourcePolicy && <section className="news-section" id="news">/);
  assert.doesNotMatch(page, /!currentSourcePolicy && <section className="news-section market-research-section">/);
  assert.match(filterBar, /rowIndex > 0/);
  assert.match(filterBar, /className="tech-blog-filter-spacer"/);
  assert.match(css, /\.tech-blog-filter-spacer\s*\{[^}]*visibility:\s*hidden/s);
});

test("limits the desktop archive to a scrollable viewport", async () => {
  const css = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");
  assert.match(css, /\.archive-rail nav\s*\{[^}]*max-height:\s*calc\(100vh - 155px\)/s);
  assert.match(css, /\.archive-rail nav\s*\{[^}]*overflow-y:\s*auto/s);
});

test("shows the selected archive snapshot date and time", async () => {
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  const headerStart = page.indexOf('<div className="briefing-header">');
  const headerEnd = page.indexOf('<div className="briefing-layout">', headerStart);
  const header = page.slice(headerStart, headerEnd);

  assert.match(header, /LATEST BRIEFING/);
  assert.match(header, /selected\.date/);
  assert.match(header, /selected\.time/);
  assert.match(header, /AI · Memory · Storage Intelligence/);
  assert.doesNotMatch(header, /latestBriefing\.window/);
  assert.doesNotMatch(header, /selected\.(?:window|status)/);
  assert.match(page, /useState\(latestBriefing\.id\)/);
});
