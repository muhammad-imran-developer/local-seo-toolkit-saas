import { validatePublicUrl } from '@/lib/seo/ssrf';
import {
  fetchPage, analyzePage, crawlSite, getRobotsInfo, getSitemapInfo, urlKey,
} from '@/lib/seo/crawler';
import { analyzeLocalSeo } from '@/lib/seo/audit';

export const runtime = 'nodejs';
export const maxDuration = 60;

const buckets = new Map();
function rateLimited(req) {
  const forwarded = req.headers.get('x-forwarded-for') || '';
  const ip = forwarded.split(',')[0].trim() || req.headers.get('x-real-ip') || 'unknown';
  const now = Date.now();
  const hits = (buckets.get(ip) || []).filter((t) => t > now - 60 * 1000);
  if (hits.length >= 20) {
    buckets.set(ip, hits);
    return true;
  }
  hits.push(now);
  buckets.set(ip, hits);
  return false;
}

const TOOLS = ['local-audit', 'sitemap', 'robots', 'broken-links', 'mobile', 'headings', 'image-alt', 'internal-links', 'meta', 'location-page'];

function check(name, passed, detail, recommendation) {
  return { name, status: passed ? 'pass' : 'fail', detail, recommendation };
}

async function fetchAndAnalyze(url) {
  const fetched = await fetchPage(url, { timeoutMs: 12000 });
  if (fetched.status === 0) {
    return { error: fetched.error || 'The page could not be fetched.', fetched, page: null };
  }
  return { error: null, fetched, page: analyzePage(fetched) };
}

