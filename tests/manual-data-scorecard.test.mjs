// Phase 2: manual data validation, scorecard recompute, exec summary,
// roadmap preview, guidelines coverage.
// Run: node tests/manual-data-scorecard.test.mjs
import assert from 'node:assert';
import { validateManualData, manualDataForPreview, isManualScored, MANUAL_SECTIONS } from '../src/lib/manual-data.mjs';
import { buildScorecard, scorecardForAudit, SCORECARD_ELEMENTS } from '../src/lib/scorecard.mjs';
import { ELEMENT_GUIDELINES, buildExecSummary, buildRoadmapPreview } from '../src/lib/scorecard-insights.mjs';

let passed = 0;
const check = (name, fn) => { fn(); passed += 1; console.log('PASS', name); };

check('manual sections cover all scorecard manualKeys', () => {
  const keys = new Set(MANUAL_SECTIONS.map((s) => s.key));
  for (const e of SCORECARD_ELEMENTS.filter((x) => x.manualKey)) {
    assert.ok(keys.has(e.manualKey), `missing manual section for ${e.manualKey}`);
    assert.equal(MANUAL_SECTIONS.find((s) => s.key === e.manualKey).element, e.id);
  }
});

check('empty manual data cleans to {} (Unavailable, never fake)', () => {
  const { errors, cleaned } = validateManualData({ aiVisibility: { score: '', source: '', date: '' }, social: {} });
  assert.deepEqual(errors, []);
  assert.deepEqual(cleaned, {});
  const sc = buildScorecard({ issues: [], manualData: cleaned });
  const ai = sc.elements.find((e) => e.id === '3.1');
  assert.equal(ai.score, null);
  assert.equal(ai.status, 'unavailable');
});

check('score without source+date is a validation error and stripped', () => {
  const { errors, cleaned } = validateManualData({ aiVisibility: { score: '7', aiOverviewPresent: 'yes' } });
  assert.equal(errors.length, 1);
  assert.match(errors[0], /source and a date/);
  assert.equal(cleaned.aiVisibility.score, undefined);
  assert.equal(cleaned.aiVisibility.aiOverviewPresent, 'yes'); // metrics still saveable
  assert.equal(isManualScored(cleaned.aiVisibility), false);
});

check('valid scored entry recomputes element as Manual', () => {
  const { errors, cleaned } = validateManualData({
    aiVisibility: { score: '7', source: 'Manual check (ChatGPT/Perplexity)', date: '2026-12-26', aiOverviewPresent: 'yes', chatgptCitations: 'Cited once' },
    authority: { score: 5.5, source: 'Ahrefs', date: '2026-12-25', domainRating: '32', domainAuthority: '28' },
  });
  assert.deepEqual(errors, []);
  assert.equal(cleaned.authority.domainRating, 32); // coerced to number
  const sc = buildScorecard({ issues: [], manualData: cleaned });
  const ai = sc.elements.find((e) => e.id === '3.1');
  assert.equal(ai.score, 7);
  assert.equal(ai.status, 'manual');
  assert.equal(ai.rag, 'amber');
  const auth = sc.elements.find((e) => e.id === '4.3');
  assert.equal(auth.score, 5.5);
  assert.match(auth.findings.join(' '), /domainRating: 32/);
});

check('invalid values rejected: score range, negative metric, DR>100, future date, bad select', () => {
  const { errors } = validateManualData({
    gbp: { score: 11, source: 'GBP', date: '2026-12-26' },
    inboundLinks: { totalBacklinks: -5 },
    authority: { domainRating: 140 },
    social: { score: 6, source: 'Profiles', date: '2999-01-01' },
    serpFeatures: { localPack: 'maybe' },
  });
  assert.equal(errors.length, 5, errors.join(' | '));
});

check('preview strips unsourced score (never shows Manual scored)', () => {
  const preview = manualDataForPreview({ coreWebVitals: { score: '8', lcp: '2.4s', cls: '0.08' } });
  assert.equal(preview.coreWebVitals.score, undefined);
  const sc = buildScorecard({ issues: [], manualData: preview });
  const cwv = sc.elements.find((e) => e.id === '2.8');
  assert.equal(cwv.score, null);
  assert.equal(cwv.status, 'manual'); // data entered, no invented score
  assert.match(cwv.findings.join(' '), /lcp: 2\.4s/);
});

check('social + serp + backlinks fields round-trip flat', () => {
  const { errors, cleaned } = validateManualData({
    social: { linkedinFollowers: '1200', facebookFollowers: 3400, youtubeEngagement: '~40 likes/post', score: 6, source: 'Profiles', date: '2026-12-26' },
    serpFeatures: { localPack: 'owned', featuredSnippet: 'opportunity', score: 5, source: 'Manual SERP check', date: '2026-12-26' },
    inboundLinks: { totalBacklinks: 850, toxicLinks: 12, lost90d: 30, gained90d: 55 },
    competitiveLinkGap: { competitorName: 'rival.example', competitorDR: 41, competitorRootDomains: 210, competitorBacklinks: 1900 },
  });
  assert.deepEqual(errors, []);
  assert.equal(cleaned.social.linkedinFollowers, 1200);
  const sc = buildScorecard({ issues: [], manualData: cleaned });
  assert.equal(sc.elements.find((e) => e.id === '4.5').score, 6);
  assert.equal(sc.elements.find((e) => e.id === '1.12').score, 5);
  // Metrics without score: no fake /10 for 4.1 / 4.6
  assert.equal(sc.elements.find((e) => e.id === '4.1').score, null);
  assert.equal(sc.elements.find((e) => e.id === '4.6').score, null);
});

