// Rule-based SEO audit scoring. Scores come ONLY from checks that were
// actually run against crawled data — nothing unchecked is marked passed.
// Issue titles come from the centralized label registry (issue-labels.mjs):
// passed = positive wording, failed = problem wording, not-tested = neutral.
import { labelsForName, titleForOutcome } from './issue-labels.mjs';
import { buildScorecard } from '../scorecard.mjs';

const clampScore = (n) => Math.max(0, Math.min(100, Math.round(n)));

// Suggested examples shown in the UI/PDF where a concrete snippet helps.
const EXAMPLES = {
  'Title tag present': 'Example: <title>Plumber in Austin, TX | ABC Plumbing</title>',
  'Canonical tag present': 'Example: <link rel="canonical" href="https://example.com/services/">',
  'Mobile viewport tag present': 'Example: <meta name="viewport" content="width=device-width, initial-scale=1">',
  'HTML lang attribute set': 'Example: <html lang="en">',
  'LocalBusiness schema present': 'Example: {"@context":"https://schema.org","@type":"Plumber","name":"ABC Plumbing","telephone":"+1-512-555-0100","address":{...}}',
  'XML sitemap found': 'Example robots.txt line: Sitemap: https://example.com/sitemap.xml',
  'Open Graph tags present': 'Example: <meta property="og:title" content="..."> <meta property="og:type" content="website"> <meta property="og:image" content="https://example.com/og.jpg">',
};

function issue({ name, checkId, url, explanation, why, solution, priority, category, count = 1, example = '', links = undefined }) {
  const labels = checkId ? null : labelsForName(name);
  return {
    name, checkId: checkId || (labels && labels.id) || undefined,
    url: url || '', explanation, why, solution, priority, category, count,
    example: example || EXAMPLES[name] || (labels ? EXAMPLES[labels.pass] : '') || '',
    ...(links && links.length ? { links } : {}),
  };
}

// Score formula (transparent + deterministic):
// - Each check has a weight inside one category bucket (technical / onPage /
//   content / local). Per-page checks earn weight x pass-rate; site checks
//   earn weight x earned-fraction (1 = pass, 0 = fail, partial where stated).
// - Category score = round(100 x earned / possible) for checks that were
//   actually applicable; checks that could not run add nothing to either
//   side and are reported as Not Tested instead of Passed.
// - Overall = round(0.30*technical + 0.30*onPage + 0.20*content + 0.20*local).
// - No randomness and no date input: re-auditing an unchanged site with the
//   same crawl limit produces identical scores and issue sets.
export const SCORE_FORMULA = 'Overall = 30% Technical + 30% On-Page + 20% Content + 20% Local. '
  + 'Each category = points earned / points possible across checks that actually ran '
  + '(per-page checks earn proportionally to their pass rate). '
  + 'Checks that could not run are shown as Not Tested and do not affect the score.';

function trimPage(page) {
  const { textForSearch, ...rest } = page;
  return {
    ...rest,
    textSample: (page.textSample || '').slice(0, 500),
    h2: (page.h2 || []).slice(0, 30),
    h3: (page.h3 || []).slice(0, 30),
    images: {
      total: page.images ? page.images.total : 0,
      missingAlt: page.images ? (page.images.missingAlt || []).slice(0, 20) : [],
      emptyAlt: page.images ? page.images.emptyAlt : 0,
      modernFormatCount: page.images ? page.images.modernFormatCount : undefined,
      rasterCount: page.images ? page.images.rasterCount : undefined,
      lazyCount: page.images ? page.images.lazyCount : undefined,
      dimensionsCount: page.images ? page.images.dimensionsCount : undefined,
      genericFilenameCount: page.images ? page.images.genericFilenameCount : undefined,
    },
    links: {
      internal: page.links ? (page.links.internal || []).slice(0, 50) : [],
      external: page.links ? (page.links.external || []).slice(0, 50) : [],
      internalCount: page.links ? page.links.internalCount : 0,
      externalCount: page.links ? page.links.externalCount : 0,
    },
  };
}

