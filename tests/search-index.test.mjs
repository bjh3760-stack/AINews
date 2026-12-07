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

test("indexes every collected article", async () => {
  const [{ buildSearchIndex }, { briefings }] = await Promise.all([
    vite.ssrLoadModule("/lib/search-index.ts"),
    vite.ssrLoadModule("/data/briefings.ts"),
  ]);
  const expected = briefings.reduce(
    (total, briefing) => total + briefing.items.length + briefing.marketResearch.length + briefing.techBlogs.length,
    0,
  );

  assert.equal(buildSearchIndex().length, expected);
});

test("searches title, body, source, and tags with section filters", async () => {
  const { buildSearchIndex, searchArticles } = await vite.ssrLoadModule("/lib/search-index.ts");
  const index = buildSearchIndex();

  assert.ok(searchArticles(index, "HBM", "전체").length > 0);
  assert.ok(searchArticles(index, "NVIDIA", "주요 뉴스").every((item) => item.section === "주요 뉴스"));
  assert.ok(searchArticles(index, "TrendForce", "글로벌 시장조사").every((item) => item.section === "글로벌 시장조사"));
  assert.ok(searchArticles(index, "", "Tech Blog").every((item) => item.section === "Tech Blog"));
});

test("keeps the 2026-10-05 14:00 briefing free of tracker data and indexes its selected stories", async () => {
  const [{ briefings }, { buildSearchIndex }, { isPublicArticleUrl }] = await Promise.all([
    vite.ssrLoadModule("/data/briefings.ts"),
    vite.ssrLoadModule("/lib/search-index.ts"),
    vite.ssrLoadModule("/lib/source-display.ts"),
  ]);
  const briefing = briefings.find((item) => item.id === "2026-10-05-1400");
  const forbiddenPublicStrings = [
    "t.me",
    "telegram",
    "텔레그램",
    "telemetr",
    "tgstat",
    "kwusa",
    "chinadagudong",
    "jkc123",
    "meritz_tech",
    "china_kis",
    "globaltechmoon",
    "auto_revolution",
    "kisemicon",
    "chinaitev",
    "joonsungkim",
    "auto_call",
    "hanachina",
    "g2strategy",
    "s_esthermobility",
    "yuantakoreatech",
    "semirae",
    "shicglobal",
    "autoteamkorea",
  ];

  assert.ok(briefing);
  assert.equal(briefing.id, "2026-10-05-1400");
  for (const title of [
    "TPU v8·Trainium 3, 고다층 PCB·ABF 기판 수요 확대",
    "AMD·NVIDIA 로컬 AI PC 경쟁, 메모리 가격·공급이 확산 변수",
    "CATL, 전해질 조성 탐색을 월 단위에서 분 단위로 단축하는 AI 모델 적용",
  ]) {
    assert.ok(briefing.items.some((item) => item.title === title), `missing selected story: ${title}`);
  }
  assert.equal(briefing.items.length, 10);
  assert.equal(briefing.executiveSummary.length, 3);
  assert.ok(briefing.executiveSummary.some((summary) => /ABF/.test(summary)));
  assert.ok(briefing.executiveSummary.some((summary) => /통합 메모리/.test(summary)));
  assert.ok(briefing.executiveSummary.some((summary) => /Physical AI/.test(summary)));
  const sourceItems = briefing.items.filter((item) => item.source === "EET China");
  assert.equal(sourceItems.length, 4);
  assert.deepEqual(
    sourceItems.map((item) => item.url),
    [
      "https://www.eet-china.com/mp/a528881.html",
      "https://www.eet-china.com/mp/a528861.html",
      "https://www.eet-china.com/mp/a528868.html",
      "https://www.eet-china.com/mp/a528876.html",
    ],
  );
  assert.ok(sourceItems.every((item) => isPublicArticleUrl(item.url)));
  assert.ok(briefing.items.filter((item) => item.url).every((item) => isPublicArticleUrl(item.url)));
  assert.equal(briefing.marketResearch.length, 0);
  assert.equal(briefing.techBlogs.length, 0);
  assert.ok(forbiddenPublicStrings.every((term) => !JSON.stringify(briefing).toLowerCase().includes(term)));
  assert.equal(isPublicArticleUrl("https://t.me/HANAchina/68673"), false);
  assert.equal(isPublicArticleUrl("https://telegram.me/example/1"), false);
  assert.equal(isPublicArticleUrl("https://telemetr.io/en/channels/123-example"), false);
  assert.equal(isPublicArticleUrl("https://tgstat.com/channel/example"), false);
  assert.equal(isPublicArticleUrl("https://tg.me/example"), false);
  assert.equal(isPublicArticleUrl("https://www.reuters.com/example"), true);

  const records = buildSearchIndex().filter((item) => item.briefingId === briefing.id);
  assert.equal(records.length, briefing.items.length + briefing.marketResearch.length + briefing.techBlogs.length);
  assert.ok(forbiddenPublicStrings.every((term) => !JSON.stringify(records).toLowerCase().includes(term)));
});

test("reconciles Sep 21–23 Main and Global snapshots without duplicate URLs", async () => {
  const { briefings } = await vite.ssrLoadModule("/data/briefings.ts");
  const ids = [
    "2026-09-21-0900", "2026-09-21-1400", "2026-09-22-0900",
    "2026-09-22-1400", "2026-09-23-0900", "2026-09-23-1400",
  ];
  const repaired = ids.map((id) => briefings.find((item) => item.id === id));
  assert.ok(repaired.every(Boolean));

  for (const briefing of repaired) {
    const mainUrls = new Set(briefing.items.map((item) => item.url).filter(Boolean));
    assert.ok(briefing.marketResearch.every((item) => item.source !== "Tom's Hardware"));
    assert.ok(briefing.marketResearch.every((item) => !item.url || !mainUrls.has(item.url)));
    assert.ok(briefing.executiveSummary.length <= 3);
    const mainGroupCounts = new Map();
    for (const item of briefing.items) mainGroupCounts.set(item.category, (mainGroupCounts.get(item.category) ?? 0) + 1);
    assert.ok([...mainGroupCounts.values()].every((count) => count <= 5));
    const counts = new Map();
    for (const item of briefing.marketResearch) counts.set(item.source, (counts.get(item.source) ?? 0) + 1);
    assert.ok([...counts.values()].every((count) => count <= 5));
  }

  const cpfsUrl = "https://www.alibabacloud.com/en/press-room/alibaba-unveils-roadmap-on-full-stack-ai-strategy?_p_lc=1";
  assert.equal(
    repaired.flatMap((item) => item.techBlogs).filter((item) => item.url === cpfsUrl).length,
    1,
  );
  assert.ok(repaired[1].items.some((item) => item.source === "Tom's Hardware"));
  assert.ok(repaired[3].items.some((item) => item.title.startsWith("DapuStor")));
  assert.ok(!repaired[4].items.some((item) => item.title.startsWith("DapuStor")));
});
