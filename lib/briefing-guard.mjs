/**
 * Non-mutating safeguards for an existing AI Tech Daily Brief Site.
 * This module NEVER writes site content or claims a deployment occurred.
 * It should be called before build/save/deploy against authoritative live state.
 */
import {
  APPROVED_GLOBAL_RESEARCH_SOURCES,
  APPROVED_TECH_BLOG_SOURCES,
} from './public-display-constants.mjs';

export const ACTIVE_TECH_BLOGS = APPROVED_TECH_BLOG_SOURCES;
export const GLOBAL_RESEARCH = APPROVED_GLOBAL_RESEARCH_SOURCES;
export const TELEGRAM_CHANNELS = Object.freeze([
  'kwusa', 'chinadagudong', 'merITz_tech', 'china_kis',
  'GlobalTechMoon', 'KISemicon', 'joonsungkim', 'HANAchina', 'autoteamkorea',
]);
export const TELEGRAM_TERMINALS = Object.freeze([
  'DIRECT_LIVE', 'POST_LIVE', 'FALLBACK_LIVE',
  'CORROBORATED_LIVE', 'STALE_WARNING', 'BLOCKED',
]);
const ACTIVE_TECH_BLOG_SET = new Set(ACTIVE_TECH_BLOGS);
const GLOBAL_RESEARCH_SET = new Set(GLOBAL_RESEARCH);

const nonempty = (x) => typeof x === 'string' && x.trim().length > 0;
const setOf = (v) => new Set(Array.isArray(v) ? v : []);
const normTitle = (s) => String(s ?? '').toLowerCase().normalize('NFKC').replace(/[\p{P}\p{S}\s]/gu, '');
const canonicalKey = (s) => {
  if (!nonempty(s)) return null;
  try {
    const u = new URL(s);
    if (!['http:', 'https:'].includes(u.protocol)) return null;
    for (const key of [...u.searchParams.keys()]) {
      if (/^(?:utm_|fbclid|gclid|ref$|source$)/i.test(key)) u.searchParams.delete(key);
    }
    u.hash = '';
    return u.toString().replace(/\/$/, '');
  } catch { return null; }
};
const issue = (code, detail = '') => ({ code, detail });

export function classifyFetchFailure({ status, error, parserEmpty = false, stale = false, attempt = 1 }) {
  if (parserEmpty || stale) return { action: 'NEXT_OFFICIAL_FALLBACK', terminal: false, reason: parserEmpty ? 'PARSER_EMPTY' : 'STALE' };
  const code = String(error ?? '').toUpperCase();
  if (['AUTH', 'ROBOTS', 'CAPTCHA', 'PAYWALL'].some(s => code.includes(s)) || [401, 403, 404].includes(Number(status))) {
    return { action: 'STOP_SOURCE', terminal: true, reason: `NON_RETRYABLE_${status || code}` };
  }
  const retryable = [429, 500, 502, 503, 504].includes(Number(status)) || /(TIMEOUT|DNS|ECONN|NETWORK|SERVICE UNAVAILABLE)/.test(code);
  if (retryable && attempt < 5) return { action: 'RETRY_SAME_REQUEST', terminal: false, reason: String(status || error) };
  return { action: 'STOP_SOURCE', terminal: true, reason: retryable ? 'RETRY_BUDGET_EXHAUSTED' : 'UNCLASSIFIED_FAILURE' };
}

