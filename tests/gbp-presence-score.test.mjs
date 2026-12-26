// GBP presence evidence + score explanation tests.
// Run: node tests/gbp-presence-score.test.mjs
import { extractGbpEvidence, gbpVerifyLinks, findContactLinks } from '../src/lib/seo/gbp-presence.mjs';
import { buildScoreExplanation } from '../src/lib/score-explanation.mjs';
import { buildAuditReport } from '../src/lib/seo/audit.js';

let pass = 0, fail = 0;
const check = (name, cond, extra = '') => {
  if (cond) { pass += 1; console.log(`PASS ${name}`); }
  else { fail += 1; console.log(`FAIL ${name} ${extra}`); }
};

// ---- GBP: strong evidence (place_id + g.page + writereview)
const strong = extractGbpEvidence([{
  url: 'https://abcplumbing.example/',
  html: `<html><head><title>ABC Plumbing</title>
    <script type="application/ld+json">{"@context":"https://schema.org","@type":"Plumber","name":"ABC Plumbing","telephone":"+1-512-555-0100","address":{"@type":"PostalAddress","streetAddress":"123 Main St","addressLocality":"Austin"},"sameAs":["https://www.google.com/maps/place/ABC+Plumbing"]}</script></head>
    <body><a href="https://www.google.com/maps/search/?api=1&query=ABC&query_place_id=ChIJ123abc">Find us</a>
    <a href="https://g.page/abc-plumbing">Google profile</a>
    <a href="https://search.google.com/local/writereview?placeid=ChIJ123abc">Review us</a></body></html>`,
}]);
check('gbp strong verdict', strong.verdict.level === 'strong');
check('gbp place_id parsed', strong.evidence.find((e) => e.id === 'place-id')?.found === true);
check('gbp g.page found', strong.evidence.find((e) => e.id === 'g-page')?.found === true);
check('gbp writereview found', strong.evidence.find((e) => e.id === 'write-review')?.found === true);
check('gbp schema sameAs google', strong.evidence.find((e) => e.id === 'schema-sameas-google')?.found === true);
check('gbp detected name+city', strong.detected.businessName === 'ABC Plumbing' && strong.detected.city === 'Austin');
check('gbp verdict never claims definite existence', !/GBP exists|profile exists/i.test(strong.verdict.title));

// ---- GBP: some evidence (embed + schema only)
const some = extractGbpEvidence([{
  url: 'https://shop.example/',
  html: `<html><head><title>Corner Shop</title>
    <script type="application/ld+json">{"@type":"Store","name":"Corner Shop","address":{"@type":"PostalAddress","addressLocality":"Lahore"}}</script></head>
    <body><iframe src="https://www.google.com/maps/embed?pb=xyz"></iframe></body></html>`,
}]);
check('gbp some verdict', some.verdict.level === 'some');
check('gbp embed found', some.evidence.find((e) => e.id === 'maps-embed')?.found === true);
check('gbp some verdict honest may-exist', /may still exist/i.test(some.verdict.explanation));

// ---- GBP: no evidence
const none = extractGbpEvidence([{
  url: 'https://rodentcontrolrenton.com/',
  html: '<html><head><title>Rodent Control Renton</title></head><body><h1>Rodent Control</h1><a href="/contact/">Contact</a></body></html>',
}]);
check('gbp none verdict', none.verdict.level === 'none');
check('gbp none honest not-proof', /does NOT prove/i.test(none.verdict.explanation));
check('gbp none all not found', none.evidence.every((e) => !e.found));

// ---- verify links + contact links
const links = gbpVerifyLinks('ABC Plumbing', 'Austin');
check('verify maps link', links.mapsSearch.includes('google.com/maps/search/ABC%20Plumbing%20Austin'));
check('verify google link', links.googleSearch.includes('google.com/search?q='));
const contact = findContactLinks(
  '<a href="/contact-us/">Contact</a><a href="https://other.com/contact">X</a><a href="/about/">About</a><a href="/services/">Services</a>',
  'https://example.com/', 2);
check('contact links same-host bounded', contact.length === 2 && contact.every((u) => u.startsWith('https://example.com/')));

