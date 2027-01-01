import assert from "node:assert/strict";
import test from "node:test";
import {
  getLatestBriefing,
  getNewsGroup,
  getPublicItemCount,
  getTechBlogSourceRows,
  getVisibleItems,
  techSourcesFor,
  usesCurrentSourcePolicy,
} from "../lib/briefing-selectors.ts";

test("maps news categories to the three public groups deterministically", () => {
  assert.equal(getNewsGroup("China"), "China");
  assert.equal(getNewsGroup("China AI / Industry"), "China");
  assert.equal(getNewsGroup("Physical AI/Automotive"), "Physical AI/Automotive");
  assert.equal(getNewsGroup("Physical AI / Automotive"), "Physical AI/Automotive");
  assert.equal(getNewsGroup("Memory / HBM / DRAM"), "일반");
});

test("caps each news group at top 5 ranked items and computes displayRank", () => {
  const items = Array.from({ length: 7 }, (_, i) => ({
    rank: 7 - i,
    title: `Story ${7 - i}`,
    summary: "Summary",
    source: "ijiwei",
    category: "China",
  }));
  const visible = getVisibleItems(items);
  assert.equal(visible.length, 5);
  assert.deepEqual(visible.map((v) => v.rank), [1, 2, 3, 4, 5]);
  assert.deepEqual(visible.map((v) => v.displayRank), [1, 2, 3, 4, 5]);
});

test("applies current 6-source Tech Blog policy on or after 2026-11-20-0900 and 16-source legacy policy before", () => {
  assert.equal(usesCurrentSourcePolicy({ id: "2026-11-20-0900" }), true);
  assert.equal(usesCurrentSourcePolicy({ id: "2026-11-19-1600" }), false);
  assert.equal(techSourcesFor({ id: "2027-01-01-1600" }).length, 6);
  assert.equal(techSourcesFor({ id: "2026-10-05-1400" }).length, 16);

  assert.equal(getTechBlogSourceRows({ id: "2027-01-01-1600" }).length, 1);
  assert.equal(getTechBlogSourceRows({ id: "2026-10-05-1400" }).length, 3);
});

test("selects latest non-PENDING briefing and counts only allowlisted section items", () => {
  const latest = getLatestBriefing([
    { id: "2027-01-01-1600", status: "PENDING" },
    { id: "2027-01-01-0900", status: "LIVE" },
    { id: "2026-12-31-1600", status: "LIVE" },
  ]);
  assert.equal(latest.id, "2027-01-01-0900");

  const count = getPublicItemCount({
    id: "2027-01-01-0900",
    items: [{ rank: 1, title: "A", summary: "B", source: "ijiwei", category: "일반" }],
    techBlogs: [
      { rank: 1, title: "T1", summary: "S", source: "Samsung Semiconductor" },
      { rank: 2, title: "T2", summary: "S", source: "UnapprovedBlog" },
    ],
    marketResearch: [
      { rank: 1, title: "R1", summary: "S", source: "TrendForce" },
      { rank: 2, title: "R2", summary: "S", source: "UnknownFirm" },
    ],
  });
  assert.equal(count, 3);
});
