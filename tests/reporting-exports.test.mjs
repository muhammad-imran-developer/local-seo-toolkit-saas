// Final reporting improvements: unchecked-link reasons, crawl coverage,
// broken-count exclusion, CSV export, old-audit fallback.
// Run: node tests/reporting-exports.test.mjs
import assert from 'node:assert';
import {
  classifyUncheckedReason, crawlCoverage, unverifiedLinksOf,
  verifiedBrokenLinks, brokenLinkCount, buildIssuesCsv, csvEscape,
  issuesCsvFilename, OLD_AUDIT_REASON,
} from '../src/lib/reporting-exports.mjs';
import { toCloudPayload } from '../src/lib/cloud-sync.mjs';
import { buildAuditReport } from '../src/lib/seo/audit.js';

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log('PASS', name); };

check('reason classification: timeout/dns/ssl/blocked/network/other', () => {
  assert.equal(classifyUncheckedReason({ errorCode: 'TIMEOUT' }).reason, 'timeout');
  assert.equal(classifyUncheckedReason({ error: 'Request timed out after 5s.' }).reason, 'timeout');
  assert.equal(classifyUncheckedReason({ errorCode: 'ENOTFOUND' }).reason, 'DNS error');
  assert.equal(classifyUncheckedReason({ errorCode: 'CERT_HAS_EXPIRED' }).reason, 'SSL/TLS error');
  assert.equal(classifyUncheckedReason({ status: 403 }).reason, 'blocked request');
  assert.equal(classifyUncheckedReason({ status: 429 }).reason, 'blocked request');
  assert.equal(classifyUncheckedReason({ errorCode: 'ECONNRESET', error: 'socket hang up' }).reason, 'network error');
  assert.equal(classifyUncheckedReason({ status: 418 }).reason, 'other');
  assert.equal(classifyUncheckedReason({}).reason, OLD_AUDIT_REASON);
});

check('coverage: partial 15 of 48 = 31%, complete = 100%, old audit null', () => {
  const partial = crawlCoverage({
    summary: { pagesCrawled: 15 },
    crawlMeta: { partial: true, queueRemaining: 33, discoveredUrls: 48, crawlLimit: 15, robotsBlockedCount: 2 },
  });
  assert.equal(partial.percent, 31);
  assert.equal(partial.label, 'Crawl coverage: 15 of 48 discovered URLs crawled (31%)');
  assert.ok(partial.definition.includes('not a percentage of the entire website'));
  assert.equal(partial.robotsBlocked, 2);
  const complete = crawlCoverage({
    summary: { pagesCrawled: 3 },
    crawlMeta: { partial: false, queueRemaining: 0, discoveredUrls: 3, crawlLimit: 10 },
  });
  assert.equal(complete.percent, 100);
  assert.equal(crawlCoverage({ summary: { pagesCrawled: 5 }, issues: [] }), null);
  // Older crawlMeta without discoveredUrls derives crawled+queued.
  const derived = crawlCoverage({ summary: { pagesCrawled: 10 }, crawlMeta: { queueRemaining: 10 } });
  assert.equal(derived.percent, 50);
});

check('broken count NEVER includes not-tested/blocked/no-response links', () => {
  const audit = {
    brokenLinks: [
      { url: 'https://x.example/404', status: 404, type: 'external' },
      { url: 'https://x.example/500', status: 500, type: 'internal' },
      { url: 'https://x.example/blocked', status: 403, type: 'external' },
      { url: 'https://x.example/rate', status: 429, type: 'external' },
      { url: 'https://x.example/timeout', status: 0, type: 'external', unverified: true },
      { url: 'https://x.example/flagged', status: 404, type: 'external', unverified: true },
    ],
    crawlMeta: { unverifiedLinks: [{ url: 'https://y.example/', status: 0, type: 'external', reason: 'timeout' }] },
  };
  assert.equal(brokenLinkCount(audit), 2);
  assert.deepEqual(verifiedBrokenLinks(audit).map((b) => b.status), [404, 500]);
});

