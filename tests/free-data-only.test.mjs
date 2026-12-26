// Free-data-only rule: elements requiring paid/external data are not in
// the tool at all. Scorecard, insights, keywords CSV and old saved audits
// must never surface Unavailable/manual paid-data elements.
// Run: node tests/free-data-only.test.mjs
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { buildScorecard, scorecardForAudit, SCORECARD_ELEMENTS, SCORECARD_GROUPS } from '../src/lib/scorecard.mjs';
import { buildExecSummary, buildRoadmapPreview, ELEMENT_GUIDELINES } from '../src/lib/scorecard-insights.mjs';
import { generateKeywords, keywordsToCsv } from '../src/lib/keywords.js';

let passed = 0;
function check(name, fn) {
  try { fn(); passed += 1; console.log(`PASS ${name}`); }
  catch (e) { console.error(`FAIL ${name}: ${e.message}`); process.exitCode = 1; }
}

const REMOVED = ['1.11', '1.12', '2.8', '3.1', '3.6', '4.1', '4.2', '4.3', '4.5', '4.6'];

check('scorecard model: 22 measured elements, no removed ids, no linking group', () => {
  assert.equal(SCORECARD_ELEMENTS.length, 22);
  assert.deepEqual(SCORECARD_GROUPS.map((g) => g.id), ['content', 'technical', 'ai']);
  for (const id of REMOVED) assert.ok(!SCORECARD_ELEMENTS.some((e) => e.id === id), id);
  assert.ok(SCORECARD_ELEMENTS.every((e) => Array.isArray(e.checks) && e.checks.length > 0));
});

check('built scorecard: only measured/not-tested, no Unavailable text', () => {
  const sc = buildScorecard({ issues: [], manualData: { authority: { score: 9 } } });
  assert.ok(sc.elements.every((e) => ['measured', 'not-tested'].includes(e.status)));
  assert.ok(!JSON.stringify(sc).includes('Unavailable'));
  assert.match(sc.note, /free measured data only/);
});

check('old saved audit with manualData + old 32-element scorecard renders cleaned', () => {
  const old = {
    issues: [{ name: 'Title tag present', checkId: 'title-present', priority: 'passed', count: 5 }],
    manualData: { aiVisibility: { score: 7, source: 'x', date: '2026-01-01' }, authority: { score: 6 } },
    scorecard: { totalElements: 32, elements: [{ id: '3.1', group: 'ai', title: 'AI Overview Visibility (GEO)', score: 7, status: 'manual' }] },
  };
  const sc = scorecardForAudit(old);
  assert.equal(sc.totalElements, 22);
  assert.ok(!sc.elements.some((e) => REMOVED.includes(e.id)));
});

check('exec summary + roadmap never mention removed elements or manual entry', () => {
  const audit = { issues: [{ name: 'Schema missing', checkId: 'localbusiness-schema', priority: 'critical', solution: 'Add schema.' }] };
  const sc = buildScorecard({ issues: audit.issues });
  const text = JSON.stringify(buildExecSummary(audit, sc)) + JSON.stringify(buildRoadmapPreview(audit, sc));
  for (const bad of ['Unavailable', 'manual data', 'AI Overview Visibility', 'Domain Authority']) {
    assert.ok(!text.includes(bad), bad);
  }
  for (const id of REMOVED) assert.ok(!(id in ELEMENT_GUIDELINES), `guideline ${id}`);
});

check('keywords CSV has no volume/difficulty/CPC/Unavailable columns', () => {
  const csv = keywordsToCsv(generateKeywords({ keyword: 'plumber', city: 'Austin' }));
  assert.equal(csv.split('\n')[0], 'Keyword,Group,Intent,Suggested Page');
  assert.ok(!csv.includes('Unavailable'));
});

check('src sweep: no Unavailable / paid-tool names anywhere', () => {
  const bad = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(js|mjs)$/.test(name)) {
        const text = readFileSync(p, 'utf8');
        if (/Unavailable|unavailable|not available yet|no data source|Ahrefs|Semrush|\bMoz\b|manualData|ManualDataPanel|PAGESPEED_API_KEY|Search Volume|Keyword Difficulty/.test(text)) bad.push(p);
      }
    }
  };
  walk(new URL('../src', import.meta.url).pathname);
  assert.deepEqual(bad, []);
});

console.log(`\nfree-data-only: ${passed}/6 PASS`);
