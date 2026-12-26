// Regression tests for issue-label bugs found in the rodentcontrolrenton.com
// PDF (2026-12-26): failed checks showed positive titles, e.g.
// "LocalBusiness schema present [CRITICAL]" when no schema existed.
// Run: node tests/issue-labels.test.mjs
import assert from 'node:assert';
import { buildAuditReport, analyzeLocalSeo } from '../src/lib/seo/audit.js';
import { gbpChecklistScore } from '../src/lib/content.js';
import { CHECK_LABELS, resolveDisplayTitle, titleForOutcome } from '../src/lib/seo/issue-labels.mjs';
import { compareAudits } from '../src/lib/audit-compare.mjs';

let passed = 0;
const check = (name, fn) => { fn(); passed += 1; console.log('PASS', name); };

const page = (over = {}) => ({
  url: 'https://example.com/', status: 200, https: true, redirectChain: [],
  canonical: 'https://example.com/', canonicalCount: 1,
  title: 'Plumber in Austin, TX | ABC Plumbing', titleLength: 36,
  metaDescription: 'x'.repeat(140), metaDescriptionLength: 140,
  h1: ['Plumber in Austin'], h2: ['Services'], h3: [],
  headingLevels: [1, 2], skippedHeadingLevels: [],
  images: { total: 1, missingAlt: [], emptyAlt: 0 },
  links: { internal: [], external: ['https://ext.example/'], internalCount: 1, externalCount: 1 },
  og: { title: 't', description: 'd', image: '/og.jpg', type: 'website' },
  structuredData: ['Plumber'], invalidJsonLdCount: 0,
  viewport: true, lang: 'en', robotsMeta: '', xRobotsTag: '',
  wordCount: 600, urlLength: 20, hasUnderscores: false, urlDepth: 1,
  hasLocalBusinessSchema: true, localBusinessFields: { name: true, address: true, telephone: true, openingHours: true, geo: true },
  hasAddressHint: true, hasPhoneHint: true, hasMapsEmbed: true, hasOpeningHoursHint: true,
  phones: ['5125550100'], bodyHash: 'h1', textSample: 'Austin plumber',
  ...over,
});
const crawl = (over = {}) => ({
  startUrl: 'https://example.com/', finalUrl: 'https://example.com/',
  pages: [page()], brokenLinks: [], unverifiedLinks: [],
  robots: { found: true, url: 'https://example.com/robots.txt', disallowedCount: 1, sitemaps: ['https://example.com/sitemap.xml'] },
  sitemap: { found: true, url: 'https://example.com/sitemap.xml', urlCount: 5, validXml: true },
  canonicalChecks: [], canonicalUnchecked: 0, robotsBlocked: [],
  duplicateUrlVariants: [], linkCheckStats: { internalChecked: 1, internalTotal: 1, externalChecked: 1, externalTotal: 1 },
  httpsRedirect: { checked: true, redirectsToHttps: true, finalUrl: 'https://example.com/' },
  partial: false, partialReasons: [], queueRemaining: 0, queuedUrls: [],
  ...over,
});
const find = (report, checkId) => report.issues.filter((i) => i.checkId === checkId);

// --- Bug 1: LocalBusiness schema present [CRITICAL] when missing
check('bug1 failing: schema missing title is problem wording + critical', () => {
  const r = buildAuditReport(crawl({ pages: [page({ hasLocalBusinessSchema: false, structuredData: [] })] }));
  const [i] = find(r, 'localbusiness-schema');
  assert.equal(i.name, 'LocalBusiness schema missing');
  assert.equal(i.priority, 'critical');
});
check('bug1 passing: schema present title is positive + passed', () => {
  const r = buildAuditReport(crawl());
  const [i] = find(r, 'localbusiness-schema');
  assert.equal(i.name, 'LocalBusiness schema present');
  assert.equal(i.priority, 'passed');
});

