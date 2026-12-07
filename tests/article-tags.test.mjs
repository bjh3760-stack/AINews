import assert from "node:assert/strict";
import test, { after } from "node:test";
import { createServer } from "vite";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const vite = await createServer({
  appType: "custom",
  configFile: false,
  root,
  resolve: { alias: { "@": root } },
  server: { middlewareMode: true },
});

after(async () => {
  await vite.close();
});

test("creates five distinct company and technology tags", async () => {
  const { getArticleTags } = await vite.ssrLoadModule("/lib/article-tags.ts");
  const tags = getArticleTags({
    source: "EET China / Samsung",
    title: "Samsung, zHBM·zNAND-O 2028년 Roadmap 공개",
    summary: "AI Data Center용 HBM과 NAND 기반 Storage 계층을 함께 제시함.",
    implication: "Memory와 Storage의 공동 설계가 확대됨.",
    category: "Memory / HBM / DRAM",
  });

  assert.equal(tags.length, 5);
  assert.equal(new Set(tags).size, 5);
  assert.ok(tags.includes("Samsung"));
  assert.ok(tags.includes("HBM"));
  assert.ok(tags.includes("NAND·SSD"));
});

test("excludes publishers and keeps companies named in the article", async () => {
  const { getArticleTags } = await vite.ssrLoadModule("/lib/article-tags.ts");
  const tags = getArticleTags({
    source: "Reuters",
    title: "Qualcomm·Amazon, AI Data Center Chip 장기계약",
    summary: "Reuters는 Qualcomm과 Amazon의 장기 공급계약을 보도함.",
    implication: "AI Infrastructure 조달이 확대됨.",
  });

  assert.equal(tags.length, 5);
  assert.ok(tags.includes("Qualcomm"));
  assert.ok(tags.includes("Amazon"));
  assert.ok(!tags.includes("Reuters"));
});

test("does not turn a source-only company into a tag", async () => {
  const { getArticleTags } = await vite.ssrLoadModule("/lib/article-tags.ts");
  const tags = getArticleTags({
    source: "NVIDIA",
    title: "Rust로 GPU Kernel을 직접 작성하는 두 경로 공개",
    summary: "Rust Compiler와 CUDA Tile IR을 활용함.",
  });

  assert.ok(!tags.includes("NVIDIA"));
  assert.ok(tags.includes("GPU"));
});

test("keeps an explicitly supplied company even before it has a dictionary rule", async () => {
  const { getArticleTags } = await vite.ssrLoadModule("/lib/article-tags.ts");
  const tags = getArticleTags({
    source: "Reuters",
    companies: ["NewCo AI"],
    title: "NewCo AI, 고용량 Storage Platform 공개",
    summary: "AI Data Center의 장기 보존 계층을 확장함.",
  });

  assert.equal(tags[0], "NewCoAI");
  assert.ok(!tags.includes("Reuters"));
});

test("tags every collected article with five unique terms", async () => {
  const [{ getArticleTags }, { briefings }] = await Promise.all([
    vite.ssrLoadModule("/lib/article-tags.ts"),
    vite.ssrLoadModule("/data/briefings.ts"),
  ]);

  const articles = briefings.flatMap((briefing) => [
    ...briefing.items,
    ...briefing.marketResearch,
    ...briefing.techBlogs,
  ]);

  assert.ok(articles.length > 0);
  const forbiddenPublishers = new Set([
    "Reuters", "TomsHardware", "TechInsights", "SemiAnalysis", "TrendForce",
    "Inspectrum", "Gartner", "Omdia", "IDC", "UBS", "SMBC",
  ]);
  for (const article of articles) {
    const tags = getArticleTags(article);
    assert.equal(tags.length, 5, article.title);
    assert.equal(new Set(tags).size, 5, article.title);
    assert.ok(tags.every((tag) => !forbiddenPublishers.has(tag)), article.title);
  }
});

test("recognizes the expanded tech-blog publishers", async () => {
  const { getArticleTags } = await vite.ssrLoadModule("/lib/article-tags.ts");
  const cases = [
    ["OpenAI", "OpenAI"],
    ["Anthropic", "Anthropic"],
    ["Oracle", "Oracle"],
    ["DeepSeek", "DeepSeek"],
    ["Moonshot AI", "MoonshotAI"],
    ["ZhipuAI", "ZhipuAI"],
    ["Gemini", "Gemini"],
    ["Samsung Semiconductor", "Samsung"],
    ["SK hynix", "SKhynix"],
    ["Micron", "Micron"],
    ["CXMT", "CXMT"],
    ["Kioxia", "Kioxia"],
    ["Sandisk", "Sandisk"],
  ];

  for (const [source, expected] of cases) {
    const tags = getArticleTags({
      source,
      title: `${source} 기술 업데이트`,
      summary: "AI infrastructure와 storage architecture를 설명함.",
    });
    assert.ok(tags.includes(expected), source);
  }
});
