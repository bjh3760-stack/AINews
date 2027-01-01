import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
import {
  LEGACY_SNAPSHOT_SHA256_MANIFEST,
  sha256Hex,
  validatePublicPaths,
  validatePublicSnapshot,
} from "../lib/public-snapshot-policy.mjs";

const SNAPSHOTS_DIR = new URL("../data/github-snapshots/", import.meta.url);

function makeValidStrictSnapshot(overrides = {}) {
  return {
    id: "2027-01-02-0900",
    date: "2027.01.02",
    dateLabel: "01.02",
    weekday: "토",
    time: "09:00",
    window: "수집 구간 2027.01.01 16:00 ~ 2027.01.02 08:40 KST",
    status: "LIVE",
    capacitySignal: 1,
    bandwidthSignal: 2,
    technologySignal: 3,
    executiveSummary: [
      "HBM4 베이스 다이 패키징 공정 검증이 본격화됨.",
    ],
    items: [
      {
        rank: 1,
        title: "HBM4 베이스 다이 열압착 본딩 사양 공개",
        summary: "LLM token throughput과 FP8 model weights 압축 효율, benchmark score 94.2가 공개됨.",
        companies: ["SK hynix"],
        source: "ijiwei",
        url: "https://www.digitimes.com/news/a20270102/sk-hynix-bandwidth-market-hbm4.html",
        category: "일반",
      },
    ],
    techBlogs: [
      {
        rank: 1,
        title: "Samsung Semiconductor CXL memory pooling architecture",
        summary: "CXL 기반 메모리 풀링 아키텍처와 Telegram API 봇 모니터링 연동 사례를 공개함.",
        companies: ["Samsung Semiconductor"],
        source: "Samsung Semiconductor",
        url: "https://semiconductor.samsung.com/news-events/tech-blog/cxl-memory-pooling/",
        publicationDate: "2027-01-02",
      },
    ],
    marketResearch: [
      {
        rank: 1,
        title: "TrendForce 2027 HBM4 bit supply forecast",
        summary: "TrendForce는 텔레그램 기반 일반 메신저 트래픽이 아닌 AI 서버용 HBM4 비트 공급 비중 확대를 전망함.",
        companies: ["TrendForce"],
        source: "TrendForce",
        url: "https://www.trendforce.com/news/2027/01/02/hbm4-forecast/",
      },
    ],
    ...overrides,
  };
}

test("grants legacy exception mode ONLY for the 10 pinned SHA-256 snapshots and enforces strict mode on all additional snapshots", async () => {
  const files = (await readdir(SNAPSHOTS_DIR)).filter((f) => f.endsWith(".json")).sort();
  const pinnedFiles = Object.keys(LEGACY_SNAPSHOT_SHA256_MANIFEST).sort();
  assert.equal(pinnedFiles.length, 10);
  assert.ok(files.length >= pinnedFiles.length, "all 10 pinned legacy snapshots must remain present");

  let legacyChecked = 0;
  let strictChecked = 0;
  let missingUrlExceptions = 0;
  let nonCanonicalUrlExceptions = 0;
  let aliasExceptions = 0;
  let legacyExtraKeyExceptions = 0;

  for (const file of files) {
    const raw = await readFile(new URL(file, SNAPSHOTS_DIR));
    const digest = sha256Hex(raw);
    const payload = JSON.parse(raw.toString("utf8"));
    const isPinned = Object.hasOwn(LEGACY_SNAPSHOT_SHA256_MANIFEST, file);
    if (isPinned) {
      assert.equal(digest, LEGACY_SNAPSHOT_SHA256_MANIFEST[file], `SHA-256 mismatch for ${file}`);
    }

    const result = validatePublicSnapshot(payload, { fileName: file, rawSha256: digest });
    assert.equal(result.mode, isPinned ? "legacy" : "strict", `unexpected mode for ${file}`);
    assert.equal(result.ok, true, `${file} should have zero hard errors: ${JSON.stringify(result.errors)}`);

    if (result.mode === "legacy") {
      legacyChecked += 1;
      for (const exc of result.legacyExceptions) {
        if (exc.code === "UNVERIFIED_AGGREGATE_MISSING_URL" || exc.code === "MISSING_ORIGINAL_URL") {
          missingUrlExceptions += 1;
        } else if (exc.code === "NON_CANONICAL_URL") {
          nonCanonicalUrlExceptions += 1;
        } else if (exc.code === "NON_CANONICAL_SOURCE_NAME") {
          aliasExceptions += 1;
        } else if (exc.code === "LEGACY_EXTRA_ITEM_KEY") {
          legacyExtraKeyExceptions += 1;
        }
      }
    } else {
      strictChecked += 1;
      assert.equal(result.legacyExceptions.length, 0);
    }
  }

  assert.equal(legacyChecked, 10);
  assert.equal(strictChecked, files.length - 10);
  assert.equal(missingUrlExceptions, 10);
  assert.equal(nonCanonicalUrlExceptions, 1);
  assert.equal(aliasExceptions, 6);
  assert.equal(legacyExtraKeyExceptions, 13);
});

