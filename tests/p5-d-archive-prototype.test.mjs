import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const root = fileURLToPath(new URL("..", import.meta.url));
const ORIGINAL_BRIEFINGS_TS_SHA256 =
  "b838f5bdf26b35dba9f0ab83e548d0e8f6fb18540805a586d1db2f26b53240d8";

test("monthly archive JSON prototype preserves 100% canonical hash identity for 180 archived and 191 total briefings while leaving data/briefings.ts untouched", async () => {
  const rawBriefingsTs = await readFile(path.join(root, "data/briefings.ts"));
  const actualSha = createHash("sha256").update(rawBriefingsTs).digest("hex");
  assert.equal(actualSha, ORIGINAL_BRIEFINGS_TS_SHA256, "data/briefings.ts must remain untouched");

  const scriptPath = path.join(root, "scripts/export-monthly-archive-prototype.mjs");
  const tmpOutDir = await mkdtemp(path.join(os.tmpdir(), "ainews-p5d-proto-"));
  try {
    const { stdout } = await execFileAsync(
      process.execPath,
      [scriptPath, "--out-dir", tmpOutDir],
      { cwd: root },
    );
    const manifest = JSON.parse(stdout);

    assert.equal(manifest.ok, true);
    assert.equal(manifest.archivedCount, 180);
    assert.ok(manifest.combinedCount >= 191);
    assert.ok(manifest.searchRecordCount >= 2641);
    assert.equal(manifest.archivedCanonicalSha256Match, true);
    assert.equal(manifest.combinedCanonicalSha256Match, true);
    assert.equal(manifest.searchRecordsCanonicalSha256Match, true);
    assert.ok(manifest.months.length >= 5);
  } finally {
    await rm(tmpOutDir, { recursive: true, force: true });
  }
});