/** Returns only diagnostic findings; NEVER infers Site usability from a backup. */
export function validatePredeploy(input) {
  const problems = [];
  const warnings = [];
  const p = (code, detail) => problems.push(issue(code, detail));
  if (!input || typeof input !== 'object') return { ready: false, stage: 'SOURCE_WORKSPACE_UNAVAILABLE', problems: [issue('MISSING_INPUT')] };
  const { site, archive, ledger, payload } = input;
  const ledgerAvailable = ledger?.readable === true
    && ledger?.fullHistoryChecked === true
    && Array.isArray(ledger?.entries);
  const skip72hComparison = input.skip72hComparison === true || !ledgerAvailable;
  if (skip72hComparison) warnings.push(issue('72H_COMPARE_SKIPPED_NO_LEDGER', 'No comparable 72-hour candidate ledger was available; exact URL/title checks against the published archive remain enabled'));
  if (!site?.workspaceAccessible || !site?.deploymentCapable) p('SOURCE_WORKSPACE_UNAVAILABLE', 'Current Site workspace and deploy interface are required');
  if (!nonempty(site?.projectId) || !nonempty(site?.liveVersion) || !nonempty(site?.liveSourceCommit) || !nonempty(site?.checkedOutCommit)) p('MISSING_CURRENT_SITE_IDENTITY');
  if (site?.liveSourceCommit !== site?.checkedOutCommit) p('SOURCE_VERSION_MISMATCH', 'Never overwrite the current Site from an older source commit');
  if (!archive?.readable || !Array.isArray(archive?.snapshots)) p('ARCHIVE_UNAVAILABLE');
  if (skip72hComparison && (!archive?.readable || !Array.isArray(archive?.publishedEntries))) p('ARCHIVED_ARTICLE_INDEX_UNAVAILABLE', 'Exact archive URL/title checks are required when the 72-hour comparison is skipped');
  if (!nonempty(payload?.targetSlot) || !Array.isArray(payload?.snapshots) || !Array.isArray(payload?.articles)) p('PAYLOAD_INVALID');
  const sourceList = payload?.sources?.techBlogs;
  if (!Array.isArray(sourceList) || sourceList.join('|') !== ACTIVE_TECH_BLOGS.join('|')) p('TECH_SOURCE_POLICY_MISMATCH', 'Required: exactly six approved Tech Blog sources');
  if (!Array.isArray(payload?.sources?.global) || payload.sources.global.join('|') !== GLOBAL_RESEARCH.join('|')) p('GLOBAL_SOURCE_POLICY_MISMATCH');
  if (!Array.isArray(payload?.sources?.telegram) || payload.sources.telegram.join('|') !== TELEGRAM_CHANNELS.join('|')) p('TELEGRAM_SOURCE_POLICY_MISMATCH');
  if (!Array.isArray(payload?.publicSections) || payload.publicSections.join('|') !== 'Main News|Tech Blog|Global Market Research') p('PUBLIC_SECTION_POLICY_MISMATCH', 'New snapshots must preserve the three requested categories');
  const archiveSnapshotList = archive?.snapshots ?? [];
  const old = new Map(archiveSnapshotList.map(s => [s.id, s.contentHash]));
  const next = new Map((payload?.snapshots ?? []).map(s => [s.id, s.contentHash]));
  if (next.size !== (payload?.snapshots ?? []).length) p('DUPLICATE_SNAPSHOT_ID');
  for (const [id, hash] of old) {
    if (id !== payload?.targetSlot && next.get(id) !== hash) p('HISTORY_MUTATION', id);
  }
  for (const id of next.keys()) {
    if (id !== payload?.targetSlot && !old.has(id)) p('HISTORY_UNEXPECTED_NEW_SLOT', id);
  }
  const target = (payload?.snapshots ?? []).find(s => s.id === payload?.targetSlot);
  if (!target || !nonempty(target.contentHash)) p('TARGET_SLOT_MISSING');

  const articles = payload?.articles ?? [];
  const mainNews = Array.isArray(payload?.mainNews) ? payload.mainNews : [];
  const researchArticles = Array.isArray(payload?.marketResearch) ? payload.marketResearch : [];
  const allArticles = [...articles, ...mainNews, ...researchArticles];
  const comparableLedgerEntries = ledgerAvailable ? ledger.entries : [];
  const knownEntries = [...comparableLedgerEntries, ...(archive?.publishedEntries ?? [])];
  const knownUrls = new Set(knownEntries.map(a => canonicalKey(a.canonicalUrl ?? a.url)).filter(Boolean));
  const knownTitles = new Set(knownEntries.map(a => normTitle(a.title)).filter(Boolean));
  const knownEvents = new Set(comparableLedgerEntries.map(a => a.eventKey).filter(nonempty));
  for (const a of researchArticles) {
    if (nonempty(a.source) && !GLOBAL_RESEARCH_SET.has(a.source)) p('GLOBAL_SOURCE_NOT_ALLOWLISTED', a.title);
  }
  const seenUrls = new Set(), seenTitles = new Set();
  for (const a of articles) {
    if (!ACTIVE_TECH_BLOG_SET.has(String(a.source ?? ''))) p('UNAPPROVED_PUBLISHER', a.title);
  }
  for (const a of allArticles) {
    const u = canonicalKey(a.canonicalUrl), t = normTitle(a.title);
    if (a.canonicalUrl && !u) p('INVALID_CANONICAL_URL', a.title);
    if (!t) p('MISSING_ARTICLE_TITLE');
    if ((u && seenUrls.has(u)) || (t && seenTitles.has(t))) p('DUPLICATE_WITHIN_PAYLOAD', a.title);
    const exactArchiveDuplicate = (u && knownUrls.has(u)) || (t && knownTitles.has(t));
    const ledgerDuplicate = !skip72hComparison && nonempty(a.eventKey) && knownEvents.has(a.eventKey);
    if (!a.materialUpdate && (exactArchiveDuplicate || ledgerDuplicate)) p('HISTORY_DUPLICATE', a.title);
    if (u) seenUrls.add(u);
    if (t) seenTitles.add(t);
  }
  const codes = setOf(problems.map(p => p.code));
  let stage = 'READY_TO_BUILD';
  if (codes.has('SOURCE_WORKSPACE_UNAVAILABLE') || codes.has('MISSING_CURRENT_SITE_IDENTITY') || codes.has('SOURCE_VERSION_MISMATCH')) stage = 'SOURCE_WORKSPACE_UNAVAILABLE';
  else if (codes.has('ARCHIVE_UNAVAILABLE') || codes.has('ARCHIVED_ARTICLE_INDEX_UNAVAILABLE') || codes.has('LEDGER_UNAVAILABLE')) stage = 'LEDGER_OR_CHECKPOINT_UNAVAILABLE';
  else if (problems.length) stage = 'PAYLOAD_INTEGRITY_NOT_ESTABLISHED';
  return {
    ready: problems.length === 0,
    stage,
    problems,
    warnings,
    comparison: {
      mode: skip72hComparison ? 'PUBLISHED_ARCHIVE_EXACT_URL_TITLE_ONLY' : 'FULL_72H_LEDGER',
      fullHistoryChecked: !skip72hComparison && ledger?.fullHistoryChecked === true,
    },
  };
}