test("enforces strict mode regardless of date for any new backdated snapshot or 1-byte modified legacy snapshot", async () => {
  // 1. Backdated new snapshot (older than 2026-12-28) must STILL be strict.
  const backdated = makeValidStrictSnapshot({
    id: "2026-12-20-0900",
    items: [
      {
        rank: 1,
        title: "과거 날짜로 신규 추가된 URL 누락 기사",
        summary: "원문 URL 없음.",
        companies: ["TestCo"],
        source: "업계동향",
        url: null,
        category: "일반",
      },
    ],
  });
  const backdatedResult = validatePublicSnapshot(backdated, {
    fileName: "2026-12-20-0900.json",
    rawSha256: sha256Hex(JSON.stringify(backdated)),
  });
  assert.equal(backdatedResult.mode, "strict");
  assert.equal(backdatedResult.ok, false);
  assert.ok(backdatedResult.errors.some((e) => e.code === "UNVERIFIED_AGGREGATE_MISSING_URL"));

  // 2. Existing legacy file (2026-12-28-0900.json) with 1-byte modification -> SHA mismatch -> strict!
  const raw = await readFile(new URL("2026-12-28-0900.json", SNAPSHOTS_DIR));
  const tamperedRaw = Buffer.concat([raw, Buffer.from(" ")]);
  const tamperedResult = validatePublicSnapshot(JSON.parse(tamperedRaw.toString("utf8")), {
    fileName: "2026-12-28-0900.json",
    rawSha256: sha256Hex(tamperedRaw),
  });
  assert.equal(tamperedResult.mode, "strict");
  assert.equal(tamperedResult.ok, false);
  assert.ok(tamperedResult.errors.some((e) => e.code === "UNVERIFIED_AGGREGATE_MISSING_URL"));
});

test("strict mode passes legitimate technical vocabulary without false positives", () => {
  const snapshot = makeValidStrictSnapshot();
  const result = validatePublicSnapshot(snapshot, {
    fileName: "2027-01-02-0900.json",
    rawSha256: sha256Hex(JSON.stringify(snapshot)),
  });
  assert.equal(result.mode, "strict");
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.equal(result.legacyExceptions.length, 0);
});

