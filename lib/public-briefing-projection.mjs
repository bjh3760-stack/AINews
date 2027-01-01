/**
 * Deterministic build-time projection for public Pages builds.
 *
 * Keeps archived data/briefings.ts and legacy snapshots untouched on disk
 * while stripping internal operational markers (such as 72H_COMPARE_SKIPPED_NO_LEDGER
 * and internal anchor notes) from archived `window` metadata before bundling.
 * All article content, titles, summaries, dates, times, and URLs remain identical.
 */

const INTERNAL_WINDOW_MARKER = "72H_COMPARE_SKIPPED_NO_LEDGER";
const WINDOW_PROP_RE = /^(\s*window:\s*)("(?:[^"\\]|\\.)*")(\s*,?\s*)$/gm;

export function sanitizePublicWindowText(rawWindow) {
  if (typeof rawWindow !== "string" || !rawWindow.includes(INTERNAL_WINDOW_MARKER)) {
    return rawWindow;
  }
  const head = rawWindow.split(";")[0].replace(/\b72H_COMPARE_SKIPPED_NO_LEDGER\b/g, "");
  const cleaned = head
    .replace(/^\s*Main News\s+/i, "")
    .replace(/\s{2,}/g, " ")
    .replace(/[.;\s]+$/, "")
    .trim();
  return cleaned || "수집 구간 정보 확인";
}

export function projectPublicBriefingsSource(source) {
  if (typeof source !== "string" || !source.includes(INTERNAL_WINDOW_MARKER)) {
    return source;
  }
  return source.replace(WINDOW_PROP_RE, (full, prefix, quoted, suffix) => {
    if (!quoted.includes(INTERNAL_WINDOW_MARKER)) return full;
    const rawValue = JSON.parse(quoted);
    const projected = sanitizePublicWindowText(rawValue);
    return `${prefix}${JSON.stringify(projected)}${suffix}`;
  });
}

export function publicBriefingProjectionPlugin() {
  return {
    name: "ainews-public-briefing-projection",
    enforce: "pre",
    transform(code, id) {
      const cleanId = id.split("?")[0].replace(/\\/g, "/");
      if (!cleanId.endsWith("/data/briefings.ts")) return null;
      const projected = projectPublicBriefingsSource(code);
      if (projected === code) return null;
      return { code: projected, map: null };
    },
  };
}
