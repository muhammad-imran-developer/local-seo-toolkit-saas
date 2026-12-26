// Phase 1 Master checks + 32-element scorecard tests.
// Run: node tests/scorecard-checks.test.mjs
import assert from 'node:assert';
import { analyzePage } from '../src/lib/seo/crawler.js';
import { buildAuditReport } from '../src/lib/seo/audit.js';
import { buildScorecard, scorecardForAudit, ragFor, SCORECARD_ELEMENTS } from '../src/lib/scorecard.mjs';
import { CHECK_LABELS } from '../src/lib/seo/issue-labels.mjs';
import { extractGbpEvidence } from '../src/lib/seo/gbp-presence.mjs';

let passed = 0;
const check = (name, fn) => { fn(); passed += 1; console.log('PASS', name); };

const longPara = 'Rodent control in Renton removes rats and mice safely with licensed technicians, sealed entry points, trapping, sanitation guidance and follow-up visits for homes across the city every week. '.repeat(3);
const homeHtml = `<!doctype html><html lang="en"><head>
<title>Rodent Control Renton | Acme Pest</title>
<meta name="description" content="${'x'.repeat(140)}">
<meta name="description" content="second description">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="author" content="Jane Doe">
<meta property="article:modified_time" content="2026-12-01T10:00:00Z">
<meta property="og:title" content="t"><meta property="og:description" content="d">
<meta property="og:image" content="/og.jpg"><meta property="og:type" content="website">
<link rel="canonical" href="https://acme.example/">
<script async src="https://www.googletagmanager.com/gtag/js?id=G-ABC1234567"></script>
<script type="application/ld+json">{"@context":"https://schema.org","@graph":[
 {"@type":"LocalBusiness","name":"Acme Pest","telephone":"+1-425-555-0100","address":{"@type":"PostalAddress","streetAddress":"1 Main St","addressLocality":"Renton"},"openingHours":"Mo-Fr 08:00-17:00","geo":{"@type":"GeoCoordinates","latitude":47.4,"longitude":-122.2}},
 {"@type":"WebSite","name":"Acme"},{"@type":"WebPage","name":"Home"},
 {"@type":"FAQPage","mainEntity":[]},{"@type":"BreadcrumbList","itemListElement":[]},
 {"@type":"Article","author":{"@type":"Person","name":"Jane Doe"},"dateModified":"2026-12-01"}
]}</script></head><body>
<h1>Rodent Control Renton</h1><p>${longPara}</p>
<h2>How much does rodent control cost?</h2>
<p>Most Renton homes pay a flat inspection fee first, then a quoted price based on entry points, infestation size and sanitation needs before any work begins.</p>
<h2>Frequently Asked Questions</h2><p>Answers below. Licensed and insured, 12 years of experience.</p>
<p>By Jane Doe. Call (425) 555-0100. 1 Main Street, Renton, WA 98057. Open Mon-Fri 8am-5pm.</p>
<a href="/about/">About</a><a href="/contact/">Contact</a>
<a href="/privacy-policy/">Privacy</a><a href="/terms/">Terms</a>
<a href="/services/rodent-control-renton/">Rodent control service</a>
<a href="/click">click here</a>
<a href="https://www.cdc.gov/rodents" rel="nofollow">CDC guidance</a>
<a href="https://partner.example/deal" rel="sponsored">Partner</a>
<img src="/img/rodent-control-renton.webp" alt="Technician" loading="lazy" width="800" height="600">
<img src="/img/IMG_1234.jpg" alt="Van">
<img src="http://acme.example/insecure.jpg" alt="Insecure">
</body></html>`;

const home = analyzePage({
  url: 'https://acme.example/', status: 200, html: homeHtml, headers: {},
  redirectChain: [], redirectHops: [], responseTimeMs: 100, contentType: 'text/html',
});
home.crawlDepth = 0;