export function buildAuditReport(crawl, opts = {}) {
  const pages = (crawl && crawl.pages) || [];
  const startUrl = (crawl && (crawl.finalUrl || crawl.startUrl)) || opts.url || '';
  const brokenLinks = (crawl && crawl.brokenLinks) || [];
  const robots = (crawl && crawl.robots) || { found: false, disallowedCount: 0, content: '' };
  const sitemap = (crawl && crawl.sitemap) || { found: false, url: '', status: 0, urlCount: 0 };
  const issues = [];
  // score buckets: { earned, possible }
  const buckets = {
    technical: { earned: 0, possible: 0 },
    onPage: { earned: 0, possible: 0 },
    content: { earned: 0, possible: 0 },
    local: { earned: 0, possible: 0 },
  };
  // Per-check points (additive): powers the "why is this score X / how to
  // reach 100" explanation in UI + PDF. Not-tested checks never recorded.
  const checkBreakdown = [];
  function recordCheck({ bucket, category, name, checkId, weight, earned, status, fix }) {
    checkBreakdown.push({
      bucket, category, name, checkId: checkId || undefined,
      possible: weight, earned: Math.round(earned * 100) / 100,
      earnedFraction: weight > 0 ? Math.round((earned / weight) * 1000) / 1000 : 0,
      status, fix: fix || '',
    });
  }

  if (pages.length === 0) {
    issues.push(issue({
      name: 'Website could not be crawled',
      url: startUrl,
      explanation: 'No pages could be fetched from this website, so no SEO checks could be run.',
      why: 'If our crawler cannot reach the site, search engines may also struggle to index it.',
      solution: 'Check the domain is live, DNS resolves, and the server is not blocking crawlers or returning errors.',
      priority: 'critical',
      category: 'Technical',
    }));
    return {
      scores: { overall: 0, technical: 0, onPage: 0, content: 0, local: 0 },
      issues,
      summary: { critical: 1, warning: 0, passed: 0, notTested: 0, pagesCrawled: 0 },
      pages: [],
      brokenLinks,
      robots,
      sitemap,
      startUrl,
      finalUrl: (crawl && crawl.finalUrl) || startUrl,
      generatedAt: new Date().toISOString(),
      auditInputs: { targetKeyword: opts.targetKeyword || '', brandName: opts.brandName || '' },
      scorecard: buildScorecard({ issues, manualData: opts.manualData || null }),
      crawlMeta: {
        partial: false, partialReasons: [], queueRemaining: (crawl && crawl.queueRemaining) || 0,
        queuedUrls: (crawl && crawl.queuedUrls) || [], pagesCrawled: 0,
        crawlLimit: (crawl && crawl.crawlLimit) ?? opts.limit ?? null,
        discoveredUrls: (crawl && crawl.discoveredUrls) || 0,
        coveragePercent: 0,
        robotsBlocked: (crawl && crawl.robotsBlocked) || [],
        robotsBlockedCount: (crawl && crawl.robotsBlockedCount) || 0,
        unverifiedLinks: (crawl && crawl.unverifiedLinks) || [],
      },
    };
  }

  const okPages = pages.filter((p) => p.status >= 200 && p.status < 400);

  /**
   * Per-page aggregate check. `test(page)` returns true (pass), false (fail)
   * or null (not applicable / not checked for that page).
   * Earned points are proportional to the pass rate.
   */
  function pageCheck({
    bucket, category, weight, name, failPriority = 'warning', test, failIssue, passExplanation,
    passWhy, passSolution, earnedOverride = null,
  }) {
    const applicable = [];
    const failures = [];
    for (const page of pages) {
      const result = test(page);
      if (result === null || result === undefined) continue;
      applicable.push(page);
      if (!result) failures.push(page);
    }
    if (applicable.length === 0) return; // not checked => no points, no passed issue
    const passRate = (applicable.length - failures.length) / applicable.length;
    buckets[bucket].possible += weight;
    const earned = earnedOverride !== null ? earnedOverride(weight, passRate) : weight * passRate;
    buckets[bucket].earned += earned;
    const labels = labelsForName(name);
    recordCheck({
      bucket, category, weight, earned,
      name: failures.length === 0
        ? (labels ? labels.pass : name)
        : (labels ? titleForOutcome(labels.id, failPriority, failures.length) : name),
      checkId: labels && labels.id,
      status: failures.length === 0 ? 'passed' : failPriority,
      fix: failures.length === 0 ? passSolution : ((failIssue(failures[0]) || {}).solution || passSolution),
    });
    if (failures.length === 0) {
      issues.push(issue({
        name: labels ? labels.pass : name, checkId: labels && labels.id,
        url: startUrl, explanation: passExplanation, why: passWhy, solution: passSolution,
        priority: 'passed', category, count: applicable.length,
      }));
    } else {
      for (const page of failures) {
        const detail = failIssue(page) || {};
        const priority = detail.priority || failPriority;
        issues.push(issue({
          name: detail.name || (labels ? titleForOutcome(labels.id, priority, detail.count || 1) : name),
          checkId: labels && labels.id,
          url: page.url,
          explanation: detail.explanation || passExplanation,
          why: detail.why || passWhy,
          solution: detail.solution || passSolution,
          priority,
          category,
          count: detail.count || 1,
          example: detail.example || '',
        }));
      }
    }
  }

  /** Site-level check: single pass/fail for the whole crawl. */
  function siteCheck({
    bucket, category, weight, name, passed, failPriority = 'warning',
    explanation, why, solution, url = startUrl, count = 1, earnedFraction = null, example = '',
  }) {
    buckets[bucket].possible += weight;
    const fraction = earnedFraction !== null ? earnedFraction : (passed ? 1 : 0);
    const earned = weight * Math.max(0, Math.min(1, fraction));
    buckets[bucket].earned += earned;
    const labels = labelsForName(name);
    const priority = passed ? 'passed' : failPriority;
    recordCheck({
      bucket, category, weight, earned,
      name: labels ? titleForOutcome(labels.id, priority, count) : name,
      checkId: labels && labels.id, status: priority, fix: solution,
    });
    issues.push(issue({
      name: labels ? titleForOutcome(labels.id, priority, count) : name,
      checkId: labels && labels.id,
      url, explanation, why, solution, priority, category, count, example,
    }));
  }

  // ------------------------------------------------------------ Technical
  pageCheck({
    bucket: 'technical', category: 'Technical', weight: 10, name: 'HTTPS enabled',
    failPriority: 'critical',
    test: (p) => (p.status === 0 ? null : p.https),
    failIssue: () => ({
      explanation: 'This page is served over HTTP instead of HTTPS.',
      why: 'HTTPS is a Google ranking signal and browsers warn visitors that HTTP pages are "Not secure", which kills trust and calls.',
      solution: 'Install an SSL certificate (free via Let\'s Encrypt on most hosts) and redirect all HTTP URLs to HTTPS.',
    }),
    passExplanation: 'All crawled pages are served securely over HTTPS.',
    passWhy: 'HTTPS is a ranking signal and keeps visitor data private.',
    passSolution: 'Keep the SSL certificate renewed and all redirects pointing to HTTPS.',
  });

  pageCheck({
    bucket: 'technical', category: 'Technical', weight: 10, name: 'Pages return a healthy status code',
    failPriority: 'critical',
    test: (p) => p.status >= 200 && p.status < 400,
    failIssue: (p) => ({
      name: p.status === 0 ? 'Page could not be fetched' : `Page returns HTTP ${p.status}`,
      explanation: p.status === 0
        ? `This page could not be fetched${p.error ? ` (${p.error})` : ''}.`
        : `This page returns an HTTP ${p.status} error.`,
      why: 'Error pages waste crawl budget, lose rankings, and frustrate visitors who land on them.',
      solution: 'Fix the server error, restore the page, or 301-redirect the URL to the closest relevant live page and update internal links.',
    }),
    passExplanation: 'Every crawled page returned a successful (2xx/3xx) status code.',
    passWhy: 'Healthy status codes let search engines index your pages and visitors reach them.',
    passSolution: 'Monitor Search Console coverage reports for new errors.',
  });

  pageCheck({
    bucket: 'technical', category: 'Technical', weight: 5, name: 'No long redirect chains',
    test: (p) => (p.redirectChain || []).length <= 2,
    failIssue: (p) => ({
      explanation: `This URL redirects ${(p.redirectChain || []).length} times before reaching the final page.`,
      why: 'Long redirect chains slow the page down and dilute ranking signals; Google may stop following them.',
      solution: 'Update links and redirects so every old URL points directly to the final destination in one hop.',
    }),
    passExplanation: 'No crawled URL needed more than 2 redirects to reach its final page.',
    passWhy: 'Short redirect paths keep pages fast and preserve ranking signals.',
    passSolution: 'When you move pages, always redirect straight to the final URL.',
  });

  // Redirect loops / excessive chains are critical, never a pass.
  pageCheck({
    bucket: 'technical', category: 'Technical', weight: 6, name: 'No redirect loops',
    failPriority: 'critical',
    test: (p) => !(p.redirectLoop || p.tooManyRedirects),
    failIssue: (p) => ({
      name: p.redirectLoop ? 'Redirect loop detected' : 'Too many redirects (possible loop)',
      explanation: p.error || `This URL never reaches a final page (${(p.redirectChain || []).join(' -> ')}).`,
      why: 'A redirect loop makes the page unreachable for visitors and search engines — the URL effectively does not exist.',
      solution: 'Fix the redirect rules so the URL resolves to one final live page in a single hop; check http/https and www/non-www rules for conflicts.',
    }),
    passExplanation: 'No redirect loops were detected on crawled URLs.',
    passWhy: 'Every URL reaches a final page, so visitors and Google can access the content.',
    passSolution: 'Keep redirect rules simple: one hop straight to the final URL.',
  });

  pageCheck({
    bucket: 'technical', category: 'Technical', weight: 3, name: 'Single canonical tag',
    test: (p) => (p.status >= 400 || p.status === 0 ? null : (p.canonicalCount ?? (p.canonical ? 1 : 0)) <= 1),
    failIssue: (p) => ({
      explanation: `This page declares ${p.canonicalCount} canonical tags.`,
      why: 'Multiple canonicals are invalid — Google may ignore all of them, losing duplicate-URL control.',
      solution: 'Keep exactly one canonical tag per page, pointing to the preferred URL.',
    }),
    passExplanation: 'No page declares more than one canonical tag.',
    passWhy: 'A single canonical gives Google an unambiguous indexing signal.',
    passSolution: 'No action needed.',
  });

  // Canonical target verification (real HEAD checks done by the crawler).
  const canonicalChecks = (crawl && crawl.canonicalChecks) || [];
  if (canonicalChecks.length > 0) {
    const badCanonicals = canonicalChecks.filter((c) => c.status >= 400 || c.status === 0 || c.redirectLoop);
    const redirectingCanonicals = canonicalChecks.filter((c) => !(c.status >= 400 || c.status === 0) && (c.redirects || 0) > 0);
    siteCheck({
      bucket: 'technical', category: 'Technical', weight: 5, name: 'Canonical targets are live pages',
      passed: badCanonicals.length === 0 && redirectingCanonicals.length === 0,
      failPriority: badCanonicals.length ? 'critical' : 'warning',
      earnedFraction: Math.max(0, 1 - (badCanonicals.length + redirectingCanonicals.length * 0.5) / canonicalChecks.length),
      explanation: badCanonicals.length
        ? `${badCanonicals.length} canonical target(s) return errors (e.g. ${badCanonicals[0].page} canonicalises to ${badCanonicals[0].canonical} -> HTTP ${badCanonicals[0].status || 'no response'}).`
        : redirectingCanonicals.length
          ? `${redirectingCanonicals.length} canonical target(s) redirect before reaching the final page (canonical chain), e.g. ${redirectingCanonicals[0].canonical}.`
          : `All ${canonicalChecks.length} cross-page canonical target(s) checked return a live page directly.`,
      why: 'A canonical pointing to a dead or redirecting URL tells Google to index a page that does not exist, which can drop the original page from results.',
      solution: 'Point each canonical directly at the final live URL (200 status, no redirects), or make it self-referencing.',
      count: canonicalChecks.length,
    });
  }
  if ((crawl && crawl.canonicalUnchecked) > 0) {
    issues.push(issue({
      name: 'Some canonical targets not checked', url: startUrl,
      explanation: `${crawl.canonicalUnchecked} cross-page canonical target(s) were not verified (check cap/time budget).`,
      why: 'Unverified canonicals could point to dead pages; they are reported as Not Tested rather than assumed correct.',
      solution: 'Re-run the audit, or verify those canonical URLs manually in a browser.',
      priority: 'not-tested', category: 'Technical', count: crawl.canonicalUnchecked,
    }));
  }

  // HTTP -> HTTPS redirect
  const httpsRedirect = crawl && crawl.httpsRedirect;
  if (httpsRedirect && httpsRedirect.checked) {
    siteCheck({
      bucket: 'technical', category: 'Technical', weight: 4, name: 'HTTP redirects to HTTPS',
      passed: Boolean(httpsRedirect.redirectsToHttps),
      explanation: httpsRedirect.redirectsToHttps
        ? `The http:// version redirects to HTTPS (final: ${httpsRedirect.finalUrl}).`
        : `The http:// version does not redirect to HTTPS (status ${httpsRedirect.status || 'no response'}, final: ${httpsRedirect.finalUrl || 'unknown'}).`,
      why: 'Without an http-to-https redirect, duplicate insecure versions of pages can be indexed and visitors may land on the "Not secure" version.',
      solution: 'Add a site-wide 301 redirect from http:// to https:// (and pick one www/non-www host).',
    });
  } else if (pages.some((p) => p.https)) {
    issues.push(issue({
      name: 'HTTP-to-HTTPS redirect not tested', url: startUrl,
      explanation: 'The http:// version could not be checked within the crawl time budget.',
      why: 'An unchecked redirect is reported honestly instead of assumed correct.',
      solution: 'Open the http:// version of the homepage and confirm it lands on https://.',
      priority: 'not-tested', category: 'Technical',
    }));
  }

  // Robots.txt configuration problems
  if (robots.found && robots.blocksAll) {
    siteCheck({
      bucket: 'technical', category: 'Technical', weight: 10, name: 'robots.txt does not block the whole site',
      passed: false, failPriority: 'critical',
      explanation: 'robots.txt disallows crawling of the homepage (Disallow: / for all crawlers).',
      why: 'Blocking all crawling prevents Google from reading page content, titles and links — a common leftover from staging sites that kills rankings.',
      solution: 'Remove the site-wide Disallow: / rule; only block admin/private areas.',
      url: robots.url || startUrl,
    });
  }
  if (robots.found && !(robots.sitemaps && robots.sitemaps.length)) {
    issues.push(issue({
      name: 'robots.txt has no Sitemap reference', url: robots.url || startUrl,
      explanation: 'robots.txt does not contain a Sitemap: line.',
      why: 'The Sitemap line helps every search engine discover your XML sitemap automatically.',
      solution: 'Add a line like: Sitemap: https://your-domain.com/sitemap.xml',
      priority: 'warning', category: 'Technical',
      example: 'Sitemap: https://example.com/sitemap.xml',
    }));
  }
  const robotsBlocked = (crawl && crawl.robotsBlocked) || [];
  if (robotsBlocked.length > 0) {
    issues.push(issue({
      name: 'Pages blocked by robots.txt (not crawled)', url: robotsBlocked[0],
      explanation: `${robotsBlocked.length} linked URL(s) are disallowed by robots.txt and were not crawled (e.g. ${robotsBlocked.slice(0, 3).join(', ')}). Their SEO was not tested.`,
      why: 'Blocked pages cannot be fully evaluated by Google either; if any should rank, the block must be removed.',
      solution: 'Review the Disallow rules: keep admin/private areas blocked, unblock any page that should appear in search.',
      priority: 'not-tested', category: 'Technical', count: robotsBlocked.length,
    }));
  }

  pageCheck({
    bucket: 'technical', category: 'Technical', weight: 6, name: 'Canonical tag present',
    test: (p) => (p.status >= 400 || p.status === 0 ? null : Boolean(p.canonical)),
    failIssue: () => ({
      explanation: 'This page has no canonical tag.',
      why: 'Without a canonical, Google may index duplicate versions of the page (with/without www, tracking parameters) and split its ranking power.',
      solution: 'Add a self-referencing canonical tag: <link rel="canonical" href="the preferred URL of this page">.',
    }),
    passExplanation: 'Every crawled page declares a canonical URL.',
    passWhy: 'Canonicals tell Google which version of a page to index.',
    passSolution: 'Keep canonicals self-referencing on unique pages.',
  });

  const canonicalNorm = (u) => String(u || '').toLowerCase().replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
  pageCheck({
    bucket: 'technical', category: 'Technical', weight: 4, name: 'Canonical points to the page itself',
    test: (p) => (!p.canonical ? null : canonicalNorm(p.canonical) === canonicalNorm(p.url)),
    failIssue: (p) => ({
      explanation: `This page's canonical points to a different URL (${p.canonical}).`,
      why: 'A canonical to another page tells Google to drop this page from the index in favour of the other one — correct only for true duplicates.',
      solution: 'If this page should rank on its own, make the canonical self-referencing. Keep cross-page canonicals only for genuine duplicates.',
    }),
    passExplanation: 'Canonical tags are self-referencing on crawled pages.',
    passWhy: 'Self-referencing canonicals confirm each page as the indexable version.',
    passSolution: 'No action needed; re-check after URL changes.',
  });

  pageCheck({
    bucket: 'technical', category: 'Technical', weight: 5, name: 'No accidental noindex',
    failPriority: 'critical',
    test: (p) => (p.status >= 400 || p.status === 0 ? null : !/noindex/i.test(`${p.robotsMeta || ''} ${p.xRobotsTag || ''}`)),
    failIssue: () => ({
      explanation: 'This page sends a "noindex" directive (robots meta tag or X-Robots-Tag header), so search engines are told to keep it out of the index.',
      why: 'A noindexed page cannot appear in Google results at all — a common accidental cause of lost traffic.',
      solution: 'Remove "noindex" from the robots meta tag (or the SEO plugin setting) if this page should be findable.',
    }),
    passExplanation: 'No crawled page is blocked by a noindex tag.',
    passWhy: 'Indexable pages can appear in search results.',
    passSolution: 'Keep noindex only on admin, thank-you and duplicate pages.',
  });

  pageCheck({
    bucket: 'technical', category: 'Technical', weight: 5, name: 'Mobile viewport tag present',
    test: (p) => (p.status >= 400 || p.status === 0 ? null : Boolean(p.viewport)),
    failIssue: () => ({
      explanation: 'This page has no viewport meta tag.',
      why: 'Without a viewport tag the page will not scale on phones. Google indexes the mobile version of your site, so this hurts mobile rankings and usability.',
      solution: 'Add <meta name="viewport" content="width=device-width, initial-scale=1"> to the page head.',
    }),
    passExplanation: 'Crawled pages include a mobile viewport tag.',
    passWhy: 'The viewport tag lets pages scale correctly on phones.',
    passSolution: 'Keep testing key pages on a real phone.',
  });

  pageCheck({
    bucket: 'technical', category: 'Technical', weight: 3, name: 'HTML lang attribute set',
    test: (p) => (p.status >= 400 || p.status === 0 ? null : Boolean(p.lang)),
    failIssue: () => ({
      explanation: 'The <html> tag has no lang attribute.',
      why: 'The lang attribute helps search engines and screen readers understand the page language and target the right audience.',
      solution: 'Set the language on the html tag, e.g. <html lang="en">.',
    }),
    passExplanation: 'Pages declare their language with the lang attribute.',
    passWhy: 'Language declaration helps search engines serve the page to the right audience.',
    passSolution: 'No action needed.',
  });

  siteCheck({
    bucket: 'technical', category: 'Technical', weight: 8, name: 'XML sitemap found',
    passed: Boolean(sitemap.found),
    explanation: sitemap.found
      ? `A sitemap was found at ${sitemap.url} listing ${sitemap.urlCountIsPartial ? 'at least ' : ''}${sitemap.urlCount} URL(s)${sitemap.isIndex ? ` (sitemap index with ${sitemap.childCount} child sitemap(s)${sitemap.urlCountIsPartial ? ', first 5 counted' : ''})` : ''}${sitemap.validXml === false ? ' — but the file does not look like valid sitemap XML (no <urlset>/<sitemapindex> root)' : ''}.`
      : 'No XML sitemap was found in robots.txt or at /sitemap.xml.',
    why: 'A sitemap helps Google discover every important page quickly, especially new service and location pages.',
    solution: 'Generate an XML sitemap (most SEO plugins do this), submit it in Google Search Console, and reference it in robots.txt.',
    url: sitemap.url || startUrl,
    count: sitemap.urlCount || 1,
  });

  siteCheck({
    bucket: 'technical', category: 'Technical', weight: 6, name: 'robots.txt found',
    passed: Boolean(robots.found),
    explanation: robots.found
      ? `robots.txt is reachable and contains ${robots.disallowedCount || 0} disallow rule(s) applying to crawlers.`
      : 'No robots.txt file was found at the root of the site.',
    why: 'robots.txt guides crawlers away from admin/duplicate areas and points them to your sitemap.',
    solution: 'Add a robots.txt that allows important pages, blocks admin areas, and includes a Sitemap: line.',
  });

  // ---------------------------------------------------------------- Links
  const linkStats = (crawl && crawl.linkCheckStats) || null;
  const brokenInternal = brokenLinks.filter((b) => b.type === 'internal');
  const brokenExternal = brokenLinks.filter((b) => b.type === 'external');
  siteCheck({
    bucket: 'technical', category: 'Links', weight: 10, name: 'No broken internal links',
    passed: brokenInternal.length === 0,
    failPriority: 'critical',
    earnedFraction: brokenInternal.length === 0 ? 1 : Math.max(0, 1 - brokenInternal.length / 10),
    explanation: brokenInternal.length === 0
      ? `No broken internal links were found among the links checked${linkStats ? ` (${linkStats.internalChecked} additional internal link(s) status-checked beyond crawled pages)` : ''}.`
      : `${brokenInternal.length} internal link(s) point to pages that return errors (e.g. ${brokenInternal[0].url} → HTTP ${brokenInternal[0].status}).`,
    why: 'Broken internal links waste crawl budget, leak ranking power, and send visitors to dead ends.',
    solution: 'Update each broken link to a live page, restore the missing page, or add a 301 redirect to the closest relevant page.',
    count: Math.max(1, brokenInternal.length),
  });

  const unverifiedLinks = (crawl && crawl.unverifiedLinks) || [];
  const attemptedUnverified = unverifiedLinks.filter((l) => l.reason !== 'not checked');
  const notCheckedLinks = unverifiedLinks.filter((l) => l.reason === 'not checked');
  if (attemptedUnverified.length > 0) {
    const reasonCounts = {};
    for (const l of attemptedUnverified) reasonCounts[l.reason || 'other'] = (reasonCounts[l.reason || 'other'] || 0) + 1;
    const reasonText = Object.entries(reasonCounts).map(([r, n]) => `${n} ${r}`).join(', ');
    issues.push(issue({
      name: 'Some links could not be verified', url: attemptedUnverified[0].url,
      explanation: `${attemptedUnverified.length} link(s) could not be verified during checking (${reasonText}), e.g. ${attemptedUnverified[0].url} (${attemptedUnverified[0].reason || 'other'}). The complete list with the exact reason per link is in the Not Tested links section. They are Not Tested — not counted as broken and not passed.`,
      why: 'A timeout or blocked request can mean a slow/blocking server rather than a dead link; counting it as broken would be a false critical.',
      solution: 'Open each link manually or re-run the audit; fix only links that truly return 4xx/5xx.',
      priority: 'not-tested', category: 'Links', count: attemptedUnverified.length,
      links: attemptedUnverified,
    }));
  }
  const internalUnchecked = notCheckedLinks.filter((l) => l.type === 'internal').length;
  const externalUnchecked = notCheckedLinks.filter((l) => l.type !== 'internal').length;
  if (notCheckedLinks.length > 0) {
    issues.push(issue({
      name: 'Some links were not checked', url: startUrl,
      explanation: `${internalUnchecked} internal and ${externalUnchecked} external discovered link(s) were not status-checked (check caps/time budget), so broken links among them are Not Tested, not passed. The complete list is in the Not Tested links section.`,
      why: 'Claiming "no broken links" without checking every link would be a false pass.',
      solution: 'Re-run with a smaller crawl limit, or check remaining links with the Broken Links tool.',
      priority: 'not-tested', category: 'Links', count: notCheckedLinks.length,
      links: notCheckedLinks,
    }));
  }
  const externalChecked = pages.some((p) => p.links && p.links.externalCount > 0);
  if (externalChecked) {
    siteCheck({
      bucket: 'technical', category: 'Links', weight: 4, name: 'No broken external links',
      passed: brokenExternal.length === 0,
      earnedFraction: brokenExternal.length === 0 ? 1 : Math.max(0, 1 - brokenExternal.length / 10),
      explanation: brokenExternal.length === 0
        ? `External links checked during the crawl are all reachable${linkStats ? ` (${linkStats.externalChecked} checked)` : ''}.`
        : `${brokenExternal.length} external link(s) are broken (e.g. ${brokenExternal[0].url} → HTTP ${brokenExternal[0].status}).`,
      why: 'Dead outbound links look neglected and give visitors a poor experience.',
      solution: 'Replace or remove broken external links, or point them to the current live resource.',
      count: Math.max(1, brokenExternal.length),
    });
  }

  // Internal linking: pages (other than the start page) with no inlinks.
  if (pages.length > 1) {
    const inlinkCounts = new Map(pages.map((p) => [p.url, 0]));
    const byKey = new Map();
    const keyOf = (u) => String(u).toLowerCase().replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
    pages.forEach((p) => byKey.set(keyOf(p.url), p.url));
    for (const page of pages) {
      for (const link of (page.links && page.links.internal) || []) {
        const target = byKey.get(keyOf(link));
        if (target && target !== page.url) inlinkCounts.set(target, (inlinkCounts.get(target) || 0) + 1);
      }
    }
    const orphans = pages.filter((p) => p.url !== startUrl && (inlinkCounts.get(p.url) || 0) === 0 && p.status < 400);
    buckets.content.possible += 8;
    const orphanEarned = 8 * (1 - orphans.length / Math.max(1, pages.length - 1));
    buckets.content.earned += orphanEarned;
    recordCheck({
      bucket: 'content', category: 'Links', weight: 8, earned: orphanEarned,
      name: orphans.length === 0 ? 'Internal linking covers all crawled pages'
        : 'Pages with no internal links pointing to them (orphan pages)',
      status: orphans.length === 0 ? 'passed' : 'warning',
      fix: 'Link to orphan pages from relevant pages (menu, service lists, related content) using keyword-rich anchor text.',
    });
    if (orphans.length === 0) {
      issues.push(issue({
        name: 'Internal linking covers all crawled pages', url: startUrl,
        explanation: 'Every crawled page (other than the start page) is linked from at least one other crawled page.',
        why: 'Internal links help Google discover pages and pass ranking power to service and location pages.',
        solution: 'Keep linking new pages from relevant existing pages with descriptive anchor text.',
        priority: 'passed', category: 'Links', count: pages.length,
      }));
    } else {
      for (const page of orphans) {
        issues.push(issue({
          name: 'Page has no internal links pointing to it (orphan page)', url: page.url,
          explanation: 'No other crawled page links to this page.',
          why: 'Orphan pages are hard for Google to discover and receive no internal ranking power, so they rarely rank.',
          solution: 'Link to this page from relevant pages (menu, service lists, related content) using keyword-rich anchor text.',
          priority: 'warning', category: 'Links',
        }));
      }
    }
  }

  const dupVariants = (crawl && crawl.duplicateUrlVariants) || [];
  if (dupVariants.length > 0) {
    issues.push(issue({
      name: 'Duplicate URL variants found', url: dupVariants[0].variants[0],
      explanation: `${dupVariants.length} page(s) are linked with multiple URL spellings that resolve to the same page (e.g. ${dupVariants[0].variants.join(' vs ')}). Variants differing only by www, http/https, trailing slash, index.html or tracking parameters were treated as one page.`,
      why: 'Multiple URL versions split ranking signals and waste crawl budget; Google may index the wrong version.',
      solution: 'Pick one canonical version (https + one host + one slash style), 301-redirect the others, and update internal links to the chosen version.',
      priority: 'warning', category: 'Technical', count: dupVariants.length,
    }));
  }

  // Pages with no outgoing internal links (dead ends)
  if (pages.length > 1) {
    pageCheck({
      bucket: 'content', category: 'Links', weight: 4, name: 'Pages link to other internal pages',
      test: (p) => (p.status >= 400 || p.status === 0 ? null : ((p.links && p.links.internalCount) || 0) > 0),
      failIssue: () => ({
        explanation: 'This page contains no internal links to other pages on the site.',
        why: 'Dead-end pages trap visitors and pass no ranking power to service/location pages.',
        solution: 'Add contextual internal links to related services, locations and the contact page.',
      }),
      passExplanation: 'Crawled pages link onward to other internal pages.',
      passWhy: 'Internal links spread ranking power and guide visitors to convert.',
      passSolution: 'Keep adding relevant internal links from new content.',
    });
  }

  // --------------------------------------------------------------- On-Page
  pageCheck({
    bucket: 'onPage', category: 'On-Page', weight: 10, name: 'Title tag present',
    failPriority: 'critical',
    test: (p) => (p.status >= 400 || p.status === 0 ? null : Boolean(p.title)),
    failIssue: () => ({
      explanation: 'This page has no title tag.',
      why: 'The title tag is the clickable headline in Google results and one of the strongest on-page ranking signals.',
      solution: 'Add a unique title with the main keyword and city, e.g. "Plumber in Austin, TX | Business Name".',
    }),
    passExplanation: 'Every crawled page has a title tag.',
    passWhy: 'Titles drive clicks from search results and signal page topic.',
    passSolution: 'Keep titles unique and keyword-focused.',
  });

  pageCheck({
    bucket: 'onPage', category: 'On-Page', weight: 8, name: 'Title length 30–60 characters',
    test: (p) => (!p.title ? null : p.titleLength >= 30 && p.titleLength <= 60),
    failIssue: (p) => ({
      explanation: `The title is ${p.titleLength} characters long ("${p.title}"), outside the ideal 30–60 range.`,
      why: p.titleLength > 60
        ? 'Long titles get cut off in search results, hiding keywords and reducing clicks.'
        : 'Very short titles waste ranking and click potential — there is room for keywords and location.',
      solution: 'Rewrite the title to 30–60 characters with the primary keyword, city, and brand.',
    }),
    passExplanation: 'Titles are within the ideal 30–60 character range.',
    passWhy: 'Well-sized titles display fully in search results.',
    passSolution: 'No action needed.',
  });

  pageCheck({
    bucket: 'onPage', category: 'On-Page', weight: 10, name: 'Meta description present',
    test: (p) => (p.status >= 400 || p.status === 0 ? null : Boolean(p.metaDescription)),
    failIssue: () => ({
      explanation: 'This page has no meta description.',
      why: 'Google will invent the snippet shown under your title, usually badly. A written description with a call to action earns more clicks.',
      solution: 'Write a unique 120–160 character description with the service, city, and a reason to call or click.',
    }),
    passExplanation: 'Every crawled page has a meta description.',
    passWhy: 'Meta descriptions control your search snippet and lift click-through rate.',
    passSolution: 'Keep descriptions unique per page.',
  });

  pageCheck({
    bucket: 'onPage', category: 'On-Page', weight: 8, name: 'Meta description length 120–160 characters',
    test: (p) => (!p.metaDescription ? null : p.metaDescriptionLength >= 120 && p.metaDescriptionLength <= 160),
    failIssue: (p) => ({
      explanation: `The meta description is ${p.metaDescriptionLength} characters, outside the ideal 120–160 range.`,
      why: p.metaDescriptionLength > 160
        ? 'Over-long descriptions are truncated in results, cutting off your call to action.'
        : 'Short descriptions under-sell the page and leave snippet space unused.',
      solution: 'Aim for 120–160 characters: service + city + benefit + call to action.',
    }),
    passExplanation: 'Meta descriptions are within the ideal 120–160 character range.',
    passWhy: 'Right-sized descriptions display fully and sell the click.',
    passSolution: 'No action needed.',
  });

  pageCheck({
    bucket: 'onPage', category: 'On-Page', weight: 10, name: 'Exactly one H1 heading',
    test: (p) => (p.status >= 400 || p.status === 0 ? null : (p.h1 || []).length === 1),
    failIssue: (p) => ({
      name: (p.h1 || []).length === 0 ? 'Missing H1 heading' : 'Multiple H1 headings',
      explanation: (p.h1 || []).length === 0
        ? 'This page has no H1 heading.'
        : `This page has ${(p.h1 || []).length} H1 headings (${(p.h1 || []).slice(0, 3).join(' / ')}).`,
      why: 'The H1 is the main headline signal for the page topic. Missing or competing H1s dilute relevance.',
      solution: 'Use exactly one H1 per page containing the primary keyword and city; demote other headings to H2.',
    }),
    passExplanation: 'Every crawled page has exactly one H1 heading.',
    passWhy: 'A single clear H1 focuses the page topic for Google and visitors.',
    passSolution: 'Keep one keyword-rich H1 per page.',
  });

  pageCheck({
    bucket: 'onPage', category: 'On-Page', weight: 6, name: 'H2 subheadings present',
    test: (p) => (p.status >= 400 || p.status === 0 || p.wordCount < 100 ? null : (p.h2 || []).length > 0),
    failIssue: () => ({
      explanation: 'This page has content but no H2 subheadings.',
      why: 'H2s break content into scannable sections and give Google extra topical signals (services, areas, FAQs).',
      solution: 'Add H2 subheadings for each service/section, including related keywords and locations where natural.',
    }),
    passExplanation: 'Content pages use H2 subheadings to structure the copy.',
    passWhy: 'Subheadings improve readability and topical relevance.',
    passSolution: 'No action needed.',
  });

  // Image alt coverage (earned proportional to covered images).
  const totalImages = pages.reduce((sum, p) => sum + ((p.images && p.images.total) || 0), 0);
  if (totalImages > 0) {
    const badImages = pages.reduce(
      (sum, p) => sum + ((p.images && (p.images.missingAlt || []).length) || 0) + ((p.images && p.images.emptyAlt) || 0),
      0,
    );
    pageCheck({
      bucket: 'onPage', category: 'On-Page', weight: 10, name: 'Images have alt text',
      test: (p) => (!p.images || p.images.total === 0
        ? null
        : (p.images.missingAlt || []).length + (p.images.emptyAlt || 0) === 0),
      earnedOverride: (weight) => weight * Math.max(0, (totalImages - badImages) / totalImages),
      failIssue: (p) => {
        const missing = (p.images.missingAlt || []).length;
        const empty = p.images.emptyAlt || 0;
        return {
          explanation: `${missing + empty} of ${p.images.total} image(s) on this page have ${missing ? 'missing' : 'empty'} alt text.`,
          why: 'Alt text helps images rank in Google Images, improves accessibility, and adds local relevance when it mentions the service and city.',
          solution: 'Add short descriptive alt text to each image (what it shows + service/city where relevant); leave alt empty only for purely decorative images.',
          count: missing + empty,
        };
      },
      passExplanation: `All ${totalImages} crawled image(s) have alt text.`,
      passWhy: 'Alt text supports image search rankings and accessibility.',
      passSolution: 'Keep adding descriptive alt text to new images.',
    });
  }

  pageCheck({
    bucket: 'onPage', category: 'On-Page', weight: 6, name: 'Open Graph tags present',
    test: (p) => (p.status >= 400 || p.status === 0 ? null : Boolean(p.og && p.og.title && p.og.description && p.og.image && p.og.type)),
    failIssue: (p) => {
      const missing = ['title', 'description', 'image', 'type'].filter((k) => !(p.og && p.og[k]));
      return {
        explanation: `Missing Open Graph tag(s): ${missing.map((m) => `og:${m}`).join(', ')}.`,
        why: 'OG tags control how the page looks when shared on Facebook, WhatsApp and LinkedIn — without them shares look broken and get fewer clicks.',
        solution: 'Add og:title, og:description and a 1200×630 og:image (most SEO plugins can generate these from the title/description).',
      };
    },
    passExplanation: 'Pages include og:title, og:description, og:image and og:type for social sharing.',
    passWhy: 'Complete OG tags make shared links look professional.',
    passSolution: 'No action needed.',
  });

  const anySchema = pages.some((p) => (p.structuredData || []).length > 0);
  const schemaTypes = [...new Set(pages.flatMap((p) => p.structuredData || []))];
  siteCheck({
    bucket: 'onPage', category: 'On-Page', weight: 6, name: 'Structured data (schema) present',
    passed: anySchema,
    explanation: anySchema
      ? `Schema types found across the crawl: ${schemaTypes.slice(0, 8).join(', ')}.`
      : 'No JSON-LD structured data was found on any crawled page.',
    why: 'Schema helps Google understand the business and can unlock rich results (stars, FAQs, opening hours) that win clicks.',
    solution: 'Add LocalBusiness schema on the homepage/contact page and Service/FAQ schema where relevant.',
  });

  pageCheck({
    bucket: 'onPage', category: 'On-Page', weight: 4, name: 'Heading hierarchy has no skipped levels',
    test: (p) => (p.status >= 400 || p.status === 0 || !(p.headingLevels || []).length
      ? null
      : (p.skippedHeadingLevels || []).length === 0),
    failIssue: (p) => ({
      name: `Heading levels skipped (${(p.skippedHeadingLevels || []).join(', ')})`,
      explanation: `Heading levels skip: ${(p.skippedHeadingLevels || []).join(', ')} (e.g. an H3 directly after an H1 with no H2 between).`,
      why: 'A clean H1 > H2 > H3 hierarchy helps Google and screen readers understand the page structure; skipped levels signal sloppy templating.',
      solution: 'Nest headings in order: one H1, H2 for main sections, H3 for sub-sections — do not jump levels for font size.',
    }),
    passExplanation: 'Heading levels nest in order without skips.',
    passWhy: 'Clean hierarchy improves structure signals and accessibility.',
    passSolution: 'No action needed.',
  });

  pageCheck({
    bucket: 'onPage', category: 'On-Page', weight: 4, name: 'JSON-LD structured data is valid',
    test: (p) => (p.status >= 400 || p.status === 0 ? null : (p.invalidJsonLdCount || 0) === 0),
    failIssue: (p) => ({
      explanation: `${p.invalidJsonLdCount} JSON-LD block(s) on this page contain invalid JSON and will be ignored by Google.`,
      why: 'Broken schema earns no rich results and can hide your LocalBusiness details from Google.',
      solution: 'Fix the JSON syntax (missing commas/quotes are common) and validate with Google Rich Results Test.',
      count: p.invalidJsonLdCount,
    }),
    passExplanation: 'All JSON-LD blocks found parse as valid JSON.',
    passWhy: 'Valid schema can unlock rich results and local signals.',
    passSolution: 'Re-validate after template/plugin changes.',
  });

  // Duplicate body content (exact-hash signal, labelled as a signal)
  const hashGroups = new Map();
  for (const page of okPages) {
    if (!page.bodyHash) continue;
    if (!hashGroups.has(page.bodyHash)) hashGroups.set(page.bodyHash, []);
    hashGroups.get(page.bodyHash).push(page);
  }
  const dupContent = [...hashGroups.values()].filter((ps) => ps.length > 1);
  if (hashGroups.size > 1) {
    buckets.content.possible += 6;
    const dupCount = dupContent.reduce((sum, ps) => sum + ps.length, 0);
    const dupEarned = 6 * Math.max(0, 1 - dupCount / Math.max(1, okPages.length));
    buckets.content.earned += dupEarned;
    recordCheck({
      bucket: 'content', category: 'Content', weight: 6, earned: dupEarned,
      name: dupContent.length === 0 ? 'No duplicate page content detected'
        : 'Duplicate content signal: identical page text',
      status: dupContent.length === 0 ? 'passed' : 'warning',
      fix: 'Merge duplicate pages into one page with 301 redirects, or rewrite each with unique, location/service-specific content.',
    });
    if (dupContent.length === 0) {
      issues.push(issue({
        name: 'No duplicate page content detected', url: startUrl,
        explanation: `Body-text hashes differ across ${hashGroups.size} crawled page(s) with enough text to compare (exact-match signal only).`,
        why: 'Unique content lets each page rank for its own searches instead of competing with copies.',
        solution: 'Keep service/location pages genuinely unique, not find-and-replace copies.',
        priority: 'passed', category: 'Content', count: hashGroups.size,
      }));
    } else {
      for (const ps of dupContent) {
        issues.push(issue({
          name: 'Duplicate content signal: identical page text', url: ps[0].url,
          explanation: `${ps.length} pages have identical body text (exact hash match): ${ps.map((x) => x.url).join(', ')}. This is a duplicate-content signal, not proof of a penalty.`,
          why: 'Identical pages compete with each other; Google usually indexes only one and ignores the rest.',
          solution: 'Merge the duplicates into one page with 301 redirects, or rewrite each page with unique, location/service-specific content.',
          priority: 'warning', category: 'Content', count: ps.length,
        }));
      }
    }
  }

  // Duplicate titles / meta descriptions / H1s across pages.
  function duplicateCheck({ bucket, category, weight, name, getValue, why, solution }) {
    const groups = new Map();
    for (const page of okPages) {
      const value = (getValue(page) || '').trim().toLowerCase();
      if (!value) continue;
      if (!groups.has(value)) groups.set(value, []);
      groups.get(value).push(page);
    }
    if (groups.size === 0) return; // nothing to compare
    const dupGroups = [...groups.entries()].filter(([, ps]) => ps.length > 1);
    const dupPages = dupGroups.reduce((sum, [, ps]) => sum + ps.length, 0);
    buckets[bucket].possible += weight;
    const dupEarned = weight * Math.max(0, 1 - dupPages / Math.max(1, okPages.length));
    buckets[bucket].earned += dupEarned;
    const labels = labelsForName(name);
    recordCheck({
      bucket, category, weight, earned: dupEarned,
      name: labels ? titleForOutcome(labels.id, dupGroups.length === 0 ? 'passed' : 'warning', Math.max(1, dupPages)) : name,
      checkId: labels && labels.id,
      status: dupGroups.length === 0 ? 'passed' : 'warning', fix: solution,
    });
    if (dupGroups.length === 0) {
      issues.push(issue({
        name: labels ? labels.pass : name, checkId: labels && labels.id, url: startUrl,
        explanation: `No duplicates found across ${okPages.length} crawled page(s).`,
        why, solution, priority: 'passed', category, count: okPages.length,
      }));
    } else {
      for (const [value, ps] of dupGroups) {
        issues.push(issue({
          name: labels ? titleForOutcome(labels.id, 'warning', ps.length) : name,
          checkId: labels && labels.id, url: ps[0].url,
          explanation: `${ps.length} pages share the same value: "${value.slice(0, 90)}" (${ps.map((p) => p.url).join(', ')}).`,
          why, solution, priority: 'warning', category, count: ps.length,
        }));
      }
    }
  }

  duplicateCheck({
    bucket: 'onPage', category: 'On-Page', weight: 5, name: 'No duplicate title tags',
    getValue: (p) => p.title,
    why: 'Duplicate titles make pages compete with each other and confuse Google about which page to rank.',
    solution: 'Give every page a unique title targeting its own keyword/location.',
  });
  duplicateCheck({
    bucket: 'onPage', category: 'On-Page', weight: 5, name: 'No duplicate meta descriptions',
    getValue: (p) => p.metaDescription,
    why: 'Duplicate descriptions waste the chance to sell each page differently in search results.',
    solution: 'Write a unique meta description for each page.',
  });
  duplicateCheck({
    bucket: 'content', category: 'Content', weight: 5, name: 'No duplicate H1 headings',
    getValue: (p) => (p.h1 || [])[0] || '',
    why: 'Identical H1s signal identical topics, so pages cannibalise each other instead of ranking for distinct searches.',
    solution: 'Make each H1 unique to the page\'s service or location.',
  });

  // ---------------------------------------------------------------- Content
  pageCheck({
    bucket: 'content', category: 'Content', weight: 14, name: 'No thin content (300+ words)',
    test: (p) => (p.status >= 400 || p.status === 0 ? null : p.wordCount >= 300),
    failIssue: (p) => ({
      explanation: `This page has only ${p.wordCount} words of body text.`,
      why: 'Thin pages rarely rank for competitive local searches — Google favours pages that fully cover the service, area, pricing factors and FAQs.',
      solution: 'Expand the page to 500+ useful words: service details, areas served, process, FAQs and a clear call to action.',
    }),
    passExplanation: 'Crawled pages have at least 300 words of body content.',
    passWhy: 'Substantial content can rank for more searches and answer more questions.',
    passSolution: 'Keep service/location pages detailed and unique.',
  });

  // URL structure
  pageCheck({
    bucket: 'technical', category: 'Technical', weight: 4, name: 'Clean URL structure',
    test: (p) => (p.status >= 400 || p.status === 0
      ? null
      : p.urlLength <= 100 && !p.hasUnderscores && p.urlDepth <= 4),
    failIssue: (p) => {
      const problems = [];
      if (p.urlLength > 100) problems.push(`URL is ${p.urlLength} characters long`);
      if (p.hasUnderscores) problems.push('URL uses underscores instead of hyphens');
      if (p.urlDepth > 4) problems.push(`URL is ${p.urlDepth} folders deep`);
      return {
        explanation: `URL structure issue: ${problems.join('; ')}.`,
        why: 'Short, hyphenated, shallow URLs with keywords are easier for users and Google to understand and share.',
        solution: 'Use short keyword URLs with hyphens, e.g. /services/drain-cleaning-austin/. Redirect old URLs with 301s if you change them.',
      };
    },
    passExplanation: 'URLs are reasonably short, hyphenated and shallow.',
    passWhy: 'Clean URLs are readable and keyword-friendly.',
    passSolution: 'Keep new URLs short and descriptive.',
  });

  // ------------------------------------------------------------------ Local
  const anyLocalSchema = pages.some((p) => p.hasLocalBusinessSchema);
  siteCheck({
    bucket: 'local', category: 'Local', weight: 22, name: 'LocalBusiness schema present',
    passed: anyLocalSchema,
    failPriority: 'critical',
    explanation: anyLocalSchema
      ? 'LocalBusiness (or a specific subtype) schema was found on the site.'
      : 'No LocalBusiness schema was found on any crawled page.',
    why: 'LocalBusiness schema explicitly tells Google your business name, address, phone, hours and service area — core signals for map-pack and local rankings.',
    solution: 'Add LocalBusiness JSON-LD (specific subtype like Plumber/Dentist if available) with name, address, phone, geo, opening hours and sameAs links.',
  });

  if (anyLocalSchema) {
    const mergedFields = { name: false, address: false, telephone: false, openingHours: false, geo: false };
    for (const p of pages) {
      const f = p.localBusinessFields || {};
      for (const k of Object.keys(mergedFields)) if (f[k]) mergedFields[k] = true;
    }
    const missingFields = Object.entries(mergedFields).filter(([, v]) => !v).map(([k]) => k);
    siteCheck({
      bucket: 'local', category: 'Local', weight: 8, name: 'LocalBusiness schema is complete',
      passed: missingFields.length === 0,
      earnedFraction: (5 - missingFields.length) / 5,
      explanation: missingFields.length === 0
        ? 'LocalBusiness schema includes name, address, telephone, openingHours and geo.'
        : `LocalBusiness schema is missing field(s): ${missingFields.join(', ')}.`,
      why: 'Complete schema gives Google verified NAP, hours and coordinates for map-pack and knowledge-panel features.',
      solution: 'Add the missing fields to the LocalBusiness JSON-LD, matching the Google Business Profile exactly.',
    });
  }

  // Multiple different phone numbers = NAP inconsistency signal
  const allPhones = [...new Set(pages.flatMap((p) => (p.phones || []).map((x) => x.replace(/\D/g, '').slice(-10))).filter((x) => x.length === 10))];
  if (allPhones.length > 1) {
    issues.push(issue({
      name: 'Multiple phone numbers found (NAP inconsistency)', url: startUrl,
      explanation: `${allPhones.length} different phone numbers appear across crawled pages. Multiple numbers can be legitimate (departments), but the main GBP number must be the consistent primary one.`,
      why: 'Inconsistent phone numbers across pages/citations weaken local trust and can split call tracking.',
      solution: 'Make the Google Business Profile number the primary number in header/footer everywhere; label department numbers clearly.',
      priority: 'warning', category: 'Local', count: allPhones.length,
    }));
  }

  const anyAddress = pages.some((p) => p.hasAddressHint);
  siteCheck({
    bucket: 'local', category: 'Local', weight: 20, name: 'Business address visible on website',
    passed: anyAddress,
    explanation: anyAddress
      ? 'A street address or postal code pattern was found in page content.'
      : 'No street address or postal code was found in the crawled page text.',
    why: 'A visible, consistent address (NAP) builds trust and helps Google connect the website to the Google Business Profile.',
    solution: 'Show the full business address in the footer and on the contact page, matching the Google Business Profile exactly. Service-area businesses should at least list city + ZIP areas served.',
  });

  const anyPhone = pages.some((p) => p.hasPhoneHint);
  siteCheck({
    bucket: 'local', category: 'Local', weight: 20, name: 'Phone number visible on website',
    passed: anyPhone,
    failPriority: 'critical',
    explanation: anyPhone
      ? 'A phone number (or tel: link) was found on the site.'
      : 'No phone number was found in the crawled page text.',
    why: 'Calls are the main conversion for local businesses. A visible, tappable number also reinforces NAP consistency with the GBP listing.',
    solution: 'Put the main phone number in the header/footer as a tel: link, matching the Google Business Profile number.',
  });

  const anyMaps = pages.some((p) => p.hasMapsEmbed);
  siteCheck({
    bucket: 'local', category: 'Local', weight: 14, name: 'Google Maps embed present',
    passed: anyMaps,
    explanation: anyMaps
      ? 'A Google Maps embed was found on at least one crawled page.'
      : 'No Google Maps embed was found on any crawled page.',
    why: 'An embedded map helps visitors find you and reinforces the business location to Google.',
    solution: 'Embed the Google Business Profile map on the contact page (Share → Embed a map in Google Maps).',
  });

  const anyHours = pages.some((p) => p.hasOpeningHoursHint);
  siteCheck({
    bucket: 'local', category: 'Local', weight: 14, name: 'Opening hours mentioned',
    passed: anyHours,
    explanation: anyHours
      ? 'Opening hours information was found on the site.'
      : 'No opening hours were found in the crawled page text or schema.',
    why: 'Hours help customers decide to call now and match the GBP listing, where "open now" is a ranking/conversion factor.',
    solution: 'List opening hours in the footer/contact page and in LocalBusiness schema (openingHours), matching GBP.',
  });

  const locationPages = pages.filter((p) => /\/(locations?|areas?|service-areas?|cities)\b/i.test(p.url));
  const servicePages = pages.filter((p) => /\/(services?|treatments?)\b/i.test(p.url));
  siteCheck({
    bucket: 'local', category: 'Local', weight: 10, name: 'Dedicated service or location pages',
    passed: locationPages.length + servicePages.length > 0,
    explanation: locationPages.length + servicePages.length > 0
      ? `Found ${servicePages.length} service page(s) and ${locationPages.length} location page(s) in the crawl.`
      : 'No URLs containing /service(s)/ or /location(s)/ were found in the crawl.',
    why: 'Dedicated pages per service and per city are how local businesses rank for "service + city" searches beyond their homepage.',
    solution: 'Create a unique page for each core service and each main city/area served, linked from the menu and homepage.',
  });


  // ============================================================ Phase 1
  // Master SEO Audit checks (2026-12-26). Modest weights inside existing
  // buckets; overall formula unchanged. Anything that cannot run is
  // Not Tested and adds no points to either side. Weights:
  // onPage: title=H1 3, brand 3, keyword title/H1/first100 3+3+3,
  //   multi-meta 3, images generic 3 / oversized 4 / modern 3 / lazy 2 /
  //   dimensions 3, schema inventory 4.
  // technical: url uppercase 2, query params 2, crawl depth 3,
  //   sitemap noindex/redirect 4, image sitemap 2, redirect types 3,
  //   mixed content 4, analytics 3, SSL 4.
  // content: keyword URL 2, generic anchors 3, excessive links 3,
  //   nofollow counts 2, sitemap orphans 3, author 3, trust pages 3,
  //   legal pages 2, FAQ 3, question headings 2, avg words 3,
  //   freshness 2, citations 2, credentials 2, direct answer 2.
  const normText = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const targetKeyword = String(opts.targetKeyword || '').trim().slice(0, 120);
  const brandName = String(opts.brandName || '').trim().slice(0, 120);
  const homePage = okPages.find((p) => p.url === startUrl) || okPages[0] || null;
  const notTestedIssue = (name, explanation, solution, category = 'On-Page') => {
    issues.push(issue({
      name, url: startUrl, explanation,
      why: 'Unchecked items are reported as Not Tested instead of being assumed passed or failed.',
      solution, priority: 'not-tested', category,
    }));
  };

  // Title identical to H1
  pageCheck({
    bucket: 'onPage', category: 'On-Page', weight: 3, name: 'Title tag differs from H1 heading',
    test: (p) => (!p.title || !(p.h1 || []).length ? null : normText(p.title) !== normText(p.h1[0])),
    failIssue: (p) => ({
      explanation: `The title tag and H1 are identical ("${p.title}").`,
      why: 'Title and H1 do different jobs: the title sells the click in search results (keyword + city + brand), the H1 headlines the page. Identical text wastes one of the two signals.',
      solution: 'Keep the H1 as the page headline and write a distinct title with keyword, city and brand.',
    }),
    passExplanation: 'Title tags differ from H1 headings on crawled pages.',
    passWhy: 'Distinct title/H1 text uses both ranking and click signals fully.',
    passSolution: 'No action needed.',
  });

  // Brand in homepage title (optional input)
  if (!brandName) {
    notTestedIssue('Brand in title — not tested (no brand name supplied)',
      'No brand name was supplied with this audit, so brand-in-title could not be checked.',
      'Re-run the audit with the brand name filled in to check it appears in the homepage title.');
  } else if (homePage) {
    const found = normText(homePage.title).includes(normText(brandName));
    siteCheck({
      bucket: 'onPage', category: 'On-Page', weight: 3, name: 'Brand name present in homepage title',
      passed: found,
      explanation: found
        ? `The brand "${brandName}" appears in the homepage title ("${homePage.title}").`
        : `The brand "${brandName}" does not appear in the homepage title ("${homePage.title || 'no title'}").`,
      why: 'Brand in the homepage title builds recognition in results and helps branded searches match the right page.',
      solution: `Add the brand to the homepage title, e.g. "Main Service in City | ${brandName}".`,
      url: homePage.url,
    });
  }

  // Target keyword placement (optional input; homepage-focused)
  if (!targetKeyword) {
    notTestedIssue('Target keyword checks — not tested (no target keyword supplied)',
      'No target keyword was supplied with this audit, so keyword-in-title/H1/URL/first-100-words were not tested.',
      'Re-run the audit with a target keyword to check its placement on the homepage.');
  } else if (homePage) {
    const kw = normText(targetKeyword);
    const kwSlug = kw.replace(/\s+/g, '-');
    const first100 = normText((homePage.textForSearch || homePage.textSample || '').split(/\s+/).slice(0, 100).join(' '));
    const kwChecks = [
      ['Target keyword present in homepage title', 3, 'onPage', normText(homePage.title).includes(kw),
        `The target keyword "${targetKeyword}" ${normText(homePage.title).includes(kw) ? 'appears' : 'does not appear'} in the homepage title ("${homePage.title || 'no title'}").`,
        'The title is the strongest on-page relevance signal for the target search.',
        `Work "${targetKeyword}" naturally into the homepage title (front-loaded where possible).`],
      ['Target keyword present in homepage H1', 3, 'onPage', normText((homePage.h1 || [])[0]).includes(kw),
        `The target keyword "${targetKeyword}" ${normText((homePage.h1 || [])[0]).includes(kw) ? 'appears' : 'does not appear'} in the homepage H1 ("${(homePage.h1 || [])[0] || 'no H1'}").`,
        'The H1 confirms the page topic to Google and visitors immediately.',
        `Include "${targetKeyword}" (or a close natural variant) in the homepage H1.`],
      ['Target keyword present in homepage URL', 2, 'content', homePage.url.toLowerCase().includes(kwSlug),
        `The homepage URL ${homePage.url} ${homePage.url.toLowerCase().includes(kwSlug) ? 'contains' : 'does not contain'} "${kwSlug}". Note: homepages usually cannot contain the keyword in the URL — this matters most for the dedicated service/landing page targeting this keyword.`,
        'Keyword URLs are a minor relevance and click signal for landing pages.',
        'Use the keyword in the slug of the dedicated page targeting it (do not rename the homepage).'],
      ['Target keyword present in first 100 words', 3, 'onPage', first100.includes(kw),
        `The target keyword "${targetKeyword}" ${first100.includes(kw) ? 'appears' : 'does not appear'} in the first 100 words of homepage body text.`,
        'Early, natural keyword use confirms topical relevance without stuffing.',
        `Mention "${targetKeyword}" naturally in the opening paragraph.`],
    ];
    for (const [name, weight, bucket, passed, explanation, why, solution] of kwChecks) {
      siteCheck({ bucket, category: 'On-Page', weight, name, passed, explanation, why, solution, url: homePage.url });
    }
  }

  // Multiple meta description tags
  pageCheck({
    bucket: 'onPage', category: 'On-Page', weight: 3, name: 'Single meta description tag per page',
    test: (p) => (p.status >= 400 || p.status === 0 || p.metaDescriptionCount === undefined ? null : p.metaDescriptionCount <= 1),
    failIssue: (p) => ({
      explanation: `This page declares ${p.metaDescriptionCount} meta description tags.`,
      why: 'Multiple meta descriptions are invalid; Google picks one unpredictably or ignores both, so your snippet is out of your control.',
      solution: 'Keep exactly one meta description per page (check for duplicate SEO plugin/theme output).',
      count: p.metaDescriptionCount,
    }),
    passExplanation: 'No page declares more than one meta description tag.',
    passWhy: 'One description per page keeps the search snippet predictable.',
    passSolution: 'No action needed.',
  });

  // URL uppercase / query params (counts; >100 chars + underscores already
  // covered by Clean URL structure)
  pageCheck({
    bucket: 'technical', category: 'Technical', weight: 2, name: 'URLs use lowercase letters',
    test: (p) => (p.status >= 400 || p.status === 0 ? null
      : !(p.hasUppercaseUrl ?? /[A-Z]/.test((() => { try { return new URL(p.url).pathname; } catch { return ''; } })()))),
    failIssue: () => ({
      explanation: 'This URL path contains uppercase letters.',
      why: 'URLs are case-sensitive on many servers, so /Services and /services can become duplicate pages splitting ranking signals.',
      solution: 'Use all-lowercase slugs and 301-redirect uppercase variants to the lowercase version.',
    }),
    passExplanation: 'Crawled URL paths are lowercase.',
    passWhy: 'Lowercase URLs avoid case-duplicate pages.',
    passSolution: 'No action needed.',
  });
  pageCheck({
    bucket: 'technical', category: 'Technical', weight: 2, name: 'Crawled URLs have no query parameters',
    test: (p) => (p.status >= 400 || p.status === 0 ? null
      : ((p.queryParamCount ?? ((() => { try { return [...new URL(p.url).searchParams.keys()].length; } catch { return 0; } })())) === 0)),
    failIssue: (p) => ({
      explanation: `This crawled URL contains query parameters (${p.url}).`,
      why: 'Parameter URLs (?id=, ?sort=) create duplicate/thin variants that waste crawl budget and split signals.',
      solution: 'Use clean path URLs for indexable pages; canonicalise or block parameter variants in robots.txt/Search Console.',
    }),
    passExplanation: 'No crawled page URL relies on query parameters.',
    passWhy: 'Clean path URLs consolidate indexing signals.',
    passSolution: 'No action needed.',
  });

  // Anchor text + links per page + nofollow/sponsored counts
  const hasAnchorData = pages.some((p) => p.links && p.links.anchorTotal !== undefined);
  if (hasAnchorData) {
    pageCheck({
      bucket: 'content', category: 'Links', weight: 3, name: 'No generic anchor text (e.g. "click here")',
      test: (p) => (p.status >= 400 || p.status === 0 || !p.links || p.links.genericAnchorCount === undefined ? null : p.links.genericAnchorCount === 0),
      failIssue: (p) => ({
        explanation: `${p.links.genericAnchorCount} link(s) on this page use generic anchor text such as "click here" or "read more".`,
        why: 'Anchor text tells Google what the linked page is about; generic anchors waste that signal and hurt accessibility.',
        solution: 'Rewrite anchors descriptively, e.g. "drain cleaning in Austin" instead of "click here".',
        count: p.links.genericAnchorCount,
      }),
      passExplanation: 'No generic "click here"-style anchor text was found.',
      passWhy: 'Descriptive anchors pass topical relevance to linked pages.',
      passSolution: 'Keep anchor text descriptive and varied.',
    });
    pageCheck({
      bucket: 'content', category: 'Links', weight: 3, name: 'No page has more than 100 links',
      test: (p) => (p.status >= 400 || p.status === 0 || !p.links || p.links.anchorTotal === undefined ? null : p.links.anchorTotal <= 100),
      failIssue: (p) => ({
        explanation: `This page contains ${p.links.anchorTotal} links (over the 100-link guideline).`,
        why: 'Excessive links dilute the ranking power each link passes and overwhelm visitors; mega-menus/footers are the usual cause.',
        solution: 'Trim footer/menu link lists to the important services and locations; paginate long listings.',
        count: p.links.anchorTotal,
      }),
      passExplanation: 'No crawled page exceeds 100 links.',
      passWhy: 'Focused link counts keep internal ranking power concentrated.',
      passSolution: 'No action needed.',
    });
    const nofollowTotal = pages.reduce((sum, p) => sum + ((p.links && p.links.nofollowCount) || 0), 0);
    const sponsoredTotal = pages.reduce((sum, p) => sum + ((p.links && p.links.sponsoredCount) || 0), 0);
    const ugcTotal = pages.reduce((sum, p) => sum + ((p.links && p.links.ugcCount) || 0), 0);
    siteCheck({
      bucket: 'content', category: 'Links', weight: 2, name: 'Nofollow/sponsored link counts measured',
      passed: true,
      explanation: `Link attribute inventory across crawled pages: ${nofollowTotal} nofollow, ${sponsoredTotal} sponsored, ${ugcTotal} ugc link(s). This is a measured count, not a quality judgement — paid/affiliate links should carry rel="sponsored", user-generated links rel="ugc".`,
      why: 'Correct rel attributes keep paid links compliant with Google link-spam policy and stop ranking power leaking to untrusted targets.',
      solution: 'Add rel="sponsored" to paid/affiliate links and rel="nofollow" where you do not vouch for the target.',
      count: nofollowTotal + sponsoredTotal + ugcTotal || 1,
    });
  }

  // Image optimisation checks
  const imgTotals = pages.reduce((acc, p) => {
    const im = p.images || {};
    acc.total += im.total || 0;
    acc.generic += im.genericFilenameCount || 0;
    acc.modern += im.modernFormatCount || 0;
    acc.raster += im.rasterCount || 0;
    acc.lazy += im.lazyCount || 0;
    acc.dimensions += im.dimensionsCount || 0;
    acc.hasData = acc.hasData || im.genericFilenameCount !== undefined;
    return acc;
  }, { total: 0, generic: 0, modern: 0, raster: 0, lazy: 0, dimensions: 0, hasData: false });
  if (imgTotals.total > 0 && imgTotals.hasData) {
    const imgCheck = ({ name, weight, passed, fraction, explanation, why, solution, count }) => siteCheck({
      bucket: 'onPage', category: 'On-Page', weight, name, passed,
      earnedFraction: Math.max(0, Math.min(1, fraction)), explanation, why, solution, count: count || 1,
    });
    imgCheck({
      name: 'Image filenames are descriptive', weight: 3,
      passed: imgTotals.generic === 0, fraction: 1 - imgTotals.generic / imgTotals.total,
      explanation: imgTotals.generic === 0
        ? `All ${imgTotals.total} crawled image(s) have descriptive filenames.`
        : `${imgTotals.generic} of ${imgTotals.total} image(s) have generic filenames (e.g. IMG_1234.jpg, image.png).`,
      why: 'Descriptive filenames help Google Images understand and rank images for service + city searches.',
      solution: 'Rename images before upload, e.g. drain-cleaning-austin-tx.webp, and keep alt text descriptive.',
      count: Math.max(1, imgTotals.generic),
    });
    if (imgTotals.raster > 0) {
      const share = imgTotals.modern / imgTotals.raster;
      imgCheck({
        name: 'Images use modern WebP/AVIF formats', weight: 3,
        passed: share >= 0.5, fraction: Math.min(1, share / 0.5),
        explanation: `${imgTotals.modern} of ${imgTotals.raster} raster image(s) use WebP/AVIF (${Math.round(share * 100)}%).`,
        why: 'WebP/AVIF files are typically 25–50% smaller than JPEG/PNG at the same quality, improving load speed and Core Web Vitals.',
        solution: 'Convert images to WebP (most hosts/plugins do this automatically) and serve the modern format.',
        count: imgTotals.raster,
      });
    }
    const lazyShare = imgTotals.lazy / imgTotals.total;
    imgCheck({
      name: 'Images use lazy loading', weight: 2,
      passed: lazyShare >= 0.5, fraction: Math.min(1, lazyShare / 0.5),
      explanation: `${imgTotals.lazy} of ${imgTotals.total} image(s) use loading="lazy" (${Math.round(lazyShare * 100)}%). The hero/first image should NOT be lazy-loaded; roughly half or more lazy is the target.`,
      why: 'Lazy loading below-the-fold images speeds up first paint and LCP on mobile.',
      solution: 'Add loading="lazy" to below-the-fold images; keep the hero image eager (fetchpriority="high").',
      count: imgTotals.total,
    });
    const dimShare = imgTotals.dimensions / imgTotals.total;
    imgCheck({
      name: 'Images declare width and height attributes', weight: 3,
      passed: dimShare >= 0.8, fraction: dimShare,
      explanation: `${imgTotals.dimensions} of ${imgTotals.total} image(s) declare both width and height attributes (${Math.round(dimShare * 100)}%).`,
      why: 'Width/height attributes reserve space before images load, preventing layout shift (CLS) that hurts rankings and usability.',
      solution: 'Add width and height attributes (or CSS aspect-ratio) to every image.',
      count: imgTotals.total,
    });
  }
  const imageSizeChecks = (crawl && crawl.imageSizeChecks) || null;
  if (imgTotals.total > 0) {
    if (imageSizeChecks && imageSizeChecks.known > 0) {
      const over = imageSizeChecks.oversized || [];
      siteCheck({
        bucket: 'onPage', category: 'On-Page', weight: 4, name: 'Sampled images are 150KB or smaller',
        passed: over.length === 0,
        earnedFraction: 1 - over.length / imageSizeChecks.known,
        explanation: over.length === 0
          ? `None of the ${imageSizeChecks.known} sampled image(s) with known size exceed 150KB (sample cap 30; ${imageSizeChecks.unknown} unknown-size image(s) not counted).`
          : `${over.length} of ${imageSizeChecks.known} sampled image(s) exceed 150KB (largest ${Math.round(over[0].bytes / 1024)}KB: ${over[0].src}). Sample cap 30 images; unknown sizes not counted.`,
        why: 'Oversized images are the most common cause of slow mobile pages and poor LCP.',
        solution: 'Compress and resize images to display size, convert to WebP, and keep each under ~150KB.',
        count: Math.max(1, over.length),
      });
    } else {
      notTestedIssue('Image file sizes — not tested (size unknown for sampled images)',
        'Image file sizes could not be measured (no content-length returned, or the time budget ran out), so oversized images are Not Tested, not passed.',
        'Check image sizes in PageSpeed Insights or your media library; keep images under ~150KB.');
    }
  }

  // Crawl depth (BFS clicks from homepage)
  const depthPages = okPages.filter((p) => typeof p.crawlDepth === 'number');
  if (depthPages.length > 0) {
    const deep = depthPages.filter((p) => p.crawlDepth > 4);
    siteCheck({
      bucket: 'technical', category: 'Technical', weight: 3,
      name: 'All crawled pages within 4 clicks of homepage',
      passed: deep.length === 0,
      earnedFraction: 1 - deep.length / depthPages.length,
      explanation: deep.length === 0
        ? `Maximum crawl depth is ${Math.max(...depthPages.map((p) => p.crawlDepth))} click(s) from the homepage.`
        : `${deep.length} page(s) sit deeper than 4 clicks from the homepage (e.g. ${deep[0].url} at depth ${deep[0].crawlDepth}).`,
      why: 'Pages buried more than 4 clicks deep get crawled less often and receive little internal ranking power.',
      solution: 'Link important service/location pages from the menu, homepage or hub pages to flatten the structure.',
      count: Math.max(1, deep.length),
    });
  } else if (pages.length > 1) {
    notTestedIssue('Crawl depth — not tested',
      'Crawl depth data was not recorded for this crawl, so page depth is Not Tested.',
      'Re-run the audit to measure click depth from the homepage.', 'Technical');
  }

  // Sitemap orphans (in sitemap, no internal inlinks among crawled pages)
  const sitemapUrls = (sitemap.urls && sitemap.urls.length ? sitemap.urls : sitemap.sampleUrls) || [];
  if (sitemap.found && sitemapUrls.length > 0) {
    const keyOf2 = (u) => String(u).toLowerCase().replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
    const linkedKeys = new Set();
    for (const p of pages) for (const l of (p.links && p.links.internal) || []) linkedKeys.add(keyOf2(l));
    const crawledKeys2 = new Set(pages.map((p) => keyOf2(p.url)));
    const sitemapOrphans = sitemapUrls.filter((u) => keyOf2(u) !== keyOf2(startUrl) && !linkedKeys.has(keyOf2(u)));
    const uncrawledOrphans = sitemapOrphans.filter((u) => !crawledKeys2.has(keyOf2(u)));
    siteCheck({
      bucket: 'content', category: 'Links', weight: 3,
      name: 'Sitemap pages are linked internally',
      passed: sitemapOrphans.length === 0,
      earnedFraction: 1 - sitemapOrphans.length / Math.max(1, sitemapUrls.length),
      explanation: sitemapOrphans.length === 0
        ? `Every sitemap URL checked (${sitemapUrls.length}) is linked from at least one crawled page.`
        : `${sitemapOrphans.length} of ${sitemapUrls.length} sitemap URL(s) have no internal links from crawled pages (${uncrawledOrphans.length} also uncrawled), e.g. ${sitemapOrphans[0]}. Partial-crawl caveat: links from uncrawled pages cannot be seen, so confirm before acting.`,
      why: 'Sitemap-only orphan pages get no internal ranking power and are crawled rarely; Google may treat them as low importance.',
      solution: 'Link orphan pages from relevant hub/service pages, or remove them from the sitemap if they should not rank.',
      count: Math.max(1, sitemapOrphans.length),
    });
  }

  // Sitemap URLs that are noindex or redirect (bounded sample)
  const sitemapUrlChecks = (crawl && crawl.sitemapUrlChecks) || null;
  if (sitemap.found) {
    if (sitemapUrlChecks && sitemapUrlChecks.checked > 0) {
      const badCount = (sitemapUrlChecks.noindex || []).length + (sitemapUrlChecks.redirects || []).length;
      siteCheck({
        bucket: 'technical', category: 'Technical', weight: 4,
        name: 'Sitemap URLs are indexable and do not redirect',
        passed: badCount === 0,
        earnedFraction: Math.max(0, 1 - badCount / sitemapUrlChecks.checked),
        explanation: badCount === 0
          ? `None of the ${sitemapUrlChecks.checked} sitemap URL(s) checked are noindex or redirecting${sitemapUrlChecks.unverified ? ` (${sitemapUrlChecks.unverified} unverified — timeout/error, not counted)` : ''}.`
          : `Sitemap contains ${(sitemapUrlChecks.noindex || []).length} noindex URL(s) and ${(sitemapUrlChecks.redirects || []).length} redirecting URL(s) among ${sitemapUrlChecks.checked} checked (e.g. ${[...(sitemapUrlChecks.noindex || []), ...(sitemapUrlChecks.redirects || [])][0]}).`,
        why: 'Sitemaps should list only canonical, indexable, 200-status URLs; noindex/redirect entries waste crawl budget and send mixed signals.',
        solution: 'Regenerate the sitemap excluding noindex pages and old redirected URLs; list final URLs only.',
        count: Math.max(1, badCount),
      });
    } else {
      notTestedIssue('Sitemap URL indexability — not tested',
        'Sitemap URLs could not be sample-checked within the time budget, so noindex/redirect entries are Not Tested.',
        'Check the sitemap in Search Console (Sitemaps report) for excluded/redirect entries.', 'Technical');
    }
    siteCheck({
      bucket: 'technical', category: 'Technical', weight: 2, name: 'Image sitemap present',
      passed: Boolean(sitemap.imageSitemapPresent),
      explanation: sitemap.imageSitemapPresent
        ? `An image sitemap was detected${sitemap.imageSitemapUrl ? ` (${sitemap.imageSitemapUrl})` : ''}.`
        : 'No image sitemap (or image entries in the sitemap) was detected.',
      why: 'Image sitemaps help Google discover and index images, supporting Google Images visibility for services.',
      solution: 'Enable image sitemap generation in your SEO plugin, or add <image:image> entries to the sitemap.',
    });
  }

  // 301 vs 302 redirect types
  const allHops = [
    ...pages.flatMap((p) => p.redirectHops || []),
    ...(((crawl && crawl.httpsRedirect) || {}).redirectHops || []),
  ];
  const permanent = allHops.filter((h) => [301, 308].includes(h.status)).length;
  const temporary = allHops.filter((h) => [302, 303, 307].includes(h.status)).length;
  siteCheck({
    bucket: 'technical', category: 'Technical', weight: 3, name: 'Redirects are permanent (301/308)',
    passed: temporary === 0,
    earnedFraction: allHops.length ? 1 - temporary / allHops.length : 1,
    explanation: `Redirect inventory from crawl chains: ${permanent} permanent (301/308), ${temporary} temporary (302/303/307).`,
    why: 'Temporary redirects tell Google the move is not permanent, so ranking signals may not consolidate to the new URL.',
    solution: 'Change permanent moves to 301 redirects; keep 302 only for genuinely temporary destinations.',
    count: Math.max(1, temporary),
  });

  // Mixed content
  pageCheck({
    bucket: 'technical', category: 'Technical', weight: 4,
    name: 'No mixed content (HTTP resources on HTTPS pages)',
    test: (p) => (p.status >= 400 || p.status === 0 || !p.https || p.mixedContentCount === undefined ? null : p.mixedContentCount === 0),
    failIssue: (p) => ({
      explanation: `${p.mixedContentCount} HTTP resource(s) load on this HTTPS page (e.g. ${(p.mixedContentUrls || [])[0] || 'http://…'}).`,
      why: 'Browsers block or warn on mixed content, breaking images/scripts and undermining the HTTPS trust signal.',
      solution: 'Update every resource URL to https:// (search-replace http://yourdomain in the database/media).',
      count: p.mixedContentCount,
    }),
    passExplanation: 'No HTTP resources load on HTTPS pages.',
    passWhy: 'All resources secure keeps pages fully trusted and functional.',
    passSolution: 'No action needed.',
  });

  // GA4 / GTM presence
  const hasAnalyticsData = pages.some((p) => p.analytics !== undefined);
  if (hasAnalyticsData) {
    const ga4 = pages.some((p) => p.analytics && p.analytics.ga4);
    const gtm = pages.some((p) => p.analytics && p.analytics.gtm);
    siteCheck({
      bucket: 'technical', category: 'Technical', weight: 3, name: 'GA4 or GTM analytics tag present',
      passed: ga4 || gtm,
      explanation: ga4 || gtm
        ? `Analytics tag(s) detected in page HTML: ${[ga4 ? 'GA4 (G-…)' : '', gtm ? 'Google Tag Manager (GTM-…)' : ''].filter(Boolean).join(', ')}. Presence only — firing/conversions need Tag Assistant or GA4 DebugView.`
        : 'No GA4 (G-…) or Google Tag Manager (GTM-…) tag was found in crawled page HTML.',
      why: 'Without analytics you cannot measure calls, form submissions or which pages produce customers.',
      solution: 'Install GA4 (directly or via GTM) on every page and configure call/form conversion events.',
    });
  } else {
    notTestedIssue('Analytics tags — not tested',
      'Analytics tag data was not recorded for this crawl.',
      'Re-run the audit, or check GA4/GTM tags with Tag Assistant.', 'Technical');
  }

  // SSL validity + expiry
  const ssl = (crawl && crawl.ssl) || null;
  if (pages.some((p) => p.https)) {
    if (ssl && ssl.checked) {
      const days = ssl.daysLeft;
      const expiringSoon = typeof days === 'number' && days >= 0 && days <= 30;
      siteCheck({
        bucket: 'technical', category: 'Technical', weight: 4,
        name: 'SSL certificate valid and not expiring soon',
        passed: Boolean(ssl.valid) && !expiringSoon,
        failPriority: ssl.valid ? 'warning' : 'critical',
        earnedFraction: !ssl.valid ? 0 : (typeof days === 'number' && days <= 14 ? 0.4 : expiringSoon ? 0.7 : 1),
        explanation: ssl.valid
          ? `SSL certificate is valid${ssl.issuer ? ` (issuer: ${ssl.issuer})` : ''}${typeof days === 'number' ? `, expires in ${days} day(s)${ssl.expiresAt ? ` (${ssl.expiresAt.slice(0, 10)})` : ''}` : ''}.${expiringSoon ? ' Renewal is due soon.' : ''}`
          : `SSL certificate problem: ${ssl.authorizationError || 'not authorized'}${typeof days === 'number' && days < 0 ? `; expired ${Math.abs(days)} day(s) ago` : ''}.`,
        why: 'An invalid or expired certificate shows full-page browser warnings and can drop the site from search results.',
        solution: 'Renew/repair the certificate (enable auto-renewal, e.g. Let\'s Encrypt) and verify the full chain.',
      });
    } else {
      notTestedIssue('SSL certificate — not tested',
        `The TLS certificate could not be checked${ssl && ssl.error ? ` (${ssl.error})` : ''}, so validity/expiry are Not Tested, not passed.`,
        'Check the certificate in a browser (padlock icon) or an SSL checker; enable auto-renewal.', 'Technical');
    }
  }

  // Schema inventory (core-type coverage scored; full inventory reported)
  const SCHEMA_INVENTORY_TYPES = ['Organization', 'LocalBusiness', 'WebSite', 'WebPage', 'FAQPage', 'HowTo', 'Article', 'Product', 'Service', 'Review', 'AggregateRating', 'Speakable', 'Person', 'BreadcrumbList'];
  const foundTypesLower = new Set(schemaTypes.map((t) => String(t).toLowerCase()));
  const localSubtypeFound = pages.some((p) => p.hasLocalBusinessSchema);
  const inventory = SCHEMA_INVENTORY_TYPES.map((t) => ({
    type: t,
    present: foundTypesLower.has(t.toLowerCase()) || (t === 'LocalBusiness' && localSubtypeFound),
  }));
  const coreTypes = ['Organization', 'LocalBusiness', 'WebSite', 'WebPage', 'BreadcrumbList'];
  const corePresent = inventory.filter((i) => coreTypes.includes(i.type) && (i.present
    || (i.type === 'Organization' && localSubtypeFound)
    || (i.type === 'LocalBusiness' && foundTypesLower.has('organization')))).length;
  siteCheck({
    bucket: 'onPage', category: 'On-Page', weight: 4,
    name: 'Core schema types present (inventory checked)',
    passed: corePresent >= 3,
    earnedFraction: corePresent / coreTypes.length,
    explanation: `Schema inventory: ${inventory.map((i) => `${i.type} ${i.present ? '✓' : '—'}`).join(', ')}. Core coverage ${corePresent}/${coreTypes.length} (Organization/LocalBusiness count for each other). Other types found: ${schemaTypes.filter((t) => !SCHEMA_INVENTORY_TYPES.some((x) => x.toLowerCase() === String(t).toLowerCase())).slice(0, 6).join(', ') || 'none'}.`,
    why: 'Organization/LocalBusiness + WebSite/WebPage + Breadcrumb schema establish entity identity and can unlock rich results; FAQ/Service/Review types add SERP features where relevant.',
    solution: 'Add missing core schema (LocalBusiness/Organization, WebSite, WebPage, BreadcrumbList) and relevant types (FAQPage, Service, Review) as an @graph.',
  });

  // ------------------------------------------------ E-E-A-T / GEO / AEO
  const hasAuthorData = pages.some((p) => p.authorSignals !== undefined);
  if (hasAuthorData) {
    const authorPages = pages.filter((p) => p.authorSignals
      && (p.authorSignals.authorMeta || p.authorSignals.byline || p.authorSignals.personSchema || p.authorSignals.authorSchema));
    siteCheck({
      bucket: 'content', category: 'Content', weight: 3, name: 'Author byline or author schema found',
      passed: authorPages.length > 0,
      explanation: authorPages.length
        ? `Author signals (byline, author meta, or Person/author schema) found on ${authorPages.length} crawled page(s).`
        : 'No author byline, author meta tag, or Person/author schema was found on crawled pages.',
      why: 'Named authors with credentials are a core E-E-A-T signal, especially for advice, health, finance and home-service content.',
      solution: 'Add visible author bylines linked to author bio pages, plus Person schema for authors.',
    });
  } else {
    notTestedIssue('Author signals — not tested',
      'Author signal data was not recorded for this crawl.',
      'Re-run the audit to check bylines/author schema.', 'Content');
  }

  const urlPathOf = (u) => { try { return new URL(u).pathname.toLowerCase(); } catch { return String(u).toLowerCase(); } };
  const allUrlsText = pages.flatMap((p) => [p.url, ...((p.links && p.links.internal) || [])]).map(urlPathOf);
  const hasPath = (re) => allUrlsText.some((u) => re.test(u));
  const aboutFound = hasPath(/\/(about|about-us|our-story|team)(\/|$|-)/);
  const contactFound = hasPath(/\/(contact|contact-us|get-in-touch|reach-us)(\/|$|-)/);
  siteCheck({
    bucket: 'content', category: 'Content', weight: 3, name: 'About and Contact pages present',
    passed: aboutFound && contactFound,
    earnedFraction: ((aboutFound ? 1 : 0) + (contactFound ? 1 : 0)) / 2,
    explanation: `About page ${aboutFound ? 'found' : 'not found'}; Contact page ${contactFound ? 'found' : 'not found'} (from crawled/linked URLs).`,
    why: 'About and Contact pages are basic trust/E-E-A-T signals for customers and Google quality raters.',
    solution: 'Create an About page (team, credentials, history) and a Contact page (NAP, hours, map, form), linked in menu/footer.',
  });
  const privacyFound = hasPath(/\/(privacy|privacy-policy)(\/|$|-)/);
  const termsFound = hasPath(/\/(terms|terms-of-service|terms-and-conditions|tos)(\/|$|-)/);
  siteCheck({
    bucket: 'content', category: 'Content', weight: 2, name: 'Privacy Policy and Terms pages present',
    passed: privacyFound && termsFound,
    earnedFraction: ((privacyFound ? 1 : 0) + (termsFound ? 1 : 0)) / 2,
    explanation: `Privacy Policy ${privacyFound ? 'found' : 'not found'}; Terms ${termsFound ? 'found' : 'not found'} (from crawled/linked URLs).`,
    why: 'Legal pages signal a real, accountable business and are required by ad platforms and privacy laws.',
    solution: 'Publish Privacy Policy and Terms pages and link them in the footer.',
  });

  const faqFound = pages.some((p) => p.hasFaqSection)
    || pages.some((p) => [...(p.h2 || []), ...(p.h3 || [])].some((t) => /faq|frequently asked/i.test(t)))
    || foundTypesLower.has('faqpage');
  siteCheck({
    bucket: 'content', category: 'Content', weight: 3, name: 'FAQ section or FAQ schema present',
    passed: faqFound,
    explanation: faqFound
      ? 'An FAQ section heading and/or FAQPage schema was found.'
      : 'No FAQ section or FAQPage schema was found on crawled pages.',
    why: 'FAQs target People Also Ask and AI-answer queries and handle objections that block calls.',
    solution: 'Add an FAQ section to key service pages (real customer questions) with FAQPage schema.',
  });

  const questionTotal = pages.reduce((sum, p) => sum + (p.questionHeadingCount
    ?? [...(p.h2 || []), ...(p.h3 || [])].filter((t) => /\?\s*$/.test(t)).length), 0);
  siteCheck({
    bucket: 'content', category: 'Content', weight: 2, name: 'Question-based H2/H3 headings present',
    passed: questionTotal > 0,
    earnedFraction: Math.min(1, questionTotal / 3),
    explanation: `${questionTotal} question-based H2/H3 heading(s) found across crawled pages.`,
    why: 'Question headings match how people search and ask AI assistants, improving AEO/GEO eligibility.',
    solution: 'Turn key subheadings into real questions customers ask, answered directly below.',
    count: Math.max(1, questionTotal),
  });

  const directTotal = pages.reduce((sum, p) => sum + (p.directAnswerCount || 0), 0);
  if (questionTotal > 0 && pages.some((p) => p.directAnswerCount !== undefined)) {
    siteCheck({
      bucket: 'content', category: 'Content', weight: 2,
      name: 'Direct-answer structure after question headings (heuristic)',
      passed: directTotal > 0,
      earnedFraction: Math.min(1, directTotal / Math.max(1, questionTotal)),
      explanation: `${directTotal} of ${questionTotal} question heading(s) are followed by a short direct-answer paragraph (10–80 words; heuristic signal only).`,
      why: 'A concise direct answer right after the question is what featured snippets and AI answers extract.',
      solution: 'Answer each question in 40–60 words first, then expand with detail.',
      count: Math.max(1, directTotal),
    });
  } else {
    notTestedIssue('Direct-answer structure — not tested (no question headings)',
      'No question headings were found, so direct-answer structure could not be assessed.',
      'Add question-based headings with short direct answers beneath them.', 'Content');
  }

  const avgWords = okPages.length
    ? Math.round(okPages.reduce((sum, p) => sum + (p.wordCount || 0), 0) / okPages.length) : 0;
  const thinCount = okPages.filter((p) => (p.wordCount || 0) < 300).length;
  siteCheck({
    bucket: 'content', category: 'Content', weight: 3, name: 'Average page word count is healthy',
    passed: avgWords >= 500,
    earnedFraction: Math.min(1, avgWords / 500),
    explanation: `Average body word count is ${avgWords} words across ${okPages.length} crawled page(s); ${thinCount} page(s) are thin (under 300 words).`,
    why: 'Substantial, useful pages rank for more searches and satisfy E-E-A-T depth expectations.',
    solution: 'Expand thin service/location pages to 500+ useful words (details, process, pricing factors, FAQs).',
    count: Math.max(1, thinCount),
  });

  const hasFreshnessData = pages.some((p) => p.freshnessDates !== undefined);
  if (hasFreshnessData) {
    const allDates = pages.flatMap((p) => p.freshnessDates || [])
      .map((d) => new Date(d)).filter((d) => !Number.isNaN(d.getTime()))
      .sort((a, b) => b - a);
    siteCheck({
      bucket: 'content', category: 'Content', weight: 2, name: 'Content freshness dates found',
      passed: allDates.length > 0,
      explanation: allDates.length
        ? `Freshness dates found (article published/modified or schema dates); most recent ${allDates[0].toISOString().slice(0, 10)}.`
        : 'No published/modified dates (meta or schema) were found on crawled pages.',
      why: 'Visible, accurate dates signal maintained content to users, Google and AI answer engines.',
      solution: 'Show published/updated dates on articles and guides, with matching schema dateModified.',
    });
  } else {
    notTestedIssue('Content freshness dates — not tested',
      'Freshness date data was not recorded for this crawl.',
      'Re-run the audit to check published/modified dates.', 'Content');
  }

  const citationDomains = new Set();
  for (const p of pages) {
    for (const link of (p.links && p.links.external) || []) {
      try {
        const host = new URL(link).hostname.toLowerCase().replace(/^www\./, '');
        if (/(facebook|instagram|twitter|x\.com|linkedin|youtube|tiktok|google|goo\.gl|yelp|pinterest)\./.test(host)) continue;
        citationDomains.add(host);
      } catch { /* skip */ }
    }
  }
  siteCheck({
    bucket: 'content', category: 'Content', weight: 2, name: 'External citation links present',
    passed: citationDomains.size > 0,
    earnedFraction: Math.min(1, citationDomains.size / 3),
    explanation: `${citationDomains.size} external citation domain(s) linked from crawled pages (social/maps links excluded)${citationDomains.size ? `: ${[...citationDomains].slice(0, 5).join(', ')}` : ''}.`,
    why: 'Citing authoritative external sources supports E-E-A-T and helps AI engines trust and quote your content.',
    solution: 'Link claims to authoritative sources (official guidance, standards, statistics) where relevant.',
    count: Math.max(1, citationDomains.size),
  });

  const hasCredentialData = pages.some((p) => p.credentialSignals !== undefined);
  if (hasCredentialData) {
    const signals = [...new Set(pages.flatMap((p) => p.credentialSignals || []))];
    siteCheck({
      bucket: 'content', category: 'Content', weight: 2,
      name: 'Credentials/experience signals found (text signal only)',
      passed: signals.length > 0,
      explanation: signals.length
        ? `Credential/experience text signals found: ${signals.slice(0, 6).join(', ')}. Signal only — credentials were not verified.`
        : 'No certified/licensed/years-of-experience text signals were found. Signal only — absence does not prove missing credentials.',
      why: 'Visible credentials and experience are E-E-A-T trust signals for customers and quality raters.',
      solution: 'State licences, certifications, insurance and years in business on About/service pages (only if true).',
    });
  } else {
    notTestedIssue('Credentials signals — not tested',
      'Credential signal data was not recorded for this crawl.',
      'Re-run the audit to check credential/experience text signals.', 'Content');
  }

  // ----------------------------------------------------------------- scores
  const categoryScore = (bucket) => (bucket.possible > 0 ? clampScore((bucket.earned / bucket.possible) * 100) : 0);
  const scores = {
    technical: categoryScore(buckets.technical),
    onPage: categoryScore(buckets.onPage),
    content: categoryScore(buckets.content),
    local: categoryScore(buckets.local),
  };
  scores.overall = clampScore(
    scores.technical * 0.3 + scores.onPage * 0.3 + scores.content * 0.2 + scores.local * 0.2,
  );

  if (crawl && crawl.partial) {
    issues.push(issue({
      name: 'Crawl was partial — results cover crawled pages only', url: startUrl,
      explanation: `The crawl stopped early (${(crawl.partialReasons || []).join('; ') || 'limit reached'}). ${pages.length} page(s) were crawled${crawl.queueRemaining ? `, ${crawl.queueRemaining} queued URL(s) were not` : ''}. Uncrawled pages are Not Tested, not passed.`,
      why: 'Scores and issue counts only reflect pages actually checked; a partial crawl can miss problems deeper in the site.',
      solution: 'Re-run with a higher page limit, or audit key sections separately.',
      priority: 'not-tested', category: 'Technical',
    }));
  }

  // Deterministic dedupe (same name+URL+priority once) and ordering so
  // re-audits of an unchanged site produce identical issue lists.
  const seenIssue = new Set();
  const deduped = issues.filter((i) => {
    const k = `${i.priority}|${i.checkId || i.name}|${i.name}|${i.url}`;
    if (seenIssue.has(k)) return false;
    seenIssue.add(k);
    return true;
  });
  issues.length = 0;
  issues.push(...deduped);

  const summary = {
    critical: issues.filter((i) => i.priority === 'critical').length,
    warning: issues.filter((i) => i.priority === 'warning').length,
    passed: issues.filter((i) => i.priority === 'passed').length,
    notTested: issues.filter((i) => i.priority === 'not-tested').length,
    pagesCrawled: pages.length,
    // Verified broken only — Not Tested links are never in this count.
    brokenLinks: brokenLinks.filter((b) => !b.unverified && b.status >= 400
      && ![401, 403, 429].includes(b.status)).length,
    unverifiedLinks: ((crawl && crawl.unverifiedLinks) || []).length,
  };

  const order = { critical: 0, warning: 1, 'not-tested': 2, passed: 3 };
  issues.sort((a, b) => (order[a.priority] - order[b.priority])
    || String(a.category).localeCompare(String(b.category))
    || String(a.name).localeCompare(String(b.name))
    || String(a.url).localeCompare(String(b.url)));

  return {
    scores,
    issues,
    summary,
    pages: pages.map(trimPage),
    brokenLinks,
    robots,
    sitemap,
    startUrl,
    finalUrl: (crawl && crawl.finalUrl) || startUrl,
    generatedAt: new Date().toISOString(),
    scoreBreakdown: {
      formula: SCORE_FORMULA,
      weights: { technical: 0.3, onPage: 0.3, content: 0.2, local: 0.2 },
      buckets: Object.fromEntries(Object.entries(buckets).map(([k, v]) => [k, {
        earned: Math.round(v.earned * 10) / 10, possible: v.possible,
      }])),
      checks: checkBreakdown,
    },
    auditInputs: { targetKeyword, brandName },
    manualData: opts.manualData || null,
    scorecard: buildScorecard({ issues, scoreBreakdown: { checks: checkBreakdown }, manualData: opts.manualData || null }),
    signals: {
      schemaInventory: inventory,
      analytics: {
        ga4: pages.some((p) => p.analytics && p.analytics.ga4),
        gtm: pages.some((p) => p.analytics && p.analytics.gtm),
      },
      ssl: ssl || { checked: false },
      imageSizeChecks: imageSizeChecks || null,
      sitemapUrlChecks: sitemapUrlChecks || null,
      redirectCounts: { permanent, temporary },
      averageWordCount: avgWords,
      thinPages: thinCount,
      questionHeadings: questionTotal,
      directAnswers: directTotal,
    },
    crawlMeta: {
      partial: Boolean(crawl && crawl.partial),
      partialReasons: (crawl && crawl.partialReasons) || [],
      queueRemaining: (crawl && crawl.queueRemaining) || 0,
      queuedUrls: (crawl && crawl.queuedUrls) || [],
      pagesCrawled: pages.length,
      crawlLimit: (crawl && crawl.crawlLimit) ?? opts.limit ?? null,
      discoveredUrls: (crawl && crawl.discoveredUrls)
        ?? (pages.length + ((crawl && crawl.queueRemaining) || 0)),
      coveragePercent: (() => {
        const discovered = (crawl && crawl.discoveredUrls)
          ?? (pages.length + ((crawl && crawl.queueRemaining) || 0));
        return discovered > 0 ? Math.min(100, Math.round((pages.length / discovered) * 100)) : 100;
      })(),
      robotsBlocked: (crawl && crawl.robotsBlocked) || [],
      robotsBlockedCount: (crawl && crawl.robotsBlockedCount)
        ?? ((crawl && crawl.robotsBlocked) || []).length,
      duplicateUrlVariants: (crawl && crawl.duplicateUrlVariants) || [],
      linkCheckStats: (crawl && crawl.linkCheckStats) || null,
      httpsRedirect: (crawl && crawl.httpsRedirect) || { checked: false },
      unverifiedLinks: (crawl && crawl.unverifiedLinks) || [],
    },
  };
}

