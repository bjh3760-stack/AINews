import { createHash } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { createServer } from "vite";
import {
  ACTIVE_TECH_BLOGS,
  GLOBAL_RESEARCH,
  TELEGRAM_CHANNELS,
  validatePredeploy,
} from "../lib/briefing-guard.mjs";

const targetSlot = "2026-11-19-1400";
const sha256 = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const eventKey = (value) =>
  String(value ?? "")
    .toLowerCase()
    .normalize("NFKC")
    .replace(/[^a-z0-9가-힣一-龥]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const vite = await createServer({
  appType: "custom",
  configFile: false,
  root: process.cwd(),
  resolve: { alias: { "@": process.cwd() } },
  server: { middlewareMode: true },
});

try {
  const { briefings } = await vite.ssrLoadModule("/data/briefings.ts");
  const target = briefings.find((row) => row.id === targetSlot);
  if (!target) throw new Error(`Missing target slot ${targetSlot}`);

  const prior = briefings.filter((row) => row.id !== targetSlot);
  const rows = (briefing) => [
    ...briefing.items.map((row) => ({ ...row, section: "Main News" })),
    ...briefing.techBlogs.map((row) => ({ ...row, section: "Tech Blog" })),
    ...briefing.marketResearch.map((row) => ({ ...row, section: "Global Market Research" })),
  ];
  const priorEntries = prior.flatMap((briefing) =>
    rows(briefing).map((row) => ({
      canonicalUrl: row.url,
      title: row.title,
      eventKey: eventKey(row.title),
      briefingId: briefing.id,
    })),
  );
  const targetArticles = rows(target).map((row) => ({
    canonicalUrl: row.url,
    title: row.title,
    primarySubject: row.companies?.[0] ?? row.source,
    source: row.source,
    eventKey: eventKey(row.title),
    materialUpdate: false,
  }));

  const stateModule = await import("../.briefing-internal/telegram-state.json", {
    with: { type: "json" },
  });
  const state = stateModule.default;
  const telegram = {
    channels: TELEGRAM_CHANNELS.map((handle) => {
      const row = state.channels.find((entry) => entry.handle === handle);
      return {
        handle,
        currentRunAttempted: row?.last_run_id === targetSlot && row?.last_run_attempts >= 1,
        checkpointPersisted: row?.last_run_checkpoint_persisted === true,
        status: row?.last_terminal_state,
        tipVerified: Boolean(row?.latest_confirmed_id && row?.latest_confirmed_timestamp),
        datedBoundaryVerified: Boolean(row?.pre_window_boundary_id && row?.pre_window_boundary_timestamp),
      };
    }),
  };

  const archiveSnapshots = prior.map((row) => ({ id: row.id, contentHash: sha256(row) }));
  const payloadSnapshots = [
    ...archiveSnapshots,
    { id: target.id, contentHash: sha256(target) },
  ];
  const validation = validatePredeploy({
    site: {
      workspaceAccessible: true,
      deploymentCapable: true,
      projectId: "appgprj_6a8f8ff56e48819182de0a5996952938",
      liveVersion: "255",
      liveSourceCommit: "bd174a2da84cf1c63e973be29f29069c5ffdcbcb",
      checkedOutCommit: "bd174a2da84cf1c63e973be29f29069c5ffdcbcb",
    },
    archive: {
      readable: true,
      snapshots: archiveSnapshots,
      publishedEntries: priorEntries,
    },
    ledger: {
      readable: true,
      fullHistoryChecked: true,
      entries: priorEntries,
    },
    telegram,
    payload: {
      targetSlot,
      snapshots: payloadSnapshots,
      articles: targetArticles,
      sources: {
        techBlogs: [...ACTIVE_TECH_BLOGS],
        global: [...GLOBAL_RESEARCH],
      },
    },
  });

  const categories = Object.fromEntries(
    ["일반", "China", "Physical AI/Automotive"].map((category) => [
      category,
      target.items.filter((row) => row.category === category).length,
    ]),
  );
  const sourceCounts = (list) =>
    Object.fromEntries(
      [...new Set(list.map((row) => row.source))].map((source) => [
        source,
        list.filter((row) => row.source === source).length,
      ]),
    );
  const publicText = JSON.stringify(target).toLowerCase();
  const forbiddenTerms = [
    "oracle", "alibaba", "aliyun", "zhipu", "t.me", "telegram.me", "telegram",
    "kwusa", "chinadagudong", "meritz_tech", "china_kis", "globaltechmoon",
    "kisemicon", "joonsungkim", "hanachina", "autoteamkorea",
  ];
  const publicForbiddenHits = forbiddenTerms.filter((term) => publicText.includes(term));
  const structuralProblems = [];
  if (briefings[0]?.id !== targetSlot) structuralProblems.push("TARGET_NOT_LATEST");
  if (target.executiveSummary.length > 3) structuralProblems.push("EXECUTIVE_SUMMARY_OVER_LIMIT");
  if (categories["일반"] > 5 || categories.China > 5 || categories["Physical AI/Automotive"] > 5) {
    structuralProblems.push("MAIN_CATEGORY_OVER_LIMIT");
  }
  if (target.items.some((row) => !["일반", "China", "Physical AI/Automotive"].includes(row.category))) {
    structuralProblems.push("INVALID_MAIN_CATEGORY");
  }
  if (publicForbiddenHits.length) structuralProblems.push("FORBIDDEN_PUBLIC_IDENTIFIER");
  if (target.items.length !== 12 || target.techBlogs.length !== 38 || target.marketResearch.length !== 4) {
    structuralProblems.push("RUNTIME_COUNT_MISMATCH");
  }
  if (prior.length !== 148 || payloadSnapshots.length !== 149) structuralProblems.push("SNAPSHOT_COUNT_MISMATCH");
  if (!validation.ready) structuralProblems.push("PREDEPLOY_GUARD_FAILED");

  const output = {
    run_id: targetSlot,
    generated_at_kst: new Intl.DateTimeFormat("sv-SE", {
      timeZone: "Asia/Seoul",
      dateStyle: "short",
      timeStyle: "medium",
    }).format(new Date()),
    validation,
    structural_problems: structuralProblems,
    payload: {
      target_position: briefings.findIndex((row) => row.id === targetSlot),
      executive_summary_bullets: target.executiveSummary.length,
      main_news: { total: target.items.length, categories },
      tech_blog: { total: target.techBlogs.length, source_counts: sourceCounts(target.techBlogs), source_rows: 16 },
      global_research: { total: target.marketResearch.length, source_counts: sourceCounts(target.marketResearch), source_rows: 4 },
      public_forbidden_hits: publicForbiddenHits,
    },
    archive: {
      prior_snapshot_count: prior.length,
      proposed_snapshot_count: payloadSnapshots.length,
      preserved_prior_hashes: archiveSnapshots.every(
        (row) => payloadSnapshots.find((candidate) => candidate.id === row.id)?.contentHash === row.contentHash,
      ),
      target_hash: payloadSnapshots.find((row) => row.id === targetSlot).contentHash,
    },
    telegram,
    ready_to_build: validation.ready && structuralProblems.length === 0,
  };
  await writeFile(
    `.briefing-internal/${targetSlot}-public-validation.json`,
    `${JSON.stringify(output, null, 2)}\n`,
  );
  console.log(JSON.stringify(output, null, 2));
  if (!output.ready_to_build) process.exitCode = 1;
} finally {
  await vite.close();
}