check('analyzePage Phase1 signals', () => {
  assert.equal(home.metaDescriptionCount, 2);
  assert.equal(home.analytics.ga4, true);
  assert.equal(home.mixedContentCount, 1);
  assert.equal(home.links.genericAnchorCount, 1);
  assert.equal(home.links.nofollowCount, 1);
  assert.equal(home.links.sponsoredCount, 1);
  assert.equal(home.images.genericFilenameCount, 1);
  assert.equal(home.images.modernFormatCount, 1);
  assert.equal(home.images.lazyCount, 1);
  assert.equal(home.images.dimensionsCount, 1);
  assert.ok(home.questionHeadingCount >= 1);
  assert.ok(home.directAnswerCount >= 1);
  assert.equal(home.hasFaqSection, true);
  assert.equal(home.authorSignals.authorSchema, true);
  assert.equal(home.authorSignals.personSchema, true);
  assert.ok(home.freshnessDates.length >= 1);
  assert.ok(home.credentialSignals.length >= 1);
});

const crawl = (over = {}) => ({
  startUrl: 'https://acme.example/', finalUrl: 'https://acme.example/',
  pages: [home], brokenLinks: [], unverifiedLinks: [],
  robots: { found: true, url: 'https://acme.example/robots.txt', disallowedCount: 1, sitemaps: ['https://acme.example/sitemap.xml'] },
  sitemap: {
    found: true, url: 'https://acme.example/sitemap.xml', urlCount: 3, validXml: true,
    urls: ['https://acme.example/', 'https://acme.example/about/', 'https://acme.example/orphan-page/'],
    sampleUrls: [], imageSitemapPresent: false,
  },
  canonicalChecks: [], canonicalUnchecked: 0, robotsBlocked: [],
  duplicateUrlVariants: [], linkCheckStats: { internalChecked: 0, internalTotal: 0, externalChecked: 0, externalTotal: 0 },
  httpsRedirect: { checked: true, redirectsToHttps: true, finalUrl: 'https://acme.example/', redirectHops: [{ url: 'http://acme.example/', status: 301, location: 'https://acme.example/' }] },
  imageSizeChecks: { sampled: 3, known: 2, unknown: 1, totalImages: 3, oversized: [{ src: 'https://acme.example/img/IMG_1234.jpg', bytes: 300 * 1024 }] },
  sitemapUrlChecks: { checked: 3, total: 3, noindex: [], redirects: ['https://acme.example/about/'], unverified: 0 },
  ssl: { checked: true, valid: true, daysLeft: 90, expiresAt: '2027-03-01T00:00:00.000Z', issuer: 'Test CA' },
  partial: false, partialReasons: [], queueRemaining: 0, queuedUrls: [],
  ...over,
});
const byId = (r, id) => r.issues.filter((i) => i.checkId === id);

// ---- keyword/brand supplied
const r1 = buildAuditReport(crawl(), { targetKeyword: 'rodent control renton', brandName: 'Acme Pest' });
check('keyword supplied: title/H1/first100 pass, URL fail (homepage)', () => {
  assert.equal(byId(r1, 'keyword-in-title')[0].priority, 'passed');
  assert.equal(byId(r1, 'keyword-in-h1')[0].priority, 'passed');
  assert.equal(byId(r1, 'keyword-first-100-words')[0].priority, 'passed');
  assert.equal(byId(r1, 'keyword-in-url')[0].priority, 'warning');
  assert.equal(byId(r1, 'brand-in-title')[0].priority, 'passed');
});
check('new checks fire with honest outcomes', () => {
  assert.equal(byId(r1, 'multiple-meta-descriptions')[0].priority, 'warning');
  assert.equal(byId(r1, 'generic-anchor-text')[0].priority, 'warning');
  assert.equal(byId(r1, 'mixed-content')[0].priority, 'warning');
  assert.equal(byId(r1, 'analytics-tags')[0].priority, 'passed');
  assert.equal(byId(r1, 'ssl-validity')[0].priority, 'passed');
  assert.match(byId(r1, 'ssl-validity')[0].explanation, /90 day/);
  assert.equal(byId(r1, 'image-oversized')[0].priority, 'warning');
  assert.equal(byId(r1, 'image-sitemap')[0].priority, 'warning');
  assert.equal(byId(r1, 'sitemap-noindex-redirect')[0].priority, 'warning');
  assert.equal(byId(r1, 'sitemap-orphans')[0].priority, 'warning');
  assert.match(byId(r1, 'sitemap-orphans')[0].explanation, /Partial-crawl caveat/);
  assert.equal(byId(r1, 'redirect-types')[0].priority, 'passed');
  assert.match(byId(r1, 'redirect-types')[0].explanation, /1 permanent.*0 temporary/);
  assert.equal(byId(r1, 'faq-section')[0].priority, 'passed');
  assert.equal(byId(r1, 'author-signals')[0].priority, 'passed');
  assert.equal(byId(r1, 'trust-pages')[0].priority, 'passed');
  assert.equal(byId(r1, 'legal-pages')[0].priority, 'passed');
  assert.equal(byId(r1, 'external-citations')[0].priority, 'passed');
  assert.equal(byId(r1, 'credentials-signals')[0].priority, 'passed');
  assert.match(byId(r1, 'credentials-signals')[0].explanation, /not verified/);
  assert.equal(byId(r1, 'schema-inventory')[0].priority, 'passed');
  assert.match(byId(r1, 'schema-inventory')[0].explanation, /FAQPage ✓/);
  assert.match(byId(r1, 'schema-inventory')[0].explanation, /HowTo —/);
  assert.equal(byId(r1, 'nofollow-sponsored-counts')[0].priority, 'passed');
  assert.match(byId(r1, 'nofollow-sponsored-counts')[0].explanation, /1 nofollow, 1 sponsored/);
  assert.equal(r1.signals.schemaInventory.length, 14);
  assert.equal(r1.auditInputs.targetKeyword, 'rodent control renton');
});
check('every new issue has registry labels', () => {
  for (const i of r1.issues) {
    if (i.checkId) assert.ok(CHECK_LABELS[i.checkId], `missing labels for ${i.checkId}`);
  }
});

