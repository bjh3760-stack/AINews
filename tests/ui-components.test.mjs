import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";

import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));
const vite = await createServer({
  appType: "custom",
  configFile: false,
  root,
  resolve: { alias: { "@": root } },
  server: { middlewareMode: true, hmr: false },
});

after(async () => {
  await vite.close();
});

async function readCssTree(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const contents = await Promise.all(
    entries.map(async (entry) => {
      const entryPath = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        return readCssTree(entryPath);
      }
      return entry.name.endsWith(".css") ? readFile(entryPath, "utf8") : "";
    }),
  );
  return contents.join("\n");
}

test("emits required AINews layout, archive, search, and responsive mobile CSS utilities", async () => {
  const css = await readCssTree(path.join(root, "dist"));

  assert.match(css, /\.briefing-app\b/);
  assert.match(css, /\.archive-rail\b/);
  assert.match(css, /\.tech-blog-filter-spacer\b/);
  assert.match(css, /\.search-shell\b/);
  assert.match(css, /\.search-load-more\b/);
  assert.match(css, /@media\s*\((?:max-width:|width<=)/);
});

test("renders used Input and Table UI primitives cleanly", async () => {
  const [{ Input }, { Table, TableBody, TableCell, TableRow }] = await Promise.all([
    vite.ssrLoadModule("/components/ui/input.tsx"),
    vite.ssrLoadModule("/components/ui/table.tsx"),
  ]);

  const inputHtml = renderToStaticMarkup(
    React.createElement(Input, { type: "search", placeholder: "HBM4" }),
  );
  assert.match(inputHtml, /data-slot="input"/);
  assert.match(inputHtml, /placeholder="HBM4"/);

  const tableHtml = renderToStaticMarkup(
    React.createElement(
      Table,
      null,
      React.createElement(
        TableBody,
        null,
        React.createElement(
          TableRow,
          null,
          React.createElement(TableCell, null, "TrendForce"),
        ),
      ),
    ),
  );
  assert.match(tableHtml, /data-slot="table"/);
  assert.match(tableHtml, /TrendForce/);
});

test("renders ArchiveRail and FilterBar deterministically", async () => {
  const [{ ArchiveRail }, { FilterBar }] = await Promise.all([
    vite.ssrLoadModule("/components/archive-rail.tsx"),
    vite.ssrLoadModule("/components/filter-bar.tsx"),
  ]);

  const railHtml = renderToStaticMarkup(
    React.createElement(ArchiveRail, {
      entries: [
        { id: "2027-01-01-1600", date: "2027.01.01", weekday: "금", time: "16:00", publicItemCount: 4 },
      ],
      selectedId: "2027-01-01-1600",
      onSelect: () => {},
    }),
  );
  assert.match(railHtml, /1 snapshots/);
  assert.match(railHtml, /2027\.01\.01/);
  assert.match(railHtml, /16:00/);

  const filterHtml = renderToStaticMarkup(
    React.createElement(FilterBar, {
      className: "category-filter",
      ariaLabel: "뉴스 상위 그룹 필터",
      options: ["전체", "일반", "China"],
      selected: "전체",
      totalCount: 4,
      counts: { 일반: 3, China: 1 },
      onSelect: () => {},
    }),
  );
  assert.match(filterHtml, /전체 · 4/);
  assert.match(filterHtml, /China · 1/);
});