test("strict mode rejects missing URL, tracking/fragment URL, and non-canonical source names", () => {
  const badSnapshot = makeValidStrictSnapshot({
    items: [
      {
        rank: 1,
        title: "근거 URL 없는 종합 요약",
        summary: "업계 동향 요약.",
        companies: ["TestCo"],
        source: "업계동향",
        url: null,
        category: "일반",
      },
      {
        rank: 2,
        title: "트래킹 파라미터 포함 기사",
        summary: "본문 요약.",
        companies: ["TestCo"],
        source: "Ijiwei",
        url: "https://www.laoyaoba.com/n/1164999?utm_source=feed#from=ios",
        category: "China",
      },
    ],
  });

  const result = validatePublicSnapshot(badSnapshot, { fileName: "2027-01-02-0900.json" });
  assert.equal(result.ok, false);
  const codes = new Set(result.errors.map((e) => e.code));
  assert.ok(codes.has("UNVERIFIED_AGGREGATE_MISSING_URL"));
  assert.ok(codes.has("NON_CANONICAL_URL"));
  assert.ok(codes.has("NON_CANONICAL_SOURCE_NAME"));
});

test("both strict and legacy modes always reject forbidden private keys, telegram links/handles, internal traces, and token leaks", () => {
  for (const mode of ["strict", "legacy"]) {
    const leaked = makeValidStrictSnapshot({
      id: mode === "legacy" ? "2026-12-31-1600" : "2027-01-02-0900",
      executiveSummary: ["선별 뉴스 요약: Window 내 검증 가능한 신규 공개 후보 1건"],
      items: [
        {
          rank: 1,
          title: "내부 필드 유출 테스트",
          summary: "chinadagudong 채널 및 .briefing-internal/state 및 ghp_abcdefghijklmnopqrstuvwxyz123456 노출",
          companies: ["TestCo"],
          source: "ijiwei",
          url: "https://t.me/HANAchina/99999",
          category: "일반",
          rawScore: 88.5,
          feedback: "approved",
        },
      ],
    });
    const result = validatePublicSnapshot(leaked, { mode });
    assert.equal(result.ok, false);
    const codes = new Set(result.errors.map((e) => e.code));
    assert.ok(codes.has("FORBIDDEN_KEY"));
    assert.ok(codes.has("PROHIBITED_OR_INVALID_URL"));
    assert.ok(codes.has("PRIVATE_TELEGRAM_HANDLE"));
    assert.ok(codes.has("INTERNAL_OPERATIONAL_TRACE"));
    assert.ok(codes.has("CREDENTIAL_TOKEN_TRACE"));
    assert.ok(codes.has("INTERNAL_SUMMARY_LEAK"));
  }
});

test("path allowlist fails closed on forbidden paths and separates 455 isolation targets from 7 legacy Cloudflare runtime files", async () => {
  const cleanPaths = [
    "app/page.tsx",
    "app/search/page.tsx",
    "lib/source-display.ts",
    "data/github-snapshots/2027-01-02-0900.json",
    ".github/workflows/deploy-pages.yml",
  ];
  assert.equal(validatePublicPaths(cleanPaths, { mode: "strict" }).ok, true);

  const dirtyPaths = [
    ".briefing-internal/2027-01-02-checkpoint.json",
    "migration-export/data/operational-state.tar.gz",
    "site-20270102-0900.tar",
    ".env.production",
    "data/private-candidate-ledger.json",
    "review_2027-01-02_0900.html",
    "unlisted-root-dump.json",
  ];
  const dirtyReport = validatePublicPaths(dirtyPaths, { mode: "strict" });
  assert.equal(dirtyReport.ok, false);
  assert.equal(dirtyReport.errors.length, dirtyPaths.length);

  // Fail-closed on invalid path input
  assert.equal(validatePublicPaths(null, { mode: "strict" }).ok, false);

  const upstreamTreePath = new URL("../.upstream-tree-paths.json", import.meta.url);
  let treePaths;
  try {
    treePaths = JSON.parse(await readFile(upstreamTreePath, "utf8"));
  } catch {
    return;
  }
  const transition = validatePublicPaths(treePaths, { mode: "transition" });
  assert.equal(transition.ok, true, JSON.stringify(transition.errors));
  assert.equal(transition.legacyGroupTotals.isolation_required, 455);
  assert.equal(transition.legacyGroupTotals.legacy_cloudflare_runtime, 7);
  assert.equal(
    transition.legacyGroupTotals.isolation_required + transition.legacyGroupTotals.legacy_cloudflare_runtime,
    462,
  );

  const strict = validatePublicPaths(treePaths, { mode: "strict" });
  assert.equal(strict.ok, false);
  assert.equal(strict.errors.length, 462);
});