// ---- keyword/brand NOT supplied -> Not Tested, no score impact
const r2 = buildAuditReport(crawl());
check('keyword not supplied: single not-tested, excluded from score', () => {
  const kw = byId(r2, 'keyword-in-title');
  assert.equal(kw.length, 1);
  assert.equal(kw[0].priority, 'not-tested');
  assert.match(kw[0].explanation, /No target keyword was supplied/);
  assert.equal(byId(r2, 'brand-in-title')[0].priority, 'not-tested');
  const breakdownIds = r2.scoreBreakdown.checks.map((c) => c.checkId);
  assert.ok(!breakdownIds.includes('keyword-in-title'));
  assert.ok(!breakdownIds.includes('brand-in-title'));
});
check('overall formula unchanged 30/30/20/20', () => {
  const s = r1.scores;
  assert.equal(s.overall, Math.round(s.technical * 0.3 + s.onPage * 0.3 + s.content * 0.2 + s.local * 0.2));
});

// ---- scorecard structure
check('scorecard: 32 elements, groups 12/10/5/5, gaps labelled', () => {
  const sc = r1.scorecard;
  assert.equal(sc.totalElements, 32);
  assert.equal(SCORECARD_ELEMENTS.length, 32);
  assert.deepEqual(sc.groups.map((g) => g.elementCount), [12, 10, 5, 5]);
  const ids = sc.elements.map((e) => e.id);
  assert.ok(ids.includes('1.10') && ids.includes('3.5') && ids.includes('4.5'));
  assert.ok(!ids.includes('3.4') && !ids.includes('4.4') && !ids.includes('05'));
  assert.ok(sc.gaps.some((g) => g.id === '3.4'));
  assert.ok(sc.gaps.some((g) => g.id === '05'));
  assert.ok(sc.gaps.some((g) => g.id === '06'));
  assert.match(sc.elements.find((e) => e.id === '1.10').note, /Template gap/);
});
check('scorecard: measured element math + RAG', () => {
  const sc = buildScorecard({
    scoreBreakdown: { checks: [
      { checkId: 'title-present', name: 'Title', possible: 10, earned: 10, status: 'passed' },
      { checkId: 'title-length', name: 'Length', possible: 8, earned: 4, status: 'warning' },
    ] },
    issues: [],
  });
  const el = sc.elements.find((e) => e.id === '1.3');
  assert.equal(el.score, 7.8); // 10 * 14/18
  assert.equal(el.rag, 'amber');
  assert.equal(el.status, 'measured');
  assert.match(el.calculation, /14\/18/);
  assert.equal(ragFor(3.9), 'red');
  assert.equal(ragFor(4), 'amber');
  assert.equal(ragFor(7.9), 'amber');
  assert.equal(ragFor(8), 'green');
  assert.equal(ragFor(null), null);
});
check('scorecard: unavailable manual elements have null score, never fake', () => {
  const sc = r1.scorecard;
  for (const id of ['1.11', '1.12', '2.8', '3.1', '3.6', '4.1', '4.2', '4.3', '4.5', '4.6']) {
    const el = sc.elements.find((e) => e.id === id);
    assert.equal(el.score, null, `${id} should be null`);
    assert.equal(el.status, 'unavailable', `${id} status`);
    assert.equal(el.rag, null);
  }
  // group % excludes unscored (linking group entirely unscored -> null)
  assert.equal(sc.groups.find((g) => g.id === 'linking').scorePercent, null);
  assert.ok(sc.scoredElements >= 20);
});
check('scorecard: manual data scores only with explicit score, labelled manual', () => {
  const sc = buildScorecard({
    issues: [], scoreBreakdown: null,
    manualData: {
      authority: { score: 6.5, source: 'Ahrefs DR 32', date: '2026-12-26' },
      inboundLinks: { totalBacklinks: 120, source: 'Ahrefs' },
      social: 3,
    },
  });
  const auth = sc.elements.find((e) => e.id === '4.3');
  assert.equal(auth.score, 6.5);
  assert.equal(auth.status, 'manual');
  assert.equal(auth.rag, 'amber');
  assert.match(auth.calculation, /Ahrefs DR 32/);
  const inbound = sc.elements.find((e) => e.id === '4.1');
  assert.equal(inbound.score, null); // metrics without score -> no invented score
  assert.equal(inbound.status, 'manual');
  assert.match(inbound.findings.join(' '), /totalBacklinks: 120/);
  const social = sc.elements.find((e) => e.id === '4.5');
  assert.equal(social.score, 3);
  assert.equal(social.rag, 'red');
});
check('scorecard: old audit derives from stored issues; missing data handled', () => {
  const old = {
    issues: [
      { name: 'Title tag present', checkId: 'title-present', priority: 'passed', count: 5 },
      { name: 'Title length outside 30–60 characters', checkId: 'title-length', priority: 'warning', count: 1 },
      { name: 'XML sitemap found', checkId: 'xml-sitemap', priority: 'passed', count: 1 },
    ],
  };
  const sc = scorecardForAudit(old);
  assert.equal(sc.derivedFrom, 'stored-issues');
  const title = sc.elements.find((e) => e.id === '1.3');
  assert.ok(title.score !== null && title.status === 'measured');
  assert.match(title.calculation, /older audit/);
  const empty = scorecardForAudit({});
  assert.equal(empty.totalElements, 32);
  assert.equal(empty.scoredElements, 0);
  const stored = scorecardForAudit({ scorecard: r1.scorecard, issues: [] });
  assert.equal(stored, r1.scorecard);
});
check('scorecard: not-tested element status when checks did not run', () => {
  const sc = r2.scorecard;
  const kw = sc.elements.find((e) => e.id === '1.1');
  // 1.1 also maps duplicate-h1/question-headings which ran, so measured;
  // keyword checks listed as not tested in findings.
  assert.equal(kw.status, 'measured');
  assert.match(kw.findings.join(' '), /keyword-in-title/);
});

// ---- GBP embed double-count fix
check('GBP: same embed URL not double-counted as generic maps link', () => {
  const res = extractGbpEvidence([{
    url: 'https://shop.example/',
    html: '<html><body><iframe src="https://www.google.com/maps/embed?pb=xyz"></iframe></body></html>',
  }]);
  assert.equal(res.evidence.find((e) => e.id === 'maps-embed').found, true);
  assert.equal(res.evidence.find((e) => e.id === 'maps-generic').found, false);
  const res2 = extractGbpEvidence([{
    url: 'https://shop.example/',
    html: '<html><body><iframe src="https://www.google.com/maps/embed?pb=xyz"></iframe><a href="https://www.google.com/maps">Maps</a></body></html>',
  }]);
  assert.equal(res2.evidence.find((e) => e.id === 'maps-generic').found, true);
});

console.log(`\n${passed} scorecard/checks tests PASS`);
