import assert from 'node:assert/strict';
import test from 'node:test';
import {
  validatePredeploy, classifyFetchFailure, ACTIVE_TECH_BLOGS,
  GLOBAL_RESEARCH, TELEGRAM_CHANNELS,
} from '../lib/briefing-guard.mjs';
const good = () => ({
  site: { workspaceAccessible: true, deploymentCapable: true, projectId: 'existing-site', liveVersion: '251', liveSourceCommit: 'currenthash', checkedOutCommit: 'currenthash' },
  archive: { readable: true, snapshots: [{id:'older-slot',contentHash:'a'}, {id:'2026-11-20-0900',contentHash:'old'}], publishedEntries: [] },
  ledger: { readable: true, fullHistoryChecked: true, entries: [] },
  payload: { targetSlot:'2026-11-20-0900', snapshots:[{id:'older-slot',contentHash:'a'}, {id:'2026-11-20-0900',contentHash:'new'}], sources: { techBlogs:[...ACTIVE_TECH_BLOGS],global:[...GLOBAL_RESEARCH],telegram:[...TELEGRAM_CHANNELS] }, publicSections:['Main News','Tech Blog','Global Market Research'], articles:[],mainNews:[],marketResearch:[] },
});
test('clean preflight is ready', () => assert.equal(validatePredeploy(good()).ready, true));
test('missing workspace blocks deployment', () => {const v=good(); v.site.workspaceAccessible=false;assert.equal(validatePredeploy(v).stage,'SOURCE_WORKSPACE_UNAVAILABLE')});
test('old bundle cannot overwrite current live version', () => {const v=good();v.site.checkedOutCommit='2026-09-09';assert.equal(validatePredeploy(v).ready,false)});
test('missing or unreadable ledger skips only semantic 72h comparison', () => {const missing=good();delete missing.ledger;const unreadable=good();unreadable.ledger.readable=false;for (const v of [missing,unreadable]) {const result=validatePredeploy(v);assert.equal(result.ready,true);assert.equal(result.comparison.mode,'PUBLISHED_ARCHIVE_EXACT_URL_TITLE_ONLY');assert.equal(result.comparison.fullHistoryChecked,false);assert.ok(result.warnings.some(x=>x.code==='72H_COMPARE_SKIPPED_NO_LEDGER'))}});
test('72h skip still blocks exact duplicates in published archive', () => {const v=good();delete v.ledger;v.skip72hComparison=true;v.archive.publishedEntries=[{canonicalUrl:'https://x.test/a',title:'Prior story'}];v.payload.articles=[{canonicalUrl:'https://x.test/a?utm_source=x',title:'New wording'}];assert.ok(validatePredeploy(v).problems.some(x=>x.code==='HISTORY_DUPLICATE'))});
test('72h skip requires an exact published-archive article index', () => {const v=good();delete v.ledger;delete v.archive.publishedEntries;v.skip72hComparison=true;assert.ok(validatePredeploy(v).problems.some(x=>x.code==='ARCHIVED_ARTICLE_INDEX_UNAVAILABLE'))});
test('duplicate IDs in the proposed archive are blocked', () => {const v=good();v.payload.snapshots.push({...v.payload.snapshots[0]});assert.ok(validatePredeploy(v).problems.some(x=>x.code==='DUPLICATE_SNAPSHOT_ID'))});
test('preserve every other archived snapshot byte-for-byte', () => {const v=good();v.payload.snapshots[0].contentHash='changed';assert.ok(validatePredeploy(v).problems.some(x=>x.code==='HISTORY_MUTATION'))});
test('active category sources are preserved while Tech Blog is narrowed to six publishers', () => {assert.deepEqual(ACTIVE_TECH_BLOGS, ['Samsung Semiconductor','SK hynix','Micron','CXMT','Kioxia','Sandisk']);assert.deepEqual(GLOBAL_RESEARCH,['TrendForce','Omdia','SemiAnalysis','TechInsights']);assert.equal(TELEGRAM_CHANNELS.length,9)});
test('unapproved source is not accepted in the active source list', () => {const v=good();v.payload.sources.techBlogs.push('AWS');assert.ok(validatePredeploy(v).problems.some(x=>x.code==='TECH_SOURCE_POLICY_MISMATCH'))});
test('unapproved publisher article is not accepted', () => {const v=good();v.payload.articles.push({title:'Launch',source:'AWS'});assert.ok(validatePredeploy(v).problems.some(x=>x.code==='UNAPPROVED_PUBLISHER'))});
test('new snapshots preserve Main News, Tech Blog, and Global Market Research', () => {const v=good();v.payload.publicSections=['Tech Blog'];assert.ok(validatePredeploy(v).problems.some(x=>x.code==='PUBLIC_SECTION_POLICY_MISMATCH'))});
test('other Global Market Research publishers are rejected', () => {const v=good();v.payload.marketResearch=[{title:'Study',source:'Reuters'}];assert.ok(validatePredeploy(v).problems.some(x=>x.code==='GLOBAL_SOURCE_NOT_ALLOWLISTED'))});
test('Telegram channels remain at the established active allowlist', () => {const v=good();v.payload.sources.telegram.push('another_channel');assert.ok(validatePredeploy(v).problems.some(x=>x.code==='TELEGRAM_SOURCE_POLICY_MISMATCH'))});
test('duplicate history is blocked without material update', () => {const v=good();v.ledger.entries=[{canonicalUrl:'https://x.test/a?utm_source=z',title:'A news'}];v.payload.articles=[{canonicalUrl:'https://x.test/a',title:'A news'}];assert.ok(validatePredeploy(v).problems.some(x=>x.code==='HISTORY_DUPLICATE'))});
test('parser-empty switches immediately, not retry', () => assert.equal(classifyFetchFailure({parserEmpty:true,attempt:1}).action,'NEXT_OFFICIAL_FALLBACK'));
test('HTTP 503 retries only until 5 total attempts', () => {assert.equal(classifyFetchFailure({status:503,attempt:4}).action,'RETRY_SAME_REQUEST');assert.equal(classifyFetchFailure({status:503,attempt:5}).action,'STOP_SOURCE')});
test('robots/access-denied does not retry', () => assert.equal(classifyFetchFailure({status:403,attempt:1}).action,'STOP_SOURCE'));

test('new unrelated snapshot id is never allowed', () => {const v=good();v.payload.snapshots.push({id:'another-slot',contentHash:'x'});assert.ok(validatePredeploy(v).problems.some(x=>x.code==='HISTORY_UNEXPECTED_NEW_SLOT'))});
