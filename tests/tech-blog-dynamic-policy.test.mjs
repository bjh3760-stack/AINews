import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const collectorUrl = new URL("../scripts/tech-blog-source-audit.py", import.meta.url);
const runbookUrl = new URL("../docs/tech-blog-dynamic-source-runbook.md", import.meta.url);

test("dynamic Tech Blog collector keeps the six approved official listing paths and refuses false zero", async () => {
  const [collector, runbook] = await Promise.all([
    readFile(collectorUrl, "utf8"),
    readFile(runbookUrl, "utf8"),
  ]);

  for (const url of [
    "https://semiconductor.samsung.com/news-events/tech-blog/",
    "https://news.skhynix.com/en/category/tech-and-ai/",
    "https://www.micron.com/about/blog",
    "https://www.cxmt.com/en/news.html",
    "https://www.kioxia.com/en-jp/news.html",
    "https://www.sandisk.com/company/newsroom",
  ]) {
    assert.match(collector, new RegExp(url.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    assert.match(runbook, new RegExp(url.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  }

  assert.match(collector, /range\(1, 6\)/);
  assert.match(collector, /RENDER_REQUIRED/);
  assert.match(collector, /json-ld:datePublished/);
  assert.match(collector, /article:published_time/);
  assert.match(collector, /PARTIAL_BOUNDARY_MISSING/);
  assert.match(runbook, /not.*evidence of zero news/i);
});

test("2026-10-14 repair publishes the two previously missed verified first-party items once", async () => {
  const source = await readFile(new URL("../data/briefings.ts", import.meta.url), "utf8");
  const huawei = "https://www.huawei.com/en/news/2026/10/ubbf2026-aicentric";
  const sandisk = "https://www.sandisk.com/company/newsroom/press-releases/2026/2026-10-13-sandisk-introduces-sandisk-guardian-series-high-endurance-storage-for-dash-cams-and-home-security-cameras";

  assert.equal(source.split(huawei).length - 1, 1);
  assert.equal(source.split(sandisk).length - 1, 1);
});