// ------------------------------------------------------------ local SEO audit

const digitsOnly = (s) => String(s || '').replace(/\D/g, '');
const normalizeText = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export function analyzeLocalSeo(business = {}, crawl = null) {
  const name = business.name || business.businessName || '';
  const phone = business.phone || '';
  const address = business.address || '';
  const city = business.city || '';
  const serviceArea = business.serviceArea || business.serviceAreas || '';
  const pages = crawl && Array.isArray(crawl.pages) ? crawl.pages : null;
  const hasCrawl = Boolean(pages && pages.length > 0);
  const allText = hasCrawl ? normalizeText(pages.map((p) => p.textForSearch || p.textSample || '').join(' ')) : '';
  const titlesAndMeta = hasCrawl
    ? normalizeText(pages.map((p) => `${p.title || ''} ${p.metaDescription || ''}`).join(' '))
    : '';
  const siteUrl = (crawl && (crawl.finalUrl || crawl.startUrl)) || business.website || business.url || '';

  const checks = [];
  const add = (checkName, status, detail, recommendation) => {
    const labels = labelsForName(checkName);
    const title = labels
      ? titleForOutcome(labels.id, status === 'pass' ? 'passed' : status === 'fail' ? 'warning' : status)
      : checkName;
    checks.push({ name: title, checkId: labels && labels.id, status, detail, recommendation });
  };
  const notTested = (checkName, recommendation) => add(
    checkName, 'not-tested',
    'Website was not crawled, so this could not be checked automatically.',
    recommendation,
  );

  // Business name (NAP)
  if (!name) {
    add('Business name on website', 'manual', 'No business name was provided to check against.', 'Provide the exact GBP business name and make sure it appears on the homepage and footer.');
  } else if (!hasCrawl) {
    notTested('Business name on website', `Make sure "${name}" appears exactly as on Google Business Profile in the site header/footer.`);
  } else {
    const found = allText.includes(normalizeText(name)) || titlesAndMeta.includes(normalizeText(name));
    add(
      'Business name on website', found ? 'pass' : 'fail',
      found ? `"${name}" was found in the crawled page text/titles.` : `"${name}" was not found in the crawled page text or titles.`,
      'Show the exact Google Business Profile business name on the homepage, footer and contact page (NAP consistency).',
    );
  }

  // Phone (NAP)
  if (!phone) {
    add('Phone number on website (NAP)', 'manual', 'No phone number was provided to check against.', 'Provide the GBP phone number and display it as a tappable tel: link in header/footer.');
  } else if (!hasCrawl) {
    notTested('Phone number on website (NAP)', `Display ${phone} in the header/footer as a tel: link, matching GBP exactly.`);
  } else {
    const target = digitsOnly(phone).slice(-10);
    const foundPhones = pages.flatMap((p) => p.phones || []).map((p) => digitsOnly(p).slice(-10));
    const exact = target && foundPhones.includes(target);
    const anyPhone = pages.some((p) => p.hasPhoneHint);
    add(
      'Phone number on website (NAP)',
      exact ? 'pass' : 'fail',
      exact
        ? `The number ${phone} was found on the website.`
        : anyPhone
          ? `A phone number exists on the site but it does not match ${phone}.`
          : `No phone number was found; ${phone} should be displayed.`,
      'Use one consistent phone number across the website, GBP and citations — mismatched numbers weaken local trust signals.',
    );
  }

  // Address (NAP)
  if (!address && !city) {
    add('Address on website (NAP)', 'manual', 'No address or city was provided to check against.', 'Provide the business address/city and show it in the footer and contact page.');
  } else if (!hasCrawl) {
    notTested('Address on website (NAP)', 'Show the full address (or service-area city + ZIPs) in the footer and contact page, matching GBP.');
  } else {
    const streetPart = normalizeText(String(address).split(',')[0]);
    const zipMatch = String(address).match(/\b\d{5}(?:-\d{4})?\b/);
    const zipsOnSite = pages.flatMap((p) => p.postalCodes || []);
    const found = (streetPart && allText.includes(streetPart))
      || (zipMatch && zipsOnSite.includes(zipMatch[0]))
      || pages.some((p) => p.hasAddressHint);
    add(
      'Address on website (NAP)', found ? 'pass' : 'fail',
      found ? 'An address / postal code was found in the crawled content.' : 'No matching street address or postal code was found in the crawled content.',
      'Add the full NAP address to the footer and contact page exactly as listed on Google Business Profile.',
    );
  }

  // City mentioned
  if (!city) {
    add('City mentioned on website', 'manual', 'No city was provided to check against.', 'Provide the main city and mention it naturally in titles, headings and copy.');
  } else if (!hasCrawl) {
    notTested('City mentioned on website', `Mention ${city} in the homepage title, H1 and copy.`);
  } else {
    const found = allText.includes(normalizeText(city)) || titlesAndMeta.includes(normalizeText(city));
    add(
      'City mentioned on website', found ? 'pass' : 'fail',
      found ? `${city} is mentioned in the crawled content.` : `${city} was not found in the crawled content.`,
      `Mention ${city} (and neighbourhoods served) naturally in headings and body copy.`,
    );
  }

  // Schema / maps / hours
  if (!hasCrawl) {
    notTested('LocalBusiness schema', 'Add LocalBusiness JSON-LD with name, address, phone, geo and opening hours.');
    notTested('Google Maps embed', 'Embed the GBP map on the contact page.');
    notTested('Opening hours on website', 'List hours in footer/contact page and in schema, matching GBP.');
  } else {
    const schema = pages.some((p) => p.hasLocalBusinessSchema);
    add('LocalBusiness schema', schema ? 'pass' : 'fail',
      schema ? 'LocalBusiness schema was found.' : 'No LocalBusiness schema was found on crawled pages.',
      'Add LocalBusiness JSON-LD (specific subtype if available) with NAP, geo, openingHours and sameAs.');
    const maps = pages.some((p) => p.hasMapsEmbed);
    add('Google Maps embed', maps ? 'pass' : 'fail',
      maps ? 'A Google Maps embed was found.' : 'No Google Maps embed was found.',
      'Embed the Google Business Profile map on the contact page.');
    const hours = pages.some((p) => p.hasOpeningHoursHint);
    add('Opening hours on website', hours ? 'pass' : 'fail',
      hours ? 'Opening hours were found on the site.' : 'No opening hours were found on the site.',
      'Show opening hours in the footer/contact page and schema, matching GBP.');
  }

  // Service-area mention
  if (!hasCrawl) {
    notTested('Service-area mention', 'Add an "Areas we serve" section listing cities/neighbourhoods.');
  } else {
    const areaText = normalizeText(Array.isArray(serviceArea) ? serviceArea.join(' ') : serviceArea);
    const areaWords = areaText.split(' ').filter((w) => w.length > 2);
    const mentionsServing = /\b(areas? we serve|service area|serving|proudly serving|nearby areas)\b/.test(
      pages.map((p) => p.textForSearch || p.textSample || '').join(' ').toLowerCase(),
    );
    const found = mentionsServing || (areaWords.length > 0 && areaWords.some((w) => allText.includes(w)));
    add('Service-area mention', found ? 'pass' : 'fail',
      found ? 'Service-area language / served locations were found.' : 'No "areas we serve" content was found.',
      'Add an "Areas we serve" section and dedicated location pages for each main city.');
  }

  // Location keywords in title/meta
  if (!city) {
    add('Location keyword in title/meta', 'manual', 'No city provided, so title/meta location targeting could not be checked.', 'Include "service + city" in the homepage and service page titles.');
  } else if (!hasCrawl) {
    notTested('Location keyword in title/meta', `Use titles like "Service in ${city} | ${name || 'Business'}".`);
  } else {
    const found = titlesAndMeta.includes(normalizeText(city));
    add('Location keyword in title/meta', found ? 'pass' : 'fail',
      found ? `${city} appears in at least one title/meta description.` : `${city} does not appear in any crawled title or meta description.`,
      `Add ${city} to homepage and service page titles/meta descriptions (e.g. "Plumber in ${city}").`);
  }

  // Local internal links (URLs containing city slug)
  if (!city) {
    add('Local internal links (city pages)', 'manual', 'No city provided, so city-page URLs could not be checked.', 'Create /locations/<city>/ pages and link them from the menu/footer.');
  } else if (!hasCrawl) {
    notTested('Local internal links (city pages)', `Create and internally link a ${city} location page.`);
  } else {
    const slug = normalizeText(city).replace(/\s+/g, '-');
    const urls = pages.flatMap((p) => [p.url, ...((p.links && p.links.internal) || [])]);
    const found = urls.some((u) => String(u).toLowerCase().includes(slug));
    add('Local internal links (city pages)', found ? 'pass' : 'fail',
      found ? `URLs containing "${slug}" were found in the crawl/internal links.` : `No page or internal link URL contains "${slug}".`,
      `Create a dedicated ${city} location page (e.g. /locations/${slug}/) and link it from the homepage, menu and footer.`);
  }

  // LocalBusiness schema completeness (fields actually present in JSON-LD)
  if (hasCrawl && pages.some((p) => p.hasLocalBusinessSchema)) {
    const merged = { name: false, address: false, telephone: false, openingHours: false, geo: false };
    for (const p of pages) {
      const f = p.localBusinessFields || {};
      for (const k of Object.keys(merged)) if (f[k]) merged[k] = true;
    }
    const missing = Object.entries(merged).filter(([, v]) => !v).map(([k]) => k);
    add('LocalBusiness schema completeness', missing.length === 0 ? 'pass' : 'fail',
      missing.length === 0
        ? 'Schema includes name, address, telephone, openingHours and geo.'
        : `Schema is missing field(s): ${missing.join(', ')}.`,
      'Add the missing fields to LocalBusiness JSON-LD, matching GBP exactly.');
  }

  // Phone consistency across pages
  if (hasCrawl) {
    const phones = [...new Set(pages.flatMap((p) => (p.phones || []).map((x) => digitsOnly(x).slice(-10))).filter((x) => x.length === 10))];
    if (phones.length > 1) {
      add('Phone consistency across pages', 'fail',
        `${phones.length} different phone numbers were found across crawled pages.`,
        'Use the GBP number as the single primary number in header/footer; label any department numbers clearly.');
    } else if (phones.length === 1) {
      add('Phone consistency across pages', 'pass',
        'One consistent phone number was found across crawled pages.',
        'Keep the same number across website, GBP and citations.');
    }
  }

  // Manual checks that automation cannot verify from a crawl.
  add('Google Business Profile claimed & complete (manual check)', 'manual',
    'Manual check: live Google Business Profile data is not scraped, so GBP status cannot be verified from the website crawl.',
    'Claim/verify the GBP listing; complete categories, services, photos, hours, attributes and description.');
  add('Reviews & ratings (manual check)', 'manual',
    'Review count/rating cannot be verified from the website crawl.',
    'Ask every happy customer for a Google review and reply to all reviews; aim for steady weekly reviews.');
  add('Citation / NAP consistency (manual check)', 'manual',
    'Directory listings (Yelp, Bing, Apple Maps, industry sites) were not checked.',
    'Keep name, address and phone identical across major citations; fix duplicates and old addresses.');

  const scored = checks.filter((c) => c.status === 'pass' || c.status === 'fail');
  const passed = scored.filter((c) => c.status === 'pass').length;
  const score = scored.length ? clampScore((passed / scored.length) * 100) : 0;

  const issues = checks.map((c) => issue({
    name: c.name, checkId: c.checkId,
    url: siteUrl,
    explanation: c.detail,
    why: 'Local signals (NAP consistency, schema, location content) decide map-pack and "near me" visibility.',
    solution: c.recommendation,
    priority: c.status === 'pass' ? 'passed' : c.status === 'fail' ? 'warning' : 'not-tested',
    category: 'Local',
  }));

  return { score, checks, issues };
}