check('old audit (issues only, no scorecard/manualData) derives + accepts manual', () => {
  const old = {
    id: 'old1',
    issues: [
      { checkId: 'title-present', name: 'Title tag present', priority: 'passed', count: 10 },
      { checkId: 'meta-description-present', name: 'Meta description missing', priority: 'critical', count: 3, solution: 'Write descriptions.' },
      { checkId: 'keyword-in-title', name: 'Keyword not tested', priority: 'not-tested', count: 1 },
    ],
  };
  const sc = scorecardForAudit(old);
  assert.equal(sc.totalElements, 32);
  assert.equal(sc.derivedFrom, 'stored-issues');
  assert.equal(sc.elements.find((e) => e.id === '1.3').status, 'measured');
  const withManual = scorecardForAudit(old, { aiVisibility: { score: 4, source: 'Manual', date: '2026-12-26' } });
  assert.equal(withManual.elements.find((e) => e.id === '3.1').score, 4);
  assert.equal(withManual.elements.find((e) => e.id === '3.1').status, 'manual');
});

const auditFixture = {
  issues: [
    { checkId: 'broken-internal-links', name: 'Broken internal links', priority: 'critical', count: 9, solution: 'Fix links.' },
    { checkId: 'https-enabled', name: 'HTTPS not enabled', priority: 'critical', count: 1, solution: 'Install SSL.' },
    { checkId: 'title-length', name: 'Title length', priority: 'warning', count: 5, solution: 'Shorten titles.' },
    { checkId: 'image-alt-text', name: 'Images missing alt', priority: 'warning', count: 20, solution: 'Add alt text.' },
    { checkId: 'localbusiness-schema', name: 'LocalBusiness schema missing', priority: 'warning', count: 1, solution: 'Add schema.' },
    { checkId: 'thin-content', name: 'Thin content', priority: 'warning', count: 4, solution: 'Expand pages.' },
  ],
  scoreBreakdown: { checks: [
    { checkId: 'broken-internal-links', earned: 0, possible: 10 },
    { checkId: 'https-enabled', earned: 0, possible: 5 },
    { checkId: 'title-length', earned: 2, possible: 8 },
  ] },
};

check('exec summary top-9: buckets capped, critical first, no duplicates', () => {
  const sc = scorecardForAudit(auditFixture);
  const sum = buildExecSummary(auditFixture, sc);
  assert.ok(sum.fixFirst.length <= 3 && sum.fixNext.length <= 3 && sum.buildOut.length <= 3);
  assert.ok(sum.total <= 9);
  assert.equal(sum.fixFirst[0].title, 'Broken internal links'); // biggest point loss
  assert.ok(sum.fixFirst.every((a) => a.priority === 'critical' || sum.fixFirst.length > 2));
  const titles = [...sum.fixFirst, ...sum.fixNext, ...sum.buildOut].map((a) => a.title);
  assert.equal(new Set(titles).size, titles.length, 'duplicate in top-9');
  assert.ok(sum.buildOut.some((a) => /Measure/.test(a.title)), 'unscored element in Build Out');
});

check('exec summary on clean audit stays honest (no invented actions)', () => {
  const clean = { issues: [{ checkId: 'title-present', name: 'Title present', priority: 'passed', count: 5 }] };
  const sum = buildExecSummary(clean, scorecardForAudit(clean));
  assert.equal(sum.fixFirst.length, 0);
});

check('roadmap preview groups critical/warning/build-out', () => {
  const sc = scorecardForAudit(auditFixture);
  const rm = buildRoadmapPreview(auditFixture, sc);
  assert.equal(rm.length, 3);
  assert.equal(rm[0].days, 'Days 1–30');
  assert.ok(rm[0].actions.some((a) => a.title === 'Broken internal links'));
  assert.ok(rm[0].actions.every((a) => a.priority === 'critical'));
  assert.ok(rm[1].actions.some((a) => a.title === 'LocalBusiness schema missing'), 'authority/local warning in 31-60');
  assert.ok(rm[2].actions.some((a) => /Measure & improve/.test(a.title)), 'unscored elements in 61-90');
});

check('guidelines exist for all 32 elements', () => {
  for (const e of SCORECARD_ELEMENTS) assert.ok(ELEMENT_GUIDELINES[e.id]?.length > 30, `guideline missing ${e.id}`);
});

console.log(`\n${passed} checks PASS`);
