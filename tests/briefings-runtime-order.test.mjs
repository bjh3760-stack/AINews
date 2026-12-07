import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("defines the published-item filter before any briefing invokes it", async () => {
  const source = await readFile(new URL("../data/briefings.ts", import.meta.url), "utf8");
  const definition = source.indexOf("function retainNeverPublished");
  const firstInvocation = source.search(/(?:items|marketResearch|techBlogs): retainNeverPublished/);

  assert.ok(definition >= 0, "retainNeverPublished must be defined");
  assert.ok(firstInvocation >= 0, "retainNeverPublished must be used by briefing data");
  assert.ok(definition < firstInvocation, "retainNeverPublished must be initialized before briefing data");
});