// ---------------------------------------------------------- competitor compare

function summarizeSite(site) {
  const crawl = site.crawl || {};
  const pages = crawl.pages || [];
  const ok = pages.filter((p) => p.status >= 200 && p.status < 400);
  const avg = (nums) => (nums.length ? Math.round(nums.reduce((a, b) => a + b, 0) / nums.length) : 0);
  const servicePages = pages.filter((p) => /service/i.test(p.url)).map((p) => p.url);
  const locationPages = pages.filter((p) => /(location|areas?-served|service-area|city|cities)/i.test(p.url)).map((p) => p.url);
  const internalLinks = new Set(pages.flatMap((p) => (p.links && p.links.internal) || []));
  return {
    url: site.url,
    finalUrl: crawl.finalUrl || site.url,
    pagesCrawled: pages.length,
    titlesPresent: ok.filter((p) => p.title).length,
    avgTitleLength: avg(ok.map((p) => p.titleLength || 0)),
    metaPresent: ok.filter((p) => p.metaDescription).length,
    avgMetaLength: avg(ok.map((p) => p.metaDescriptionLength || 0)),
    h1Count: ok.reduce((sum, p) => sum + (p.h1 || []).length, 0),
    h2Count: ok.reduce((sum, p) => sum + (p.h2 || []).length, 0),
    h2Topics: [...new Set(ok.flatMap((p) => p.h2 || []))],
    schemaTypes: [...new Set(pages.flatMap((p) => p.structuredData || []))],
    hasLocalBusinessSchema: pages.some((p) => p.hasLocalBusinessSchema),
    servicePages,
    servicePageCount: servicePages.length,
    locationPages,
    locationPageCount: locationPages.length,
    avgWordCount: avg(ok.map((p) => p.wordCount || 0)),
    totalWords: ok.reduce((sum, p) => sum + (p.wordCount || 0), 0),
    internalLinkCount: internalLinks.size,
    brokenLinkCount: (crawl.brokenLinks || []).length,
    hasMapsEmbed: pages.some((p) => p.hasMapsEmbed),
    hasPhoneHint: pages.some((p) => p.hasPhoneHint),
    hasAddressHint: pages.some((p) => p.hasAddressHint),
    auditScore: pages.length ? buildAuditReport(crawl).scores.overall : 0,
  };
}