check('unverified list: reasons preserved, old audit honest fallback', () => {
  const fresh = unverifiedLinksOf({
    crawlMeta: { unverifiedLinks: [
      { url: 'https://a.example/', fromPage: 'https://site.example/', type: 'external', status: 403, reason: 'blocked request', detail: 'HTTP 403' },
      { url: 'https://b.example/', type: 'internal', status: 0, reason: 'not checked', detail: 'limit' },
    ] },
  });
  assert.equal(fresh.length, 2);
  assert.equal(fresh[0].reason, 'blocked request');
  assert.equal(fresh[1].type, 'internal');
  const old = unverifiedLinksOf({
    crawlMeta: { unverifiedLinks: [{ url: 'https://old.example/', status: 0, type: 'external', unverified: true }] },
  });
  assert.equal(old[0].reason, OLD_AUDIT_REASON);
});

const sampleAudit = {
  url: 'https://rodentcontrolrenton.com/',
  createdAt: '2026-12-26T03:00:00.000Z',
  scores: { overall: 84, local: 20 },
  summary: { critical: 1, warning: 1, passed: 1, notTested: 1, pagesCrawled: 15, brokenLinks: 1, unverifiedLinks: 2 },
  issues: [
    { name: 'LocalBusiness schema missing', checkId: 'localbusiness-schema', priority: 'critical', category: 'Local', url: 'https://rodentcontrolrenton.com/', explanation: 'No schema, "quoted" text', why: 'Local visibility', solution: 'Add schema', count: 1 },
    { name: 'Broken external links found (1)', checkId: 'broken-external-links', priority: 'warning', category: 'Links', url: 'https://doh.wa.gov/hantavirus', explanation: '=formula injection attempt', why: 'Trust', solution: 'Replace link', count: 1 },
    { name: 'HTTPS enabled', checkId: 'https', priority: 'passed', category: 'Technical', url: 'https://rodentcontrolrenton.com/', explanation: 'HTTPS ok', count: 1 },
    { name: 'Some links could not be verified', checkId: 'links-unverified', priority: 'not-tested', category: 'Links', url: 'https://kingcounty.gov/a', explanation: '2 unverified', why: 'False critical risk', solution: 'Check manually', count: 2,
      links: [
        { url: 'https://kingcounty.gov/a', fromPage: 'https://rodentcontrolrenton.com/', type: 'external', status: 0, reason: 'timeout', detail: 'Request timed out after 5s.' },
        { url: 'https://kingcounty.gov/b', fromPage: 'https://rodentcontrolrenton.com/services/', type: 'external', status: 403, reason: 'blocked request', detail: 'HTTP 403 — blocked' },
      ] },
  ],
  crawlMeta: { partial: true, queueRemaining: 33, discoveredUrls: 48, crawlLimit: 15, pagesCrawled: 15,
    unverifiedLinks: [
      { url: 'https://kingcounty.gov/a', type: 'external', status: 0, reason: 'timeout' },
      { url: 'https://kingcounty.gov/b', type: 'external', status: 403, reason: 'blocked request' },
    ] },
};

check('CSV: BOM, columns, escaping, formula guard, per-link expansion', () => {
  const csv = buildIssuesCsv(sampleAudit);
  assert.ok(csv.startsWith('\uFEFFseverity,check_id,title,category,affected_url,found_on_url'));
  const lines = csv.trim().split('\r\n');
  // header + 3 single issues + 2 expanded not-tested link rows
  assert.equal(lines.length, 6);
  assert.ok(csv.includes('"No schema, ""quoted"" text"'), 'comma/quote escaping');
  assert.ok(csv.includes("'=formula injection attempt"), 'formula injection guard');
  assert.ok(csv.includes('https://kingcounty.gov/a') && csv.includes('timeout'));
  assert.ok(csv.includes('https://kingcounty.gov/b') && csv.includes('blocked request'));
  assert.ok(csv.includes('2026-12-26T03:00:00.000Z'));
  assert.equal(csvEscape('a"b'), '"a""b"');
  assert.equal(issuesCsvFilename(sampleAudit), 'rodentcontrolrenton-com-seo-issues-2026-12-26.csv');
});

