import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { createServer } from "vite";
import {
  ACTIVE_TECH_BLOGS,
  GLOBAL_RESEARCH,
  TELEGRAM_CHANNELS,
  validatePredeploy,
} from "../lib/briefing-guard.mjs";

const targetSlot = "2026-11-24-0900";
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
  const article = (row) => ({
    canonicalUrl: row.url,
    title: row.title,
    primarySubject: row.companies?.[0] ?? row.source,
    source: row.source,
    eventKey: eventKey(row.title),
    materialUpdate: false,
  });

  const state = JSON.parse(await readFile(".briefing-internal/telegram-state.json", "utf8"));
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
  const payloadSnapshots = [...archiveSnapshots, { id: target.id, contentHash: sha256(target) }];
  const validation = validatePredeploy({
    site: {
      workspaceAccessible: true,
      deploymentCapable: true,
      projectId: "appgprj_6a8f8ff56e48819182de0a5996952938",
      liveVersion: "264",
      liveSourceCommit: "d16840544e668cb499b16e51177d8716a3d7f33b",
      checkedOutCommit: "d16840544e668cb499b16e51177d8716a3d7f33b",
    },
    archive: {
      readable: true,
      snapshots: archiveSnapshots,
      publishedEntries: priorEntries,
    },
    ledger: { readable: false, fullHistoryChecked: false, entries: [] },
    skip72hComparison: true,
    telegram,
    payload: {
      targetSlot,
      snapshots: payloadSnapshots,
      sources: {
        techBlogs: [...ACTIVE_TECH_BLOGS],
        global: [...GLOBAL_RESEARCH],
        telegram: [...TELEGRAM_CHANNELS],
      },
      publicSections: ["Main News", "Tech Blog", "Global Market Research"],
      articles: target.techBlogs.map(article),
      mainNews: target.items.map(article),
      marketResearch: target.marketResearch.map(article),
    },
  });

  const audit = JSON.parse(await readFile(`.briefing-internal/${targetSlot}-checkpoint.json`, "utf8"));
  const categories = Object.fromEntries(
    ["일반", "China", "Physical AI/Automotive"].map((category) => [
      category,
      target.items.filter((row) => row.category === category).length,
    ]),
  );
  const countBySources = (list, sources) =>
    Object.fromEntries(sources.map((source) => [source, list.filter((row) => row.source === source).length]));
  const publicText = JSON.stringify(target).toLowerCase();
  const forbiddenTerms = [
    "oracle", "alibaba", "aliyun", "zhipu", "t.me", "telegram.me", "telegram",
    "kwusa", "chinadagudong", "meritz_tech", "china_kis", "globaltechmoon",
    "kisemicon", "joonsungkim", "hanachina", "autoteamkorea",
  ];
  const publicForbiddenHits = forbiddenTerms.filter((term) => publicText.includes(term));
  const structuralProblems = [];
  if (briefings[0]?.id !== targetSlot) structuralProblems.push("TARGET_NOT_LATEST");
  if (target.date !== "2026.11.24" || target.time !== "09:00") structuralProblems.push("TARGET_DATE_OR_LABEL_MISMATCH");
  if (!target.window.includes("08:40 KST")) structuralProblems.push("TARGET_CUTOFF_MISMATCH");
  if (target.executiveSummary.length > 3) structuralProblems.push("EXECUTIVE_SUMMARY_OVER_LIMIT");
  if (categories["일반"] > 5 || categories.China > 5 || categories["Physical AI/Automotive"] > 5) {
    structuralProblems.push("MAIN_CATEGORY_OVER_LIMIT");
  }
  if (target.items.some((row) => !["일반", "China", "Physical AI/Automotive"].includes(row.category))) {
    structuralProblems.push("INVALID_MAIN_CATEGORY");
  }
  if (publicForbiddenHits.length) structuralProblems.push("FORBIDDEN_PUBLIC_IDENTIFIER");
  if (target.items.length !== 8 || target.techBlogs.length !== 0 || target.marketResearch.length !== 2) {
    structuralProblems.push("RUNTIME_COUNT_MISMATCH");
  }
  if (prior.length !== 154 || payloadSnapshots.length !== 155) structuralProblems.push("SNAPSHOT_COUNT_MISMATCH");
  if (new Set(briefings.map((row) => row.id)).size !== briefings.length) structuralProblems.push("DUPLICATE_SNAPSHOT_ID");
  if (!validation.ready) structuralProblems.push("PREDEPLOY_GUARD_FAILED");
  if (validation.comparison.mode !== "PUBLISHED_ARCHIVE_EXACT_URL_TITLE_ONLY") structuralProblems.push("DEDUP_MODE_MISMATCH");
  if (!validation.warnings.some((row) => row.code === "72H_COMPARE_SKIPPED_NO_LEDGER")) {
    structuralProblems.push("MISSING_LEDGER_SKIP_AUDIT");
  }
  if (!telegram.channels.every((row) => row.currentRunAttempted && row.checkpointPersisted)) {
    structuralProblems.push("TELEGRAM_CHECKPOINT_INCOMPLETE");
  }
  if (audit.main_news_source_audit?.length !== 6) structuralProblems.push("MAIN_AUDIT_ROW_COUNT_MISMATCH");
  if (audit.tech_blog_source_audit?.length !== 6) structuralProblems.push("TECH_AUDIT_ROW_COUNT_MISMATCH");
  if (audit.global_research_source_audit?.length !== 4) structuralProblems.push("GLOBAL_AUDIT_ROW_COUNT_MISMATCH");
  if (audit.telegram?.channels?.length !== 9 || audit.telegram?.checkpoint_persisted !== 9) {
    structuralProblems.push("TELEGRAM_AUDIT_ROW_COUNT_MISMATCH");
  }
  if (audit.deduplication?.status !== "72H_COMPARE_SKIPPED_NO_LEDGER") {
    structuralProblems.push("AUDIT_DEDUP_STATUS_MISMATCH");
  }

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
      public_sections: ["Main News", "Tech Blog", "Global Market Research"],
      executive_summary_bullets: target.executiveSummary.length,
      main_news: { total: target.items.length, categories },
      tech_blog: {
        total: target.techBlogs.length,
        source_counts: countBySources(target.techBlogs, ACTIVE_TECH_BLOGS),
        source_rows: ACTIVE_TECH_BLOGS.length,
      },
      global_research: {
        total: target.marketResearch.length,
        source_counts: countBySources(target.marketResearch, GLOBAL_RESEARCH),
        source_rows: GLOBAL_RESEARCH.length,
      },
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
    deduplication: {
      status: "72H_COMPARE_SKIPPED_NO_LEDGER",
      semantic_72h_comparison_passed: false,
      exact_archive_url_title_comparison_passed: validation.ready,
      accessible_archive_semantic_review: true,
    },
    telegram,
    audit_rows: {
      main_news: audit.main_news_source_audit.length,
      telegram: audit.telegram.channels.length,
      tech_blog: audit.tech_blog_source_audit.length,
      global_research: audit.global_research_source_audit.length,
    },
    ready_to_build: validation.ready && structuralProblems.length === 0,
  };
  await writeFile(`.briefing-internal/${targetSlot}-public-validation.json`, `${JSON.stringify(output, null, 2)}\n`);
  console.log(JSON.stringify(output, null, 2));
  if (!output.ready_to_build) process.exitCode = 1;
} finally {
  await vite.close();
}
