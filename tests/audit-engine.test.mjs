// Deterministic synthetic tests for the audit engine (local HTTP fixture).
// Run: node tests/audit-engine.test.mjs
import http from 'node:http';
import { crawlSite, urlKey, isDisallowed, parseRobots } from '../src/lib/seo/crawler.js';
import { buildAuditReport, analyzeLocalSeo } from '../src/lib/seo/audit.js';
import { validatePublicUrl } from '../src/lib/seo/ssrf.js';

let pass = 0, fail = 0;
const check = (name, cond, extra = '') => {
  if (cond) { pass += 1; console.log(`PASS ${name}`); }
  else { fail += 1; console.log(`FAIL ${name} ${extra}`); }
};

// URL normalization unit checks
check('urlKey www/trailing-slash', urlKey('https://www.Example.com/page/') === urlKey('http://example.com/page'));
check('urlKey tracking params', urlKey('https://example.com/p?utm_source=x&a=1') === urlKey('https://example.com/p?a=1'));
check('urlKey index.html', urlKey('https://example.com/dir/index.html') === urlKey('https://example.com/dir/'));
check('urlKey fragment', urlKey('https://example.com/p#sec') === urlKey('https://example.com/p'));
check('urlKey query order', urlKey('https://example.com/p?b=2&a=1') === urlKey('https://example.com/p?a=1&b=2'));
check('urlKey keeps real params', urlKey('https://example.com/p?id=1') !== urlKey('https://example.com/p?id=2'));

// Robots wildcard matching
const robots = parseRobots('User-agent: *\nDisallow: /private/\nDisallow: /*.pdf$\nAllow: /private/public.html\nSitemap: https://example.com/sitemap.xml\n');
check('robots disallow prefix', isDisallowed(robots.rules, '/private/x') === true);
check('robots allow wins longer', isDisallowed(robots.rules, '/private/public.html') === false);
check('robots wildcard pdf', isDisallowed(robots.rules, '/files/a.pdf') === true);
check('robots sitemap parsed', robots.sitemaps.length === 1);

// SSRF regression (no network needed for literals)
for (const bad of ['http://127.0.0.1/', 'http://10.0.0.5/', 'http://192.168.1.1/', 'http://169.254.169.254/latest/meta-data/', 'http://[::1]/', 'http://localhost:3000/', 'file:///etc/passwd']) {
  const v = await validatePublicUrl(bad);
  check(`SSRF blocks ${bad}`, v.ok === false);
}

// ---- Fixture site ----
const longText = 'Plumber in Austin offering drain cleaning water heater repair leak detection and emergency plumbing services for homes and businesses across the city with licensed insured technicians and upfront pricing every day. '.repeat(4);
const page = (title, body, extraHead = '') => `<!doctype html><html lang="en"><head><title>${title}</title>
<meta name="description" content="Austin plumber for drain cleaning, water heaters and emergency repairs. Licensed, insured, upfront pricing. Call today for fast local service.">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta property="og:title" content="${title}"><meta property="og:description" content="desc">
<meta property="og:image" content="/og.jpg"><meta property="og:type" content="website">${extraHead}</head>
<body>${body}</body></html>`;

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  const send = (code, body, type = 'text/html') => { res.writeHead(code, { 'Content-Type': type }); res.end(req.method === 'HEAD' ? undefined : body); };
  const redirect = (to) => { res.writeHead(301, { Location: to }); res.end(); };
  switch (u.pathname) {
    case '/robots.txt': return send(200, `User-agent: *\nDisallow: /private/\nSitemap: http://${req.headers.host}/sitemap.xml\n`, 'text/plain');
    case '/sitemap.xml': return send(200, `<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>http://${req.headers.host}/</loc></url><url><loc>http://${req.headers.host}/a</loc></url></urlset>`, 'application/xml');
    case '/': return send(200, page('Plumber in Austin, TX | ABC Plumbing', `<h1>Plumber in Austin</h1><p>${longText}</p>
      <a href="/a">A</a><a href="/a/">A slash</a><a href="/a?utm_source=news">A tracked</a>
      <a href="/b">B</a><a href="/missing-page">Broken</a><a href="/loop1">Loop</a>
      <a href="/chain1">Chain</a><a href="/private/secret">Private</a><a href="/dup1">Dup1</a><a href="/dup2">Dup2</a>
      <img src="/x.jpg"><p>Call (512) 555-0100 - 123 Main Street, Austin, TX 78701</p>`,
      `<link rel="canonical" href="/"><script type="application/ld+json">{"@context":"https://schema.org","@type":"Plumber","name":"ABC Plumbing","telephone":"+1-512-555-0100","address":{"@type":"PostalAddress","streetAddress":"123 Main Street","addressLocality":"Austin"}}</script>`));
    case '/a': return send(200, page('Same Title For Both Pages Here Ok', `<h1>Page A</h1><h3>Skipped level</h3><p>${longText}</p><a href="/">Home</a>`,
      '<link rel="canonical" href="/gone-canonical">'));
    case '/b': return send(200, page('Same Title For Both Pages Here Ok', `<p>${longText}</p><a href="/">Home</a>
      <script type="application/ld+json">{invalid json,,,}</script>`));
    case '/dup1': case '/dup2': return send(200, page(`Duplicate ${u.pathname} Page Title For Testing`, `<h1>Same H1</h1><p>${longText}</p><a href="/">Home</a>`));
    case '/loop1': return redirect('/loop2');
    case '/loop2': return redirect('/loop1');
    case '/chain1': return redirect('/chain2');
    case '/chain2': return redirect('/chain3');
    case '/chain3': return redirect('/');
    case '/private/secret': return send(200, page('Secret Page Title For Testing Ok', '<h1>Secret</h1>'));
    default: return send(404, page('Not Found Page Title For Testing', '<h1>404</h1>'));
  }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