check('CSV old audit: unverified URLs exported with not-recorded reason', () => {
  const old = {
    url: 'https://old.example/', createdAt: '2026-12-20T00:00:00.000Z',
    issues: [{ name: 'Some links could not be verified', priority: 'not-tested', category: 'Links', url: 'https://z.example/', count: 1 }],
    crawlMeta: { unverifiedLinks: [{ url: 'https://z.example/', status: 0, type: 'external', unverified: true }] },
  };
  const csv = buildIssuesCsv(old);
  assert.ok(csv.includes('https://z.example/'));
  assert.ok(csv.includes(OLD_AUDIT_REASON));
});

check('cloud payload carries crawlMeta + reasons inside data jsonb', () => {
  const row = { id: 'a1', userId: 'u1', type: 'website', url: sampleAudit.url,
    scores: sampleAudit.scores, issues: sampleAudit.issues, summary: sampleAudit.summary,
    crawlMeta: sampleAudit.crawlMeta, createdAt: sampleAudit.createdAt };
  const p = toCloudPayload('audits', row);
  assert.equal(p.data.crawlMeta.coveragePercent ?? p.data.crawlMeta.discoveredUrls, 48);
  assert.equal(p.data.crawlMeta.unverifiedLinks[0].reason, 'timeout');
  assert.equal(p.data.issues[3].links.length, 2);
});

check('buildAuditReport: crawlMeta coverage/limit + summary counts exclude unverified', () => {
  const page = {
    url: 'https://example.com/', status: 200, title: 'Example', metaDescription: 'x'.repeat(80),
    h1: ['Example'], h2: [], h3: [], canonical: 'https://example.com/', canonicalCount: 1,
    viewport: 'width=device-width', lang: 'en', og: { title: 't', description: 'd', image: 'i', type: 'website' },
    images: { total: 0, missingAlt: [] }, links: { internal: [], external: ['https://ext.example/'], internalCount: 0, externalCount: 1 },
    wordCount: 300, headingLevels: [1], skippedHeadingLevels: [], phones: [], hasLocalBusinessSchema: false,
    localBusinessFields: {}, structuredData: [], invalidJsonLdCount: 0, https: true, urlDepth: 0,
    textSample: 'hello', textForSearch: 'hello', redirectChain: [], responseTimeMs: 100,
  };
  const report = buildAuditReport({
    startUrl: 'https://example.com/', finalUrl: 'https://example.com/',
    pages: [page], brokenLinks: [{ url: 'https://ext.example/dead', status: 404, fromPage: page.url, type: 'external', unverified: false }],
    unverifiedLinks: [
      { url: 'https://slow.example/', status: 0, fromPage: page.url, type: 'external', unverified: true, reason: 'timeout', detail: 'timed out' },
      { url: 'https://many.example/', status: 0, fromPage: page.url, type: 'external', unverified: true, reason: 'not checked', detail: 'limit' },
    ],
    robots: { found: true, disallowedCount: 0, sitemaps: ['https://example.com/sitemap.xml'] },
    sitemap: { found: true, url: 'https://example.com/sitemap.xml', urlCount: 1 },
    partial: true, partialReasons: ['page limit (1) reached'], queueRemaining: 3,
    queuedUrls: ['https://example.com/a'], crawlLimit: 1, discoveredUrls: 4,
    robotsBlocked: [], robotsBlockedCount: 0,
    linkCheckStats: { internalChecked: 0, internalTotal: 0, externalChecked: 1, externalTotal: 2 },
    canonicalChecks: [], canonicalUnchecked: 0, httpsRedirect: { checked: true, redirectsToHttps: true },
    duplicateUrlVariants: [],
  });
  assert.equal(report.crawlMeta.crawlLimit, 1);
  assert.equal(report.crawlMeta.discoveredUrls, 4);
  assert.equal(report.crawlMeta.coveragePercent, 25);
  assert.equal(report.summary.brokenLinks, 1);
  assert.equal(report.summary.unverifiedLinks, 2);
  const nt = report.issues.filter((i) => i.priority === 'not-tested' && i.links);
  assert.equal(nt.reduce((n, i) => n + i.links.length, 0), 2);
  const csv = buildIssuesCsv({ ...report, url: 'https://example.com/' });
  assert.ok(csv.includes('https://slow.example/') && csv.includes('timeout'));
  assert.ok(csv.includes('https://many.example/') && csv.includes('not checked'));
});

console.log(`\n${passed}/8 reporting-exports tests PASS`);