// --- Bug 2: No broken external links [WARNING] with 2 broken
check('bug2 failing: broken external links title shows count + warning', () => {
  const r = buildAuditReport(crawl({
    brokenLinks: [
      { url: 'https://dead1.example/', status: 404, type: 'external' },
      { url: 'https://dead2.example/', status: 500, type: 'external' },
    ],
  }));
  const [i] = find(r, 'broken-external-links');
  assert.equal(i.name, 'Broken external links found (2)');
  assert.equal(i.priority, 'warning');
  assert.equal(i.count, 2);
});
check('bug2 passing: no broken external links title positive + passed', () => {
  const r = buildAuditReport(crawl());
  const [i] = find(r, 'broken-external-links');
  assert.equal(i.name, 'No broken external links');
  assert.equal(i.priority, 'passed');
});

// --- Bug 3: Heading hierarchy has no skipped levels [WARNING] when skipped
check('bug3 failing: heading levels skipped title + warning', () => {
  const r = buildAuditReport(crawl({
    pages: [page({ headingLevels: [1, 3], skippedHeadingLevels: ['H1 → H3'] })],
  }));
  const [i] = find(r, 'heading-hierarchy');
  assert.match(i.name, /^Heading levels skipped/);
  assert.equal(i.priority, 'warning');
});
check('bug3 passing: heading hierarchy title positive + passed', () => {
  const r = buildAuditReport(crawl());
  const [i] = find(r, 'heading-hierarchy');
  assert.equal(i.name, 'Heading hierarchy has no skipped levels');
  assert.equal(i.priority, 'passed');
});

// --- Registry completeness: every check pass != fail, not-tested neutral
check('registry: every check has distinct pass/fail titles', () => {
  const ids = Object.keys(CHECK_LABELS);
  assert.ok(ids.length >= 70, `expected 70+ checks, got ${ids.length}`);
  for (const [id, l] of Object.entries(CHECK_LABELS)) {
    assert.ok(l.pass && l.fail, `${id} missing pass/fail`);
    assert.notEqual(l.pass, l.fail, `${id} pass title equals fail title`);
    if (l.notTested) assert.notEqual(l.notTested, l.pass, `${id} notTested equals pass`);
  }
  console.log(`  registry checks: ${ids.length}`);
});

// --- No failed issue anywhere carries its check's pass title
check('no critical/warning issue uses a pass title (failing site)', () => {
  const r = buildAuditReport(crawl({
    pages: [page({
      https: false, title: '', titleLength: 0, metaDescription: '', metaDescriptionLength: 0,
      h1: [], canonical: '', viewport: false, lang: '', og: {}, structuredData: [],
      hasLocalBusinessSchema: false, hasAddressHint: false, hasPhoneHint: false,
      hasMapsEmbed: false, hasOpeningHoursHint: false, wordCount: 10,
      images: { total: 2, missingAlt: ['/a.jpg'], emptyAlt: 1 },
      headingLevels: [1, 3], skippedHeadingLevels: ['H1 → H3'], invalidJsonLdCount: 1,
    })],
    robots: { found: false, disallowedCount: 0, sitemaps: [] },
    sitemap: { found: false, url: '', urlCount: 0 },
    brokenLinks: [{ url: 'https://example.com/gone', status: 404, type: 'internal' }],
  }));
  for (const i of r.issues) {
    if (i.priority === 'critical' || i.priority === 'warning') {
      const labels = CHECK_LABELS[i.checkId];
      if (labels) assert.notEqual(i.name, labels.pass, `${i.checkId} failed but shows pass title`);
    }
    if (i.priority === 'not-tested') {
      const labels = CHECK_LABELS[i.checkId];
      if (labels) assert.notEqual(i.name, labels.pass, `${i.checkId} not-tested shows pass title`);
    }
  }
  // counts derived from list match summary
  assert.equal(r.summary.critical, r.issues.filter((i) => i.priority === 'critical').length);
  assert.equal(r.summary.warning, r.issues.filter((i) => i.priority === 'warning').length);
  assert.equal(r.summary.passed, r.issues.filter((i) => i.priority === 'passed').length);
  assert.equal(r.summary.notTested, r.issues.filter((i) => i.priority === 'not-tested').length);
});