const crawl = await crawlSite(`${base}/`, { limit: 20, deadlineMs: 30000, allowPrivateForTests: true });
const report = buildAuditReport(crawl);
const names = report.issues.map((i) => i.name);
const has = (substr) => names.some((n) => n.toLowerCase().includes(substr.toLowerCase()));

console.log(`fixture: pages=${crawl.pages.length} scores=${JSON.stringify(report.scores)} summary=${JSON.stringify(report.summary)}`);
check('crawl found pages', crawl.pages.length >= 7, `got ${crawl.pages.length}`);
check('robots-blocked not crawled', !crawl.pages.some((p) => p.url.includes('/private/')));
check('robots-blocked reported', (crawl.robotsBlocked || []).length >= 1);
check('sitemap found+valid', crawl.sitemap.found && crawl.sitemap.validXml && crawl.sitemap.urlCount === 2);
check('duplicate URL variants detected', (crawl.duplicateUrlVariants || []).length >= 1, JSON.stringify(crawl.duplicateUrlVariants));
check('broken internal link detected', crawl.brokenLinks.some((b) => b.url.includes('/missing-page') && b.status === 404));
check('redirect loop detected', crawl.pages.some((p) => p.redirectLoop) || has('redirect loop'));
check('redirect loop issue critical', report.issues.some((i) => i.name.includes('Redirect loop') && i.priority === 'critical'));
check('canonical target 404 detected', (crawl.canonicalChecks || []).some((c) => c.status === 404));
check('canonical target issue', has('Canonical target is dead or redirecting'));
check('duplicate title issue', has('duplicate title'));
check('missing H1 issue', has('Missing H1'));
check('heading hierarchy issue', has('Heading levels skipped'));
check('invalid JSON-LD issue', has('Invalid JSON-LD') && report.issues.some((i) => i.name.includes('JSON-LD') && i.priority === 'warning'));
check('duplicate content signal', has('Duplicate content signal'));
check('image alt issue', has('Images missing alt text'));
check('not-tested present (robots blocked)', report.summary.notTested >= 1);
check('no issue duplicated', new Set(report.issues.map((i) => `${i.priority}|${i.name}|${i.url}`)).size === report.issues.length);
check('score breakdown present', Boolean(report.scoreBreakdown && report.scoreBreakdown.formula));
check('every issue has explanation+why+fix', report.issues.every((i) => i.explanation && i.why && i.solution));

// Determinism: same crawl -> identical report (except generatedAt)
const report2 = buildAuditReport(crawl);
check('deterministic scores+issues', JSON.stringify(report.scores) === JSON.stringify(report2.scores)
  && JSON.stringify(report.issues) === JSON.stringify(report2.issues));

// Local audit on fixture
const local = analyzeLocalSeo({ name: 'ABC Plumbing', phone: '(512) 555-0100', address: '123 Main Street, Austin, TX 78701', city: 'Austin' }, crawl);
console.log('local checks:', local.checks.map((c) => `${c.name}=${c.status}`).join(' | '));
check('local name pass', local.checks.some((c) => c.name.includes('Business name') && c.status === 'pass'));
check('local phone pass', local.checks.some((c) => c.name.includes('Phone number') && c.status === 'pass'));
check('local schema completeness flagged (missing hours/geo)', local.checks.some((c) => c.name.includes('completeness') && c.status === 'fail'));
check('GBP manual labelled', local.checks.some((c) => c.name.includes('manual check') && c.status === 'manual'));
check('manual not warning in issues', local.issues.filter((i) => i.name.includes('manual')).every((i) => i.priority === 'not-tested'));

server.close();
console.log(`\nTOTAL: ${pass} PASS, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