// ---- Score explanation math
const audit = {
  scores: { overall: 70, technical: 100, onPage: 80, content: 60, local: 34 },
  scoreBreakdown: {
    buckets: {
      technical: { earned: 50, possible: 50 }, onPage: { earned: 40, possible: 50 },
      content: { earned: 30, possible: 50 }, local: { earned: 34, possible: 100 },
    },
    checks: [
      { bucket: 'local', name: 'LocalBusiness schema missing', status: 'critical', possible: 22, earned: 0, fix: 'Add LocalBusiness schema' },
      { bucket: 'local', name: 'Phone number missing', status: 'warning', possible: 20, earned: 0, fix: 'Add phone' },
      { bucket: 'local', name: 'Address visible', status: 'passed', possible: 20, earned: 20, fix: '' },
      { bucket: 'local', name: 'Maps embed missing', status: 'warning', possible: 14, earned: 0, fix: 'Embed map' },
      { bucket: 'local', name: 'Hours mentioned', status: 'passed', possible: 14, earned: 14, fix: '' },
      { bucket: 'local', name: 'Location pages', status: 'warning', possible: 10, earned: 0, fix: 'Create pages' },
      { bucket: 'technical', name: 'HTTPS enabled', status: 'passed', possible: 50, earned: 50, fix: '' },
    ],
  },
  issues: [
    { name: 'PageSpeed not tested', priority: 'not-tested', category: 'Technical' },
  ],
};
const exp = buildScoreExplanation(audit);
const local = exp.categories.find((c) => c.key === 'local');
check('exp local missing 66', local.missing === 66);
check('exp local sorted biggest loss first', local.checks[0].name.includes('schema') && local.checks[1].name.includes('Phone'));
check('exp points lost sum = missing (possible=100)', local.losing.reduce((s, c) => s + c.scorePointsLost, 0) === 66);
check('exp summary mentions missing + top loss', /66 points missing/.test(local.summary) && /schema/.test(local.summary));
check('exp projection top3 = 34+22+20+14=90', local.projectedAfterTopFixes === 90);
check('exp overall contribution local', exp.overall.contributions.find((c) => c.label === 'Local').missingContribution === 13.2);
check('exp not-tested excluded from checks', exp.categories.find((c) => c.key === 'technical').checks.every((c) => c.status !== 'not-tested'));
check('exp not-tested listed separately', exp.categories.find((c) => c.key === 'technical').notTested.length === 1);

// ---- Legacy audit fallback (no per-check data)
const legacy = buildScoreExplanation({
  scores: { overall: 50, technical: 60, onPage: 50, content: 50, local: 20 },
  issues: [
    { name: 'LocalBusiness schema missing', priority: 'critical', category: 'Local', solution: 'Add schema' },
    { name: 'Missing meta description', priority: 'warning', category: 'On-Page', solution: 'Add meta' },
  ],
});
const legacyLocal = legacy.categories.find((c) => c.key === 'local');
check('legacy note honest', /did not store per-check points/.test(legacyLocal.legacyNote));
check('legacy issues listed with fix', legacyLocal.legacyIssues.length === 1 && legacyLocal.legacyIssues[0].fix === 'Add schema');
check('legacy no fake points', legacyLocal.checks.length === 0 && legacyLocal.projectedAfterTopFixes === null);

// ---- Audit engine records per-check points summing to buckets
const report = buildAuditReport({
  startUrl: 'https://example.com/', finalUrl: 'https://example.com/',
  pages: [{
    url: 'https://example.com/', status: 200, https: true, title: 'Example Title For Testing Here',
    titleLength: 30, metaDescription: 'x'.repeat(140), metaDescriptionLength: 140,
    h1: ['Hello'], h2: ['Section'], wordCount: 500, canonical: 'https://example.com/',
    canonicalCount: 1, viewport: true, lang: 'en', og: { title: 't', description: 'd', image: 'i', type: 'website' },
    schemaTypes: [], jsonLdCount: 0, invalidJsonLdCount: 0, headingSkips: [],
    images: { total: 0, missingAlt: [], emptyAlt: 0 },
    links: { internal: [], external: [], internalCount: 0, externalCount: 0 },
    textSample: 'hello world', bodyHash: 'abc',
  }],
  brokenLinks: [], unverifiedLinks: [],
  robots: { found: true, content: 'User-agent: *\nSitemap: https://example.com/sitemap.xml', disallowedCount: 0 },
  sitemap: { found: true, url: 'https://example.com/sitemap.xml', status: 200, urlCount: 1, valid: true },
});
const checks = report.scoreBreakdown.checks || [];
check('engine records checks', checks.length > 10, `got ${checks.length}`);
for (const bucket of ['technical', 'onPage', 'content', 'local']) {
  const sumPossible = checks.filter((c) => c.bucket === bucket).reduce((s, c) => s + c.possible, 0);
  const sumEarned = checks.filter((c) => c.bucket === bucket).reduce((s, c) => s + c.earned, 0);
  const b = report.scoreBreakdown.buckets[bucket];
  check(`engine ${bucket} points sum to bucket`, Math.abs(sumPossible - b.possible) < 0.01 && Math.abs(sumEarned - b.earned) < 0.15,
    `checks ${sumEarned}/${sumPossible} bucket ${b.earned}/${b.possible}`);
}
const exp2 = buildScoreExplanation(report);
check('engine explanation local reasons', exp2.categories.find((c) => c.key === 'local').losing.length > 0);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
