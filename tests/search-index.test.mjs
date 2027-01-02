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
    vite.ssrLoadModule("/data/combined-briefings.ts"),
  ]);
  const expected = briefings.reduce(
    (total, briefing) => total + briefing.items.length + briefing.marketResearch.length + briefing.techBlogs.length,
    0,
  );

  assert.equal(buildSearchIndex().length, expected);
});

test("matches Home and Search title/summary dynamically across all briefings with section/unique-ID invariants and supports future slots", async () => {
  const [{ buildSearchIndex, searchArticles }, { briefings }, { getDisplayArticleTitle, getDisplayArticleSummary }] = await Promise.all([
    vite.ssrLoadModule("/lib/search-index.ts"),
    vite.ssrLoadModule("/data/combined-briefings.ts"),
    vite.ssrLoadModule("/lib/source-display.ts"),
  ]);

  // Preserve minimum baseline without hardcoding an upper bound that breaks on future slots.
  const MIN_BASELINE_BRIEFINGS = 190;
  assert.ok(briefings.length >= MIN_BASELINE_BRIEFINGS, `expected >= ${MIN_BASELINE_BRIEFINGS} briefings, got ${briefings.length}`);
  assert.equal(new Set(briefings.map((b) => b.id)).size, briefings.length, "briefing IDs must be unique");

  const index = buildSearchIndex(briefings);
  const byId = new Map(index.map((record) => [record.id, record]));
  assert.equal(byId.size, index.length, "search record IDs must be unique");

  let expectedNews = 0;
  let expectedResearch = 0;
  let expectedBlogs = 0;
  for (const briefing of briefings) {
    briefing.items.forEach((item, idx) => {
      const record = byId.get(`${briefing.id}-news-${idx}`);
      assert.ok(record, `missing search record for ${briefing.id}-news-${idx}`);
      assert.equal(record.section, "주요 뉴스");
      assert.equal(record.title, getDisplayArticleTitle(briefing.id, item.title, item.source));
      assert.equal(record.summary, getDisplayArticleSummary(briefing.id, item.summary, item.source));
      expectedNews += 1;
    });
    briefing.marketResearch.forEach((item, idx) => {
      const record = byId.get(`${briefing.id}-research-${idx}`);
      assert.ok(record, `missing search record for ${briefing.id}-research-${idx}`);
      assert.equal(record.section, "글로벌 시장조사");
      assert.equal(record.title, getDisplayArticleTitle(briefing.id, item.title, item.source));
      assert.equal(record.summary, getDisplayArticleSummary(briefing.id, item.summary, item.source));
      expectedResearch += 1;
    });
    briefing.techBlogs.forEach((item, idx) => {
      const record = byId.get(`${briefing.id}-blog-${idx}`);
      assert.ok(record, `missing search record for ${briefing.id}-blog-${idx}`);
      assert.equal(record.section, "Tech Blog");
      assert.equal(record.title, getDisplayArticleTitle(briefing.id, item.title, item.source));
      assert.equal(record.summary, getDisplayArticleSummary(briefing.id, item.summary, item.source));
      expectedBlogs += 1;
    });
  }

  assert.equal(index.length, expectedNews + expectedResearch + expectedBlogs);
  assert.equal(index.filter((r) => r.section === "주요 뉴스").length, expectedNews);
  assert.equal(index.filter((r) => r.section === "글로벌 시장조사").length, expectedResearch);
  assert.equal(index.filter((r) => r.section === "Tech Blog").length, expectedBlogs);

  // Latest & legacy recall checks
  assert.ok(searchArticles(index, "MI355X", "주요 뉴스").some((r) => r.briefingId === "2027-01-01-1600"));
  assert.ok(searchArticles(index, "GB 47955-2026", "주요 뉴스").some((r) => r.briefingId === "2027-01-01-1600" && r.summary.startsWith("Ijiwei에 따르면")));
  assert.ok(searchArticles(index, "TPU v8 ABF", "주요 뉴스").some((r) => r.briefingId === "2026-10-05-1400"));

  // Synthetic next-slot briefing (N+1) must index cleanly with zero hardcoded count or ID collisions
  const syntheticNext = {
    id: "2099-12-31-1600",
    date: "2099.12.31",
    dateLabel: "12.31",
    weekday: "목",
    time: "16:00",
    window: "수집 구간 2099.12.31 08:40 ~ 2099.12.31 16:00 KST",
    status: "LIVE",
    capacitySignal: 1,
    bandwidthSignal: 2,
    technologySignal: 3,
    executiveSummary: ["HBM4E 16-Hi 패키징 공정 테스트 결과 공개."],
    items: [
      {
        rank: 1,
        title: "SK hynix, HBM4E 16-Hi 열압착 본딩 사양 공개",
        summary: "TechNews는 SK hynix의 차세대 HBM4E 16-Hi 적층 패키징 기술을 보도함.",
        companies: ["SK hynix"],
        source: "TechNews",
        url: "https://technews.tw/2099/12/31/sk-hynix-hbm4e-16hi/",
        category: "일반",
      },
    ],
    techBlogs: [],
    marketResearch: [],
  };
  const nextIndex = buildSearchIndex([syntheticNext, ...briefings]);
  assert.equal(nextIndex.length, index.length + 1);
  assert.equal(new Set(nextIndex.map((r) => r.id)).size, nextIndex.length);
  const nextHit = searchArticles(nextIndex, "HBM4E 16-Hi", "주요 뉴스").find((r) => r.briefingId === "2099-12-31-1600");
  assert.ok(nextHit);
  assert.equal(nextHit.summary, getDisplayArticleSummary("2099-12-31-1600", syntheticNext.items[0].summary, "TechNews"));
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

test("generated split public data and compact search-index.json preserve 100% of briefings and articles", async () => {
  const { readFile } = await import("node:fs/promises");
  const [{ briefings }, { buildSearchIndex, hydrateSearchRecords, searchArticles }] = await Promise.all([
    vite.ssrLoadModule("/data/combined-briefings.ts"),
    vite.ssrLoadModule("/lib/search-index.ts"),
  ]);

  const homeBootstrap = JSON.parse(await readFile(new URL("../data/generated/home-bootstrap.json", import.meta.url), "utf8"));
  const searchBootstrap = JSON.parse(await readFile(new URL("../data/generated/search-bootstrap.json", import.meta.url), "utf8"));
  const compactIndex = JSON.parse(await readFile(new URL("../public/data/search-index.json", import.meta.url), "utf8"));

  assert.equal(homeBootstrap.manifest.length, briefings.length);
  assert.equal(searchBootstrap.initialRecords.length, 40);
  const expectedIndex = buildSearchIndex(briefings);
  assert.equal(searchBootstrap.totalCount, expectedIndex.length);
  assert.equal(compactIndex.length, expectedIndex.length);

  // Verify every single monthly bundle sums to all briefings with zero internal window traces
  const months = [...new Set(homeBootstrap.manifest.map((m) => m.month))];
  let restoredCount = 0;
  for (const month of months) {
    const raw = await readFile(new URL(`../public/data/months/${month}.json`, import.meta.url), "utf8");
    assert.ok(!raw.includes("72H_COMPARE_SKIPPED_NO_LEDGER"), `internal marker leaked into ${month}.json`);
    const bundle = JSON.parse(raw);
    restoredCount += Object.keys(bundle).length;
  }
  assert.equal(restoredCount, briefings.length);

  // Hydrated compact search index matches expected records 100% and finds both latest & oldest stories
  const hydrated = hydrateSearchRecords(compactIndex);
  assert.equal(hydrated.length, expectedIndex.length);
  for (let i = 0; i < hydrated.length; i += 1) {
    assert.equal(hydrated[i].id, expectedIndex[i].id);
    assert.equal(hydrated[i].title, expectedIndex[i].title);
    assert.equal(hydrated[i].summary, expectedIndex[i].summary);
  }
  assert.ok(searchArticles(hydrated, "MI355X", "주요 뉴스").some((r) => r.briefingId === "2027-01-01-1600"));
  assert.ok(searchArticles(hydrated, "DapuStor", "주요 뉴스").length > 0);
});