export async function POST(req) {
  if (rateLimited(req)) {
    return Response.json(
      { ok: false, error: 'Too many requests. Please wait a minute and try again.' },
      { status: 429 },
    );
  }
  let body;
  try {
    body = await req.json();
  } catch {
    return Response.json({ ok: false, error: 'Request body must be valid JSON.' }, { status: 400 });
  }
  const tool = body && typeof body.tool === 'string' ? body.tool.trim() : '';
  const url = body && typeof body.url === 'string' ? body.url.trim() : '';
  if (!TOOLS.includes(tool)) {
    return Response.json(
      { ok: false, error: `Unknown tool. Supported tools: ${TOOLS.join(', ')}.` },
      { status: 400 },
    );
  }
  if (!url) {
    return Response.json({ ok: false, error: 'A website URL is required.' }, { status: 400 });
  }
  const validation = await validatePublicUrl(url);
  if (!validation.ok) {
    return Response.json({ ok: false, error: validation.error }, { status: 400 });
  }
  const target = validation.url.toString();
  const origin = validation.url.origin;

  try {
    switch (tool) {
      case 'robots': {
        const robots = await getRobotsInfo(origin);
        const checks = [
          check('robots.txt exists', robots.found,
            robots.found ? `Found at ${robots.url} (HTTP ${robots.status}).` : `No robots.txt found at ${origin}/robots.txt (HTTP ${robots.status || 'no response'}).`,
            'Create a robots.txt allowing important pages and blocking admin areas.'),
          check('Sitemap referenced in robots.txt', (robots.sitemaps || []).length > 0,
            (robots.sitemaps || []).length ? `Sitemap line(s): ${robots.sitemaps.join(', ')}` : 'No Sitemap: line in robots.txt.',
            'Add "Sitemap: https://yourdomain.com/sitemap.xml" to robots.txt.'),
          check('Important pages not blocked', robots.disallowedCount === 0,
            robots.found
              ? `${robots.disallowedCount} Disallow rule(s) apply to all crawlers — verify none block service/location pages.`
              : 'No rules to evaluate because robots.txt is missing.',
            'Review Disallow rules so only admin, cart, search and duplicate URLs are blocked.'),
        ];
        return Response.json({
          ok: true,
          result: {
            tool, url: target, found: robots.found, robotsUrl: robots.url, status: robots.status,
            content: robots.content, disallowedCount: robots.disallowedCount,
            rules: robots.rules, sitemaps: robots.sitemaps, checks,
          },
        });
      }

      case 'sitemap': {
        const robots = await getRobotsInfo(origin);
        const sitemap = await getSitemapInfo(origin, robots);
        const checks = [
          check('XML sitemap found', sitemap.found,
            sitemap.found ? `Found at ${sitemap.url} with ${sitemap.urlCount} URL(s).` : `No sitemap found (checked robots.txt Sitemap lines and ${origin}/sitemap.xml).`,
            'Generate an XML sitemap and submit it in Google Search Console.'),
          check('Sitemap contains URLs', sitemap.urlCount > 0,
            sitemap.found ? `${sitemap.urlCount} URL(s) listed.` : 'No URLs could be read from a sitemap.',
            'Make sure every indexable service/location page is included and returns HTTP 200.'),
          check('Sitemap referenced in robots.txt', (robots.sitemaps || []).length > 0,
            (robots.sitemaps || []).length ? `Referenced: ${robots.sitemaps.join(', ')}` : 'robots.txt has no Sitemap: line.',
            'Add the sitemap URL to robots.txt so all crawlers find it.'),
        ];
        return Response.json({ ok: true, result: { tool, url: target, ...sitemap, checks } });
      }

      case 'broken-links': {
        const crawl = await crawlSite(target, { limit: 20 });
        if (crawl.pages.length === 0 || (crawl.pages[0] && crawl.pages[0].status === 0)) {
          return Response.json(
            { ok: false, error: (crawl.pages[0] && crawl.pages[0].error) || 'The website could not be reached.' },
            { status: 502 },
          );
        }
        const internal = crawl.brokenLinks.filter((b) => b.type === 'internal');
        const external = crawl.brokenLinks.filter((b) => b.type === 'external');
        return Response.json({
          ok: true,
          result: {
            tool, url: target, finalUrl: crawl.finalUrl, pagesCrawled: crawl.crawledCount,
            brokenLinks: crawl.brokenLinks,
            brokenInternal: internal, brokenExternal: external,
            // Not Tested links (timeout/blocked/not checked) with exact
            // reasons — never included in the broken counts above.
            unverifiedLinks: crawl.unverifiedLinks || [],
            summary: {
              total: crawl.brokenLinks.length, internal: internal.length, external: external.length,
              unverified: (crawl.unverifiedLinks || []).length,
            },
            checks: [
              check('No broken internal links', internal.length === 0,
                internal.length ? `${internal.length} broken internal link(s) found.` : 'No broken internal links among checked links.',
                'Fix or redirect broken internal URLs and update the linking pages.'),
              check('No broken external links', external.length === 0,
                external.length ? `${external.length} broken external link(s) found.` : 'No broken external links among checked links.',
                'Replace dead outbound links with live resources or remove them.'),
            ],
            note: 'Crawled up to 20 pages; up to 40 extra internal and 60 external links were status-checked.',
          },
        });
      }

      case 'internal-links': {
        const crawl = await crawlSite(target, { limit: 20 });
        if (crawl.pages.length === 0 || (crawl.pages[0] && crawl.pages[0].status === 0)) {
          return Response.json(
            { ok: false, error: (crawl.pages[0] && crawl.pages[0].error) || 'The website could not be reached.' },
            { status: 502 },
          );
        }
        const keyOf = (u) => urlKey(u);
        const byKey = new Map(crawl.pages.map((p) => [keyOf(p.url), p]));
        const inlinks = new Map(crawl.pages.map((p) => [p.url, 0]));
        const anchorTargets = new Map();
        for (const page of crawl.pages) {
          for (const link of (page.links && page.links.internal) || []) {
            anchorTargets.set(link, (anchorTargets.get(link) || 0) + 1);
            const targetPage = byKey.get(keyOf(link));
            if (targetPage && targetPage.url !== page.url) {
              inlinks.set(targetPage.url, (inlinks.get(targetPage.url) || 0) + 1);
            }
          }
        }
        const pageRows = crawl.pages.map((p) => ({
          url: p.url,
          status: p.status,
          title: p.title,
          outlinksInternal: p.links ? p.links.internalCount : 0,
          outlinksExternal: p.links ? p.links.externalCount : 0,
          inlinks: inlinks.get(p.url) || 0,
        }));
        const orphans = pageRows.filter((p) => p.url !== crawl.finalUrl && p.inlinks === 0 && p.status < 400);
        const mostLinked = [...anchorTargets.entries()]
          .map(([linkUrl, count]) => ({ url: linkUrl, count }))
          .sort((a, b) => b.count - a.count)
          .slice(0, 15);
        return Response.json({
          ok: true,
          result: {
            tool, url: target, finalUrl: crawl.finalUrl, pagesCrawled: crawl.crawledCount,
            pages: pageRows, orphans, mostLinked,
            totalUniqueInternalLinks: anchorTargets.size,
            checks: [
              check('No orphan pages', orphans.length === 0,
                orphans.length ? `${orphans.length} crawled page(s) have no internal links pointing to them.` : 'Every crawled page is linked from another page.',
                'Link orphan pages from relevant service/location pages and menus.'),
              check('Healthy internal link volume', anchorTargets.size >= crawl.pages.length,
                `${anchorTargets.size} unique internal link target(s) across ${crawl.pages.length} page(s).`,
                'Interlink services, locations and articles with descriptive anchor text.'),
            ],
          },
        });
      }

      case 'headings': {
        const { error, page } = await fetchAndAnalyze(target);
        if (error) return Response.json({ ok: false, error }, { status: 502 });
        const checks = [
          check('Exactly one H1', page.h1.length === 1,
            page.h1.length === 1 ? `H1: "${page.h1[0]}"` : `Found ${page.h1.length} H1 heading(s).`,
            'Use one H1 with the primary keyword + city; demote extras to H2.'),
          check('H2 subheadings present', page.h2.length > 0,
            `${page.h2.length} H2 heading(s) found.`,
            'Break content into H2 sections (services, areas, FAQs).'),
          check('H1 contains keywords', page.h1.length > 0 && page.h1[0].split(/\s+/).length >= 3,
            page.h1[0] ? `H1 is ${page.h1[0].split(/\s+/).length} word(s) long.` : 'No H1 to evaluate.',
            'Make the H1 descriptive, e.g. "Emergency Plumber in Austin, TX".'),
        ];
        return Response.json({
          ok: true,
          result: {
            tool, url: page.url, status: page.status,
            h1: page.h1, h2: page.h2, h3: page.h3,
            counts: { h1: page.h1.length, h2: page.h2.length, h3: page.h3Count },
            checks,
          },
        });
      }

      case 'image-alt': {
        const { error, page } = await fetchAndAnalyze(target);
        if (error) return Response.json({ ok: false, error }, { status: 502 });
        const items = (page.images.items || []).map((img) => ({
          src: img.src,
          alt: img.alt,
          status: img.alt === null ? 'missing' : img.alt.trim() === '' ? 'empty' : 'ok',
        }));
        const missing = items.filter((i) => i.status === 'missing').length;
        const empty = items.filter((i) => i.status === 'empty').length;
        const withAlt = items.filter((i) => i.status === 'ok').length;
        return Response.json({
          ok: true,
          result: {
            tool, url: page.url, status: page.status,
            total: page.images.total, withAlt, missing, empty,
            coverage: page.images.total ? Math.round((withAlt / page.images.total) * 100) : 100,
            images: items,
            checks: [
              check('All images have alt text', missing + empty === 0,
                page.images.total === 0
                  ? 'No images found on this page.'
                  : `${withAlt}/${page.images.total} image(s) have descriptive alt text.`,
                'Add descriptive alt text mentioning the service/city where relevant; keep empty alt only for decoration.'),
            ],
          },
        });
      }

      case 'meta': {
        const { error, page } = await fetchAndAnalyze(target);
        if (error) return Response.json({ ok: false, error }, { status: 502 });
        const checks = [
          check('Title tag present', Boolean(page.title),
            page.title ? `"${page.title}"` : 'No title tag found.',
            'Add a unique keyword + city title.'),
          check('Title length 30–60', page.titleLength >= 30 && page.titleLength <= 60,
            `Title is ${page.titleLength} characters.`,
            'Aim for 30–60 characters so it displays fully in results.'),
          check('Meta description present', Boolean(page.metaDescription),
            page.metaDescription ? `"${page.metaDescription}"` : 'No meta description found.',
            'Write a 120–160 character description with a call to action.'),
          check('Meta description length 120–160', page.metaDescriptionLength >= 120 && page.metaDescriptionLength <= 160,
            `Meta description is ${page.metaDescriptionLength} characters.`,
            'Aim for 120–160 characters.'),
          check('Canonical tag present', Boolean(page.canonical),
            page.canonical || 'No canonical tag found.',
            'Add a self-referencing canonical.'),
          check('Indexable (no noindex)', !/noindex/i.test(page.robotsMeta || ''),
            page.robotsMeta ? `Robots meta: ${page.robotsMeta}` : 'No robots meta tag (indexable by default).',
            'Remove noindex if this page should rank.'),
          check('Open Graph complete', Boolean(page.og.title && page.og.description && page.og.image),
            `og:title ${page.og.title ? 'present' : 'missing'}, og:description ${page.og.description ? 'present' : 'missing'}, og:image ${page.og.image ? 'present' : 'missing'}`,
            'Add og:title, og:description and a 1200×630 og:image.'),
        ];
        return Response.json({
          ok: true,
          result: {
            tool, url: page.url, status: page.status,
            title: page.title, titleLength: page.titleLength,
            metaDescription: page.metaDescription, metaDescriptionLength: page.metaDescriptionLength,
            canonical: page.canonical, robotsMeta: page.robotsMeta,
            viewport: page.viewport, lang: page.lang,
            og: page.og, twitterCard: page.twitterCard,
            structuredData: page.structuredData,
            checks,
          },
        });
      }

      case 'mobile': {
        const { error, fetched, page } = await fetchAndAnalyze(target);
        if (error) return Response.json({ ok: false, error }, { status: 502 });
        const viewport = page.viewport || '';
        const hasWidthDevice = /width\s*=\s*device-width/i.test(viewport);
        const html = fetched.html || '';
        const checks = [
          check('Viewport meta tag', Boolean(viewport),
            viewport ? `Viewport: ${viewport}` : 'No viewport meta tag found.',
            'Add <meta name="viewport" content="width=device-width, initial-scale=1">.'),
          check('Viewport uses device-width', hasWidthDevice,
            hasWidthDevice ? 'width=device-width is set.' : 'Viewport does not declare width=device-width.',
            'Set width=device-width so the layout matches the phone screen.'),
          check('HTTPS (required for mobile trust)', page.https,
            page.https ? 'Page is served over HTTPS.' : 'Page is served over HTTP.',
            'Move to HTTPS — browsers flag HTTP pages as not secure.'),
          check('Tap-to-call phone link', /href\s*=\s*["']tel:/i.test(html),
            /href\s*=\s*["']tel:/i.test(html) ? 'A tel: link was found for one-tap calling.' : 'No tel: link found.',
            'Wrap the phone number in a tel: link so mobile visitors can call in one tap.'),
          check('Responsive images (srcset/sizes)', /srcset\s*=/i.test(html) || page.images.total === 0,
            page.images.total === 0 ? 'No images on this page.' : (/srcset\s*=/i.test(html) ? 'Responsive srcset images detected.' : 'No srcset attributes found — phones may download desktop-size images.'),
            'Serve responsive images with srcset/sizes and compress them (WebP).'),
          check('No fixed-width layout hints', !/width\s*=\s*["']?(9[6-9]\d|1\d{3,})/i.test(html),
            'Checked for large fixed pixel widths in markup.',
            'Use fluid layouts/media queries instead of fixed desktop widths.'),
        ];
        const passed = checks.filter((c) => c.status === 'pass').length;
        return Response.json({
          ok: true,
          result: {
            tool, url: page.url, status: page.status,
            viewport, https: page.https, responseTimeMs: page.responseTimeMs,
            score: Math.round((passed / checks.length) * 100),
            checks,
            note: 'Markup-level mobile checks only — this does not render the page. Use the PageSpeed tool for real mobile performance (LCP/CLS) and test on a real phone for tap targets and horizontal scrolling, which are not tested here.',
          },
        });
      }

      case 'location-page': {
        const city = typeof body.city === 'string' ? body.city.trim() : '';
        const keyword = typeof body.keyword === 'string' ? body.keyword.trim() : '';
        if (!city || !keyword) {
          return Response.json(
            { ok: false, error: 'Location page checker needs both a city and a keyword/service.' },
            { status: 400 },
          );
        }
        const { error, page } = await fetchAndAnalyze(target);
        if (error) return Response.json({ ok: false, error }, { status: 502 });
        const lower = (s) => String(s || '').toLowerCase();
        const cityL = lower(city);
        const keywordL = lower(keyword);
        const titleMeta = lower(`${page.title} ${page.metaDescription}`);
        const headings = lower([...page.h1, ...page.h2].join(' '));
        const text = lower(page.textSample);
        const slug = cityL.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
        const cityLinks = (page.links.internal || []).filter((l) => lower(l).includes(slug));
        const checks = [
          check(`City "${city}" in title/meta`, titleMeta.includes(cityL),
            titleMeta.includes(cityL) ? 'City found in title/meta description.' : 'City missing from title/meta description.',
            `Use a title like "${keyword} in ${city} | Business Name".`),
          check(`Keyword "${keyword}" in title/meta`, titleMeta.includes(keywordL),
            titleMeta.includes(keywordL) ? 'Keyword found in title/meta description.' : 'Keyword missing from title/meta description.',
            'Put the exact service keyword in the title and meta description.'),
          check('City + keyword in headings', headings.includes(cityL) && headings.includes(keywordL),
            `H1: ${page.h1[0] || '(none)'}`,
            `H1 should read like "${keyword} in ${city}" with H2s for services/areas/FAQs.`),
          check('City mentioned in body content', text.includes(cityL),
            text.includes(cityL) ? 'City appears in the page copy.' : 'City not found in the first part of the page copy.',
            'Write unique local copy: neighbourhoods, landmarks, local jobs/reviews — not copied boilerplate.'),
          check('Keyword mentioned in body content', text.includes(keywordL),
            text.includes(keywordL) ? 'Keyword appears in the page copy.' : 'Keyword not found in the page copy sample.',
            'Cover the service in depth: what is included, pricing factors, process, FAQs.'),
          check('Dedicated city URL', lower(page.url).includes(slug),
            lower(page.url).includes(slug) ? `URL contains "${slug}".` : `URL does not contain "${slug}".`,
            `Use a dedicated URL like /locations/${slug}/ or /${slug}-${keywordL.replace(/[^a-z0-9]+/g, '-')}/.`),
          check('Internal links to city pages', cityLinks.length > 0,
            cityLinks.length ? `${cityLinks.length} internal link(s) contain "${slug}".` : 'No internal links to city pages found on this page.',
            'Link location pages from the homepage, menu, footer and related service pages.'),
          check('LocalBusiness schema', page.hasLocalBusinessSchema,
            page.hasLocalBusinessSchema ? 'LocalBusiness schema found.' : 'No LocalBusiness schema on this page.',
            'Add LocalBusiness schema with areaServed including this city.'),
          check('Phone number visible', page.hasPhoneHint,
            page.hasPhoneHint ? `Phone found: ${(page.phones || [])[0] || 'tel: link'}` : 'No phone number found.',
            'Show a tappable phone number in the header and near calls to action.'),
          check('Address / postal hint', page.hasAddressHint,
            page.hasAddressHint ? 'Address/postal pattern found.' : 'No address or postal code found.',
            'Show NAP address or at least city + ZIPs served.'),
          check('Google Maps embed', page.hasMapsEmbed,
            page.hasMapsEmbed ? 'Maps embed found.' : 'No Maps embed on this page.',
            'Embed the GBP map for this location.'),
          check('Substantial unique content (500+ words)', page.wordCount >= 500,
            `Page has ${page.wordCount} words.`,
            'Aim for 500+ unique words per location page; thin doorway pages can be filtered by Google.'),
        ];
        const passed = checks.filter((c) => c.status === 'pass').length;
        return Response.json({
          ok: true,
          result: {
            tool, url: page.url, status: page.status, city, keyword,
            title: page.title, h1: page.h1, wordCount: page.wordCount,
            score: Math.round((passed / checks.length) * 100),
            checks,
          },
        });
      }

      case 'local-audit': {
        const business = (body && typeof body.business === 'object' && body.business) || {};
        const crawl = await crawlSite(target, { limit: 15, deadlineMs: 40000 });
        const local = analyzeLocalSeo(business, crawl);
        return Response.json({ ok: true, result: {
          ...local,
          crawlSummary: { pagesCrawled: crawl.crawledCount, startUrl: crawl.startUrl,
            finalUrl: crawl.finalUrl, robotsFound: !!(crawl.robots && crawl.robots.found),
            sitemapFound: !!(crawl.sitemap && crawl.sitemap.found),
            brokenLinks: (crawl.brokenLinks || []).length },
        } });
      }
      default:
        return Response.json({ ok: false, error: 'Unknown tool.' }, { status: 400 });
    }
  } catch (err) {
    return Response.json(
      { ok: false, error: `Tool failed: ${(err && err.message) || 'unexpected error'}` },
      { status: 502 },
    );
  }
}