test("deterministic public projection removes all 3 internal window markers while preserving data/briefings.ts content verbatim", async () => {
  const { projectPublicBriefingsSource, sanitizePublicWindowText } = await import("../lib/public-briefing-projection.mjs");
  const rawSource = await readFile(new URL("../data/briefings.ts", import.meta.url), "utf8");
  const originalMatches = rawSource.match(/72H_COMPARE_SKIPPED_NO_LEDGER/g) ?? [];
  assert.equal(originalMatches.length, 3);

  const projected = projectPublicBriefingsSource(rawSource);
  assert.equal((projected.match(/72H_COMPARE_SKIPPED_NO_LEDGER/g) ?? []).length, 0);
  // Idempotent and touches ONLY those 3 window lines
  assert.equal(projectPublicBriefingsSource(projected), projected);
  const rawLines = rawSource.split("\n");
  const projLines = projected.split("\n");
  assert.equal(rawLines.length, projLines.length);
  const diffLines = rawLines.map((line, i) => [i + 1, line, projLines[i]]).filter(([, a, b]) => a !== b);
  assert.equal(diffLines.length, 3);
  assert.ok(diffLines.every(([, a, b]) => /^\s*window:\s*"/.test(a) && /^\s*window:\s*"/.test(b)));
  assert.equal(
    sanitizePublicWindowText("Main News 2026.11.26 16:00–2026.11.27 08:40 KST; 2026.11.26 16:00 snapshot used as anchor; 72H_COMPARE_SKIPPED_NO_LEDGER"),
    "2026.11.26 16:00–2026.11.27 08:40 KST",
  );
});

test("CLI enforces --path-mode transition vs strict and fixed legacy SHA-256 manifest branching", async () => {
  const { execFile } = await import("node:child_process");
  const { mkdtemp, rm, writeFile } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const path = await import("node:path");
  const { promisify } = await import("node:util");
  const execFileAsync = promisify(execFile);
  const rootDir = new URL("..", import.meta.url).pathname;

  const tmpDir = await mkdtemp(path.join(tmpdir(), "ainews-policy-cli-"));
  const fixtureTree = path.join(tmpDir, "tree.json");
  await writeFile(
    fixtureTree,
    JSON.stringify([
      "app/page.tsx",
      "data/github-snapshots/2027-01-01-1600.json",
      ".briefing-internal/state.json",
      "migration-export/data/operational-state.tar.gz",
      "site-20261020-1400.tar",
      "worker/index.ts",
    ]),
    "utf8",
  );

  try {
    const transitionRun = await execFileAsync(process.execPath, [
      "scripts/validate-public-release.mjs",
      "--tree-json", fixtureTree,
      "--path-mode", "transition",
    ], { cwd: rootDir });
    const transitionOut = JSON.parse(transitionRun.stdout);
    assert.equal(transitionOut.ok, true);
    assert.equal(transitionOut.legacySnapshots, 10);
    assert.equal(transitionOut.strictSnapshots, transitionOut.snapshotsChecked - 10);
    assert.equal(transitionOut.treePathReport.legacyGroupTotals.isolation_required, 3);
    assert.equal(transitionOut.treePathReport.legacyGroupTotals.legacy_cloudflare_runtime, 1);

    await assert.rejects(
      execFileAsync(process.execPath, [
        "scripts/validate-public-release.mjs",
        "--tree-json", fixtureTree,
        "--path-mode", "strict",
      ], { cwd: rootDir }),
      (err) => {
        assert.equal(err.code, 1);
        const out = JSON.parse(err.stdout);
        assert.equal(out.ok, false);
        assert.equal(out.treePathReport.errors.length, 4);
        return true;
      },
    );
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
});

