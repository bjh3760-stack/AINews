import {
  PROHIBITED_PUBLIC_DOMAINS,
  REVIEWED_PUBLIC_COPY_START,
} from "./public-display-constants.mjs";

export { REVIEWED_PUBLIC_COPY_START };

export function getPublicArticleText(value: string) {
  return value.replace(/\s{2,}/g, " ").trim();
}

function getPublicSourceNames(source?: string) {
  return [...new Set((source ?? "")
    .split(/[\/|·]/u)
    .map((name) => name.trim())
    .filter(Boolean))]
    .sort((a, b) => b.length - a.length);
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function getPublicArticleTitle(value: string, source?: string) {
  let title = getPublicArticleText(value).replace(/^\*{1,2}|\*{1,2}$/g, "");
  const sourceNames = getPublicSourceNames(source);

  for (const seriesName of ["Weekly Radar", "Daily Express"]) {
    if (!sourceNames.includes(seriesName)) continue;

    for (const publisher of sourceNames.filter((name) => name !== seriesName)) {
      const seriesPrefix = new RegExp(
        `^${escapeRegExp(publisher)}\\s+${escapeRegExp(seriesName)}\\s+\\d{1,3}\\s*[,，:：]?\\s*`,
        "iu",
      );
      title = title.replace(seriesPrefix, "").trimStart();
    }
  }

  for (const sourceName of sourceNames) {
    const escapedName = escapeRegExp(sourceName);
    const markdownPrefix = new RegExp(
      `^\\*{0,2}\\[\\s*${escapedName}\\s*[,，:：]?\\s*\\]\\([^)]*\\)\\*{0,2}\\s*[,，:：]?\\s*`,
      "iu",
    );
    const bracketedPrefix = new RegExp(
      `^(?:\\[|\\()\\s*${escapedName}\\s*(?:\\]|\\))\\s*[,，:：]?\\s*`,
      "iu",
    );
    const plainPrefix = new RegExp(
      `^${escapedName}(?:\\s*[,，:：|·–—-]\\s*|(?:은|는|이|가|의)\\s*)`,
      "iu",
    );

    title = title
      .replace(markdownPrefix, "")
      .replace(bracketedPrefix, "")
      .replace(plainPrefix, "")
      .trimStart();
  }

  return title.replace(/^\*{1,2}|\*{1,2}$/g, "").trim();
}

const publicationLeadPatterns = [
  /^게시일은\s*(?:공식\s*기사\s*본문\s*기준\s*)?\d{4}(?:[./-]\d{1,2}[./-]\d{1,2}|\s*년\s*\d{1,2}월\s*\d{1,2}일)(?:이며\s*(?:게시\s*)?(?:시각|시간)(?:은|이)?\s*(?:표시되지\s*않았음|미공개|공개되지\s*않았음|확인되지\s*않았음))?(?:임)?\.?\s*/iu,
  /^\d{1,2}[./-]\d{1,2}(?:[./-]\d{2,4})?(?:이며|,)\s*(?:게시\s*)?(?:시각|시간)(?:은|이)?\s*(?:표시되지\s*않았음|미공개|공개되지\s*않았음|확인되지\s*않았음)\.?\s*/iu,
  /^[^.!?\n]{1,120}?(?:은|는)\s+\d{1,2}월\s+\d{1,2}일[^.!?\n]{0,160}?(?:게시|발행|출판)[^.!?\n]{0,80}?에서\s*/u,
  /^[^.!?\n]{1,120}?(?:은|는)\s+\d{1,2}월\s+\d{1,2}일\s+\d{1,2}:\d{2}(?::\d{2})?\s+(?:UTC|KST|[^.!?\n]*?시간)(?:\s*\([^)]*\))?\s*에\s*/u,
  /^[^.!?\n]{1,120}?(?:은|는)\s+\d{1,2}월\s+\d{1,2}일\s*\(날짜만 공개\)\s*/u,
  /^\d{1,2}:\d{2}(?::\d{2})?\s*(?:KST|UTC)\s+(?:최초 공개,?\s*\d{1,2}:\d{2}\s*업데이트|원보도 후\s*)?(?:공개|발표|보도|신규|후속\s*보강|보강)?\.?\s*/u,
  /^\d{1,2}:\d{2}(?::\d{2})?~\d{1,2}:\d{2}(?::\d{2})?\s*KST\s+공개\.\s*/u,
];

export function getPublicArticleSummary(value: string, source?: string) {
  let summary = getPublicArticleText(value);

  summary = summary.replace(
    /^(?:게시일|발행일|publication date)\s*[:：]\s*\d{4}[./-]\d{1,2}[./-]\d{1,2}\s*(?:\([^)]*\))?\s*[.!?]?\s*/iu,
    "",
  );

  for (const pattern of publicationLeadPatterns) {
    summary = summary.replace(pattern, "").trimStart();
  }

  const sourceNames = getPublicSourceNames(source);

  for (const sourceName of sourceNames) {
    const escapedName = escapeRegExp(sourceName);
    const sourceLead = new RegExp(`^${escapedName}(?:은|는|이|가)\\s*`, "iu");
    summary = summary.replace(sourceLead, "").trimStart();
  }

  return summary
    .replace(/(?:기사\s*)?게시\s*(?:시각|시간)(?:은|이)\s*(?:\d{1,2}:\d{2}(?::\d{2})?\s*(?:KST|UTC|중국시간|대만시간)?|표시되지\s*않았음|미공개|공개되지\s*않았음)[.!?]?\s*/gu, "")
    .trim();
}

export function getPublicSourceName(source: string) {
  return source.trim() || "원출처 미확인";
}

export function isReviewedPublicBriefing(briefingId: string) {
  return briefingId.localeCompare(REVIEWED_PUBLIC_COPY_START) >= 0;
}

export function getDisplayArticleTitle(
  briefingId: string,
  value: string,
  source?: string,
) {
  return isReviewedPublicBriefing(briefingId)
    ? getPublicArticleText(value)
    : getPublicArticleTitle(value, source);
}

export function getDisplayArticleSummary(
  briefingId: string,
  value: string,
  source?: string,
) {
  return isReviewedPublicBriefing(briefingId)
    ? getPublicArticleText(value)
    : getPublicArticleSummary(value, source);
}

// Collection, ranking, deduplication, and coverage notes are internal audit data.
// They must never enter the public executive summary, even if a future payload
// builder accidentally includes them.
const internalSummaryPatterns = [
  /^선별\s*뉴스\s*요약\s*:/i,
  /이전\s*회차\s*결과.*최신\s*회차/i,
  /공개\s*가능한\s*신규\s*(선별\s*)?후보/i,
  /Window\s*내\s*검증\s*가능한\s*신규\s*공개\s*후보/i,
];

export function getPublicExecutiveSummary(summaries: readonly string[]) {
  return summaries
    .filter((summary) => !internalSummaryPatterns.some((pattern) => pattern.test(summary)))
    .map(getPublicArticleText)
    .filter(Boolean);
}

export function isPublicArticleUrl(value?: string | null): value is string {
  const trimmed = value?.trim();
  if (!trimmed) return false;

  try {
    const parsed = new URL(trimmed);
    const hostname = parsed.hostname.toLowerCase().replace(/\.$/, "");
    const prohibited = PROHIBITED_PUBLIC_DOMAINS.some((domain) => hostname === domain || hostname.endsWith(`.${domain}`));
    return !prohibited && (parsed.protocol === "http:" || parsed.protocol === "https:");
  } catch {
    return false;
  }
}