const GENERIC_H2 = /^(home|about( us)?|contact( us)?|services?|our services|testimonials?|reviews?|faq|frequently asked questions|gallery|blog|news|menu|get (a )?(quote|started)|why choose us|welcome.*)$/i;

export function compareCompetitors(sites = []) {
  const summaries = (sites || []).map(summarizeSite);
  if (summaries.length === 0) {
    return { mainUrl: '', sites: [], rows: [], missingTopics: [], recommendations: [] };
  }
  const main = summaries[0];

  const metricDefs = [
    ['Overall audit score', (s) => s.auditScore],
    ['Pages crawled', (s) => s.pagesCrawled],
    ['Average title length', (s) => s.avgTitleLength],
    ['Pages with meta description', (s) => s.metaPresent],
    ['Average meta length', (s) => s.avgMetaLength],
    ['Total H1 headings', (s) => s.h1Count],
    ['Total H2 headings', (s) => s.h2Count],
    ['Schema types', (s) => s.schemaTypes.join(', ') || 'None'],
    ['LocalBusiness schema', (s) => (s.hasLocalBusinessSchema ? 'Yes' : 'No')],
    ['Service pages', (s) => s.servicePageCount],
    ['Location pages', (s) => s.locationPageCount],
    ['Average words per page', (s) => s.avgWordCount],
    ['Total content words', (s) => s.totalWords],
    ['Unique internal links', (s) => s.internalLinkCount],
    ['Broken links found', (s) => s.brokenLinkCount],
    ['Google Maps embed', (s) => (s.hasMapsEmbed ? 'Yes' : 'No')],
  ];
  const rows = metricDefs.map(([metric, get]) => ({
    metric,
    values: summaries.map(get),
  }));

  // H2 topics competitors cover that the main site does not.
  const mainTopics = new Set(main.h2Topics.map((t) => normalizeText(t)));
  const mainTopicText = normalizeText(main.h2Topics.join(' '));
  const missingTopics = [];
  const seenMissing = new Set();
  for (const competitor of summaries.slice(1)) {
    for (const topic of competitor.h2Topics) {
      const clean = String(topic).trim();
      if (clean.length < 4 || clean.length > 80) continue;
      if (GENERIC_H2.test(clean)) continue;
      const key = normalizeText(clean);
      if (!key || seenMissing.has(key) || mainTopics.has(key)) continue;
      // Skip if the main site already covers most of the topic's words.
      const words = key.split(' ').filter((w) => w.length > 3);
      const covered = words.filter((w) => mainTopicText.includes(w)).length;
      if (words.length > 0 && covered / words.length >= 0.8) continue;
      seenMissing.add(key);
      missingTopics.push(clean);
      if (missingTopics.length >= 30) break;
    }
    if (missingTopics.length >= 30) break;
  }

  const recommendations = [];
  const best = (get) => Math.max(...summaries.slice(1).map(get), 0);
  if (summaries.length > 1) {
    if (!main.hasLocalBusinessSchema && summaries.slice(1).some((s) => s.hasLocalBusinessSchema)) {
      recommendations.push('Competitors use LocalBusiness schema and you do not — add it with NAP, geo, hours and sameAs links.');
    }
    if (main.servicePageCount < best((s) => s.servicePageCount)) {
      recommendations.push(`Competitors have up to ${best((s) => s.servicePageCount)} service pages vs your ${main.servicePageCount} — create a dedicated page per core service.`);
    }
    if (main.locationPageCount < best((s) => s.locationPageCount)) {
      recommendations.push(`Competitors have up to ${best((s) => s.locationPageCount)} location pages vs your ${main.locationPageCount} — add unique pages for each city/area served.`);
    }
    if (main.avgWordCount < best((s) => s.avgWordCount)) {
      recommendations.push(`Competitor pages average up to ${best((s) => s.avgWordCount)} words vs your ${main.avgWordCount} — expand service/location pages with details, process and FAQs.`);
    }
    if (main.internalLinkCount < best((s) => s.internalLinkCount)) {
      recommendations.push('Competitors interlink far more pages — link services ↔ locations ↔ blog posts with descriptive anchors.');
    }
    if (missingTopics.length) {
      recommendations.push(`Cover topics competitors rank content for that you lack, e.g. "${missingTopics.slice(0, 3).join('", "')}".`);
    }
    if (!main.hasMapsEmbed && summaries.slice(1).some((s) => s.hasMapsEmbed)) {
      recommendations.push('Embed your Google Maps listing on the contact page like competitors do.');
    }
  }
  if (recommendations.length === 0) {
    recommendations.push('No major structural gaps versus the compared sites were found in this crawl — focus on reviews, GBP activity and fresh content.');
  }

  return {
    mainUrl: main.url,
    sites: summaries.map(({ h2Topics, ...rest }) => rest),
    rows,
    missingTopics,
    recommendations,
  };
}
