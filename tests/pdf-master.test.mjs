// Master-format PDF generation (cover, top-9, measured-elements
// scorecard, detailed sections, GBP section, 90-day roadmap,
// conclusion), old-audit PDF (derived scorecard labelled approximate),
// and CSV export intact (17 columns).
// Run: node tests/pdf-master.test.mjs
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { generateReportPdf } from '../src/lib/pdf.js';
import { buildScorecard, SCORECARD_ELEMENTS } from '../src/lib/scorecard.mjs';
import { buildIssuesCsv, ISSUE_CSV_COLUMNS } from '../src/lib/reporting-exports.mjs';

let passed = 0;
const check = (name, fn) => { const r = fn(); if (r?.then) return r.then(() => { passed++; console.log('PASS', name); }); passed++; console.log('PASS', name); return r; };

// Extract PDF text with pdftotext when available; fall back to scanning the
// raw (uncompressed) content streams so the test stays portable.
function pdfText(arrayBuffer) {
  const buf = Buffer.from(arrayBuffer);
  const tmp = path.join(os.tmpdir(), `pdf-master-test-${process.pid}.pdf`);
  try {
    fs.writeFileSync(tmp, buf);
    return execFileSync('pdftotext', ['-layout', tmp, '-'], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  } catch {
    return buf.toString('latin1').replace(/\\([()\\])/g, '$1');
  } finally {
    try { fs.unlinkSync(tmp); } catch { /* ignore */ }
  }
}

const issues = [
  { name: 'LocalBusiness schema missing', checkId: 'localbusiness-schema', priority: 'critical', category: 'Local',
    url: 'https://example.com/', count: 1,
    explanation: 'No LocalBusiness schema was found on any crawled page.',
    why: 'LocalBusiness schema tells Google your name, address, phone and hours.',
    solution: 'Add LocalBusiness JSON-LD with name, address, phone, geo and opening hours.' },
  { name: 'Business address not visible', checkId: 'business-address-visible', priority: 'warning', category: 'Local',
    url: 'https://example.com/', count: 1,
    explanation: 'No street address or postal code was found.',
    why: 'A visible, consistent address builds trust.',
    solution: 'Show the full business address in the footer and contact page.' },
  { name: 'Title tag present', checkId: 'title-present', priority: 'passed', category: 'On-Page',
    url: 'https://example.com/', count: 15, explanation: 'Titles present.', why: '', solution: '' },
  { name: 'Some links could not be verified', checkId: 'links-unverified', priority: 'not-tested', category: 'Links',
    url: 'https://slow.example.org/page', count: 1,
    explanation: '1 link(s) could not be verified (timeout).', why: 'A timeout is not proof of a broken link.',
    solution: 'Open the link manually or re-run the audit.' },
];
const scoreBreakdown = {
  formula: 'Overall = 30% Technical + 30% On-Page + 20% Content + 20% Local.',
  checks: [
    { checkId: 'title-present', name: 'Title tag present', earned: 10, possible: 10, status: 'passed' },
    { checkId: 'title-length', name: 'Title length', earned: 5, possible: 10, status: 'warning' },
    { checkId: 'localbusiness-schema', name: 'LocalBusiness schema', earned: 0, possible: 10, status: 'critical' },
    { checkId: 'business-address-visible', name: 'Business address visible', earned: 0, possible: 10, status: 'warning' },
    { checkId: 'phone-visible', name: 'Phone visible', earned: 10, possible: 10, status: 'passed' },
    { checkId: 'https-enabled', name: 'HTTPS enabled', earned: 10, possible: 10, status: 'passed' },
  ],
};
const manualData = {
  authority: { score: 6.5, source: 'Ahrefs', date: '2026-12-20', domainRating: 32 },
  social: { facebookFollowers: 1200, source: 'Facebook page', date: '2026-12-20' },
  coreWebVitals: { lcp: '2.4s', cls: 0.08, source: 'PageSpeed Insights', date: '2026-12-20' },
  aiVisibility: { note: 'Cited by ChatGPT for main query', source: 'Manual check', date: '2026-12-20' },
};
const audit = {
  url: 'https://example.com/', type: 'website', createdAt: '2026-12-26T05:00:00.000Z',
  scores: { overall: 72, local: 40, technical: 90, onPage: 80, content: 70 },
  issues, scoreBreakdown, manualData,
  scorecard: buildScorecard({ issues, scoreBreakdown, manualData }),
  summary: { critical: 1, warning: 1, passed: 1, notTested: 1, pagesCrawled: 15, brokenLinks: 1 },
  crawlMeta: {
    partial: true, partialReasons: ['page limit (15) reached with 5 URL(s) still queued'],
    queueRemaining: 5, queuedUrls: ['https://example.com/queued-page/'],
    pagesCrawled: 15, crawlLimit: 15, discoveredUrls: 20, coveragePercent: 75,
    robotsBlockedCount: 0,
    unverifiedLinks: [{ url: 'https://slow.example.org/page', reason: 'timeout', detail: 'Request timed out after 4s.', type: 'external', status: 0, fromPage: 'https://example.com/' }],
  },
  brokenLinks: [{ url: 'https://example.com/gone', status: 404 }],
};
const gbpAudit = {
  type: 'gbp', url: 'https://example.com/',
  gbpFactors: [
    { id: 'listing-verified-live', status: 'yes', notes: '' },
    { id: 'business-name', status: 'yes', notes: '' },
    { id: 'geo-tagged-photos', status: 'no', notes: 'No geo-tagged photos yet' },
  ],
  gbpMetrics: { totalReviews: 212, responseRate: 80 },
};

let masterText = '';
let masterPages = 0;
await check('master PDF generates with cover, top-9, scorecard, roadmap, conclusion', async () => {
  const out = await generateReportPdf({
    reportTitle: 'Local SEO Audit Report', companyName: 'Test Agency',
    contact: 'hello@testagency.example', preparedFor: 'Example Client',
    industry: 'Pest control', location: 'Renton, WA', preparedBy: 'Test Agency',
    websiteUrl: audit.url, audit, gbpAudit, download: false,
  });
  assert.ok(out.pages >= 8, `expected a multi-page master report, got ${out.pages}`);
  assert.ok(out.arrayBuffer.byteLength > 20000, 'PDF should not be trivially small');
  masterPages = out.pages;
  masterText = pdfText(out.arrayBuffer);
  const t = masterText.replace(/\s+/g, ' ');
  // Cover page
  for (const s of ['Prepared For', 'Example Client', 'Industry', 'Pest control', 'Location', 'Renton, WA',
    'Prepared By', 'Test Agency', 'Audit Date', 'Report Date', 'Confidential',
    'https://example.com/', 'Crawl limit: 15']) {
    assert.ok(t.includes(s), `cover missing: ${s}`);
  }
  // Score boxes / counts / honesty sections kept
  for (const s of ['OVERALL', 'LOCAL SEO', '1 critical', 'Local SEO score: 40/100',
    'PARTIAL CRAWL', 'https://example.com/queued-page/', 'Verified broken links: 1',
    'Not Tested Links — Complete List (1)', 'https://slow.example.org/page',
    'Why This Score? How to Reach 100', 'Critical Issues (1)', 'Warnings & Improvements (1)',
    'Passed Checks (1)', 'Not Tested (1)', 'Recommended Actions (in priority order)']) {
    assert.ok(t.includes(s), `honesty section missing: ${s}`);
  }
  // Executive summary top-9
  for (const s of ['Executive Summary', 'Fix These First', 'Fix These Next', 'Build This Out',
    'LocalBusiness schema missing']) {
    assert.ok(t.includes(s), `exec summary missing: ${s}`);
  }
  // Master scorecard: 22 measured elements, RAG, statuses, group averages
  assert.ok(t.includes('Master Scorecard — 22 Measured Elements'));
  assert.equal(SCORECARD_ELEMENTS.length, 22);
  assert.ok(t.includes('Elements requiring paid data are not included'));
  for (const gone of ['AI Overview Visibility', 'Inbound Followed Links', 'Domain Authority & Trust',
    'Social Media Signals', 'Competitive Link Gap', 'Keyword Cannibalization',
    'SERP Feature Opportunities', 'Core Web Vitals (LCP', 'Unavailable', 'Ahrefs', 'Manual Data &']) {
    assert.ok(!t.includes(gone), `removed paid-data content must not appear: ${gone}`);
  }
  for (const e of SCORECARD_ELEMENTS) {
    assert.ok(t.includes(e.id), `scorecard element id missing: ${e.id}`);
    assert.ok(t.includes(e.title), `scorecard element title missing: ${e.id} ${e.title}`);
  }
  for (const s of ['Group average', 'template weight', 'Red', 'Amber', 'Green',
    'Measured', 'Not Tested',
    'Template numbering gaps', '1.10', '3.4']) {
    assert.ok(t.includes(s), `scorecard missing: ${s}`);
  }
  // Detailed sections
  for (const s of ['Detailed Analysis', 'Analysis:', 'Recommendations:', 'Guidelines:', 'Evidence:', 'Calculation:']) {
    assert.ok(t.includes(s), `detailed section missing: ${s}`);
  }
  // GBP manual checklist
  for (const s of ['Google Business Profile — Manual Checklist (24 GMB Factors)',
    'Manually entered — not verified from Google', 'Geo-Tagged Photos', 'Not Checked',
    'Total Reviews: 212']) {
    assert.ok(t.includes(s), `GBP section missing: ${s}`);
  }
  // Roadmap + conclusion
  for (const s of ['90-Day Implementation Roadmap', 'Days 1–30 — Fix Foundation',
    'Days 31–60 — Build Authority', 'Days 61–90 — Scale & Measure',
    'Conclusion & Next Steps', 'Revisit this audit in 90 days']) {
    assert.ok(t.includes(s), `roadmap/conclusion missing: ${s}`);
  }
  console.log(`  master PDF: ${masterPages} pages`);
});

await check('old audit (no breakdown/scorecard/manual) PDF generates, scorecard labelled approximate', async () => {
  const oldAudit = {
    url: 'https://old.example.com/', createdAt: '2026-11-01T00:00:00.000Z',
    scores: { overall: 55, local: 30, technical: 60, onPage: 65, content: 50 },
    issues: [
      { name: 'LocalBusiness schema missing', checkId: 'localbusiness-schema', severity: 'critical',
        url: 'https://old.example.com/', explanation: 'None found.', why: 'Local signal.', solution: 'Add schema.' },
      { name: 'Title tag present', checkId: 'title-present', severity: 'passed', count: 8,
        url: 'https://old.example.com/', explanation: 'Present.', why: '', solution: '' },
    ],
    summary: { pagesCrawled: 8 },
  };
  const out = await generateReportPdf({
    companyName: 'Test Agency', clientName: 'Old Client',
    websiteUrl: oldAudit.url, audit: oldAudit, download: false,
  });
  assert.ok(out.pages >= 5);
  const t = pdfText(out.arrayBuffer).replace(/\s+/g, ' ');
  assert.ok(t.includes('derived approximately from its stored issues'), 'approximate label missing');
  assert.ok(t.includes('Master Scorecard — 22 Measured Elements'));
  assert.ok(t.includes('Prepared For') && t.includes('Old Client'));
  assert.ok(t.includes('Industry') && t.includes('Not provided'), 'missing cover fields labelled Not provided');
  assert.ok(t.includes('90-Day Implementation Roadmap'));
  assert.ok(t.includes('not included — no GBP checklist data'), 'GBP not-included label missing');
  assert.ok(!t.includes('Unavailable'), 'no Unavailable wording in PDF');
  console.log(`  old-audit PDF: ${out.pages} pages`);
});

await check('empty/minimal audit PDF still generates (no crash)', async () => {
  const out = await generateReportPdf({ audit: {}, download: false });
  assert.ok(out.pages >= 3);
  const t = pdfText(out.arrayBuffer).replace(/\s+/g, ' ');
  assert.ok(t.includes('Master Scorecard — 22 Measured Elements'));
});

check('CSV export intact: 17 columns, header + issue rows', () => {
  assert.equal(ISSUE_CSV_COLUMNS.length, 17);
  const csv = buildIssuesCsv(audit, { website: audit.url, auditDate: audit.createdAt });
  const lines = csv.trim().split('\n');
  assert.equal(lines[0].split(',').length, 17);
  assert.ok(lines.length >= 5, `expected header + rows, got ${lines.length}`);
  assert.ok(csv.includes('localbusiness-schema'));
  assert.ok(csv.includes('links-unverified'));
});

console.log(`\nAll ${passed} pdf-master checks passed.`);