// --- Legacy saved audits: render-time correction, data untouched
check('legacy old audit titles corrected at render', () => {
  assert.equal(resolveDisplayTitle({ name: 'LocalBusiness schema present', priority: 'critical', count: 1 }),
    'LocalBusiness schema missing');
  assert.equal(resolveDisplayTitle({ name: 'No broken external links', priority: 'warning', count: 2 }),
    'Broken external links found (2)');
  assert.equal(resolveDisplayTitle({ name: 'Heading hierarchy has no skipped levels', priority: 'warning' }),
    'Heading levels skipped');
  assert.equal(resolveDisplayTitle({ name: 'LocalBusiness schema present', priority: 'passed' }),
    'LocalBusiness schema present');
  assert.equal(resolveDisplayTitle({ name: 'Some custom check', priority: 'warning' }), 'Some custom check');
});

// --- Legacy neutral topic titles (old GBP/local audits) as warnings
check('legacy neutral topic titles render problem wording at warning/critical', () => {
  assert.equal(resolveDisplayTitle({ name: 'Reviews & ratings', priority: 'warning' }),
    'Reviews & ratings need attention');
  assert.equal(resolveDisplayTitle({ name: 'Reviews & ratings', priority: 'critical' }),
    'Reviews & ratings need attention');
  assert.equal(resolveDisplayTitle({ name: 'Citation / NAP consistency', priority: 'warning' }),
    'Citation / NAP consistency needs attention');
  assert.equal(resolveDisplayTitle({ name: 'Citation / NAP consistency', priority: 'critical' }),
    'Citation / NAP inconsistencies found');
  // Passed stays positive, not-tested stays neutral manual wording.
  assert.equal(resolveDisplayTitle({ name: 'Reviews & ratings', priority: 'passed' }),
    'Reviews & ratings healthy');
  assert.equal(resolveDisplayTitle({ name: 'Citation / NAP consistency', priority: 'not-tested' }),
    'Citation / NAP consistency (manual check)');
});

// --- Comparison: old-title audit vs new-title audit = same check identity
check('compare old vs new titles: remaining, not new+fixed', () => {
  const before = { scores: { overall: 80 }, issues: [
    { name: 'LocalBusiness schema present', priority: 'critical', category: 'Local' },
    { name: 'No broken external links', priority: 'passed', category: 'Links' },
  ] };
  const after = { scores: { overall: 82 }, issues: [
    { name: 'LocalBusiness schema missing', checkId: 'localbusiness-schema', priority: 'critical', category: 'Local' },
    { name: 'Broken external links found (2)', checkId: 'broken-external-links', priority: 'warning', category: 'Links', count: 2 },
  ] };
  const c = compareAudits(before, after);
  assert.equal(c.counts.remaining, 1);
  assert.equal(c.counts.newlyDetected, 1);
  assert.equal(c.counts.fixed, 0);
});

// --- Local + GBP labels
check('local audit fail titles are problem wording', () => {
  const local = analyzeLocalSeo({ name: 'ABC', city: 'Austin' }, { pages: [page({ hasLocalBusinessSchema: false })], finalUrl: 'https://example.com/' });
  const schema = local.issues.find((i) => i.checkId === 'local-schema');
  assert.equal(schema.name, 'LocalBusiness schema missing on website');
  assert.equal(schema.priority, 'warning');
  const manual = local.issues.filter((i) => i.priority === 'not-tested');
  assert.ok(manual.every((i) => /manual check|not tested/i.test(i.name)));
});
check('GBP fail titles are problem wording, warning variants distinct', () => {
  const gbp = gbpChecklistScore({ name: '', services: ['a'], photosCount: 5 });
  const byId = Object.fromEntries(gbp.checks.map((c) => [c.checkId, c]));
  assert.equal(byId['gbp-business-name'].name, 'Business name missing');
  assert.equal(byId['gbp-services'].name, 'Few services listed');
  assert.equal(byId['gbp-photos'].name, 'More photos needed');
});
check('titleForOutcome not-tested never pass/fail wording', () => {
  assert.match(titleForOutcome('canonical-targets-not-checked', 'not-tested'), /not checked/i);
});

console.log(`\n${passed} issue-label tests PASS`);
