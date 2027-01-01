import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("narrows only Tech Blog and keeps Main News plus Global Market Research visible", async () => {
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  const css = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");
  const expectedTechOrder = [
    "Samsung Semiconductor", "SK hynix", "Micron", "CXMT", "Kioxia", "Sandisk",
  ];
  const start = page.indexOf("const approvedTechBlogSources = [");
  const end = page.indexOf("];", start);
  const techSourceBlock = page.slice(start, end);

  let cursor = -1;
  for (const source of expectedTechOrder) {
    const next = techSourceBlock.indexOf(`\"${source}\"`);
    assert.ok(next > cursor, `${source} must follow the requested order`);
    cursor = next;
  }
  assert.doesNotMatch(techSourceBlock, /Tom's Hardware/);

  assert.match(page, /const legacyTechBlogSources = \[/);
  assert.match(page, /usesCurrentSourcePolicy\(briefing\) \? approvedTechBlogSources : legacyTechBlogSources/);
  assert.match(page, /<h2>Tech Blog<\/h2>/);
  assert.match(page, /<h2>AI·Memory·Storage 주요 뉴스<\/h2>/);
  assert.match(page, /<h2>글로벌 시장조사<\/h2>/);
  assert.doesNotMatch(page, /!currentSourcePolicy && <section className="news-section" id="news">/);
  assert.doesNotMatch(page, /!currentSourcePolicy && <section className="news-section market-research-section">/);
  assert.match(page, /currentSourcePolicy\s*\?\s*\[techBlogSources\]/);
  assert.match(page, /techBlogSources\.slice\(0, 6\)/);
  assert.match(page, /techBlogSources\.slice\(6, 12\)/);
  assert.match(page, /techBlogSources\.slice\(12\)/);
  assert.match(page, /rowIndex > 0/);
  assert.match(page, /className="tech-blog-filter-spacer"/);
  assert.match(css, /\.tech-blog-filter-spacer\s*\{[^}]*visibility:\s*hidden/s);
  assert.doesNotMatch(techSourceBlock, /Oracle|Alibaba|ZhipuAI/);
  assert.equal(expectedTechOrder.length, 6);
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
