// SSRF-safe page fetcher + same-host BFS crawler with robots.txt respect,
// sitemap detection and broken-link checking. Plain JS, cheerio parsing.
import * as cheerio from 'cheerio';
import { validatePublicUrl } from './ssrf.js';

export const BOT_UA = 'LocalSEOToolkitBot/1.0 (+https://localseotoolkit.app/bot)';
const MAX_HTML_BYTES = 2 * 1024 * 1024; // ~2MB cap per page
const MAX_REDIRECTS = 5;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function normalizeHost(hostname) {
  return String(hostname || '').toLowerCase().replace(/^www\./, '');
}

function sameHost(a, b) {
  try {
    return normalizeHost(new URL(a).hostname) === normalizeHost(new URL(b).hostname);
  } catch {
    return false;
  }
}

// Dedupe key: drop hash, drop trailing slash (except root), lowercase host.
export function urlKey(raw) {
  try {
    const u = new URL(raw);
    u.hash = '';
    let path = u.pathname;
    if (path.length > 1 && path.endsWith('/')) path = path.slice(0, -1);
    return `${u.protocol}//${u.hostname.toLowerCase()}${u.port ? `:${u.port}` : ''}${path}${u.search}`;
  } catch {
    return String(raw);
  }
}

async function readBodyCapped(response, maxBytes) {
  if (!response.body || typeof response.body.getReader !== 'function') {
    const buf = Buffer.from(await response.arrayBuffer());
    return buf.subarray(0, maxBytes).toString('utf8');
  }
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > maxBytes) {
          chunks.push(value.subarray(0, value.byteLength - (total - maxBytes)));
          try { await reader.cancel(); } catch { /* ignore */ }
          break;
        }
        chunks.push(value);
      }
    }
  } catch {
    // Partial body is still usable for analysis.
  }
  return Buffer.concat(chunks.map((c) => Buffer.from(c))).toString('utf8');
}

/**
 * Fetch one URL with manual redirect handling. Every hop (including the
 * first) is re-validated with validatePublicUrl so redirects cannot be
 * used to reach private addresses.
 * Never throws: failures come back as { status: 0, error }.
 */
export async function fetchPage(url, { timeoutMs = 10000, method = 'GET', maxBytes = MAX_HTML_BYTES } = {}) {
  const started = Date.now();
  const redirectChain = [];
  let current = String(url || '');
  let lastStatus = 0;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const validation = await validatePublicUrl(current);
    if (!validation.ok) {
      return {
        url: current, status: 0, redirectChain, headers: {}, html: '', text: '',
        contentType: '', responseTimeMs: Date.now() - started,
        error: validation.error || 'URL blocked by SSRF protection.',
      };
    }
    current = validation.url.toString();

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let response;
    try {
      response = await fetch(current, {
        method,
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': BOT_UA,
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
        },
      });
    } catch (err) {
      clearTimeout(timer);
      const timedOut = err && (err.name === 'AbortError' || err.name === 'TimeoutError');
      return {
        url: current, status: 0, redirectChain, headers: {}, html: '', text: '',
        contentType: '', responseTimeMs: Date.now() - started,
        error: timedOut
          ? `Request timed out after ${Math.round(timeoutMs / 1000)}s.`
          : `Could not fetch the page (${(err && err.cause && err.cause.code) || (err && err.message) || 'network error'}).`,
      };
    }
    clearTimeout(timer);
    lastStatus = response.status;

    const headers = {};
    try {
      response.headers.forEach((value, key) => { headers[key.toLowerCase()] = value; });
    } catch { /* headers stay empty */ }
    const contentType = (headers['content-type'] || '').toLowerCase();

    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = headers.location;
      // Drain/cancel body so the connection can be reused.
      try { if (response.body) await response.body.cancel(); } catch { /* ignore */ }
      if (!location) {
        return {
          url: current, status: response.status, redirectChain, headers, html: '', text: '',
          contentType, responseTimeMs: Date.now() - started,
          error: 'Redirect response had no Location header.',
        };
      }
      if (hop === MAX_REDIRECTS) {
        return {
          url: current, status: response.status, redirectChain, headers, html: '', text: '',
          contentType, responseTimeMs: Date.now() - started,
          error: `Too many redirects (more than ${MAX_REDIRECTS}).`,
        };
      }
      let next;
      try {
        next = new URL(location, current).toString();
      } catch {
        return {
          url: current, status: response.status, redirectChain, headers, html: '', text: '',
          contentType, responseTimeMs: Date.now() - started,
          error: 'Redirect Location header was not a valid URL.',
        };
      }
      redirectChain.push(current);
      current = next;
      continue;
    }

    let html = '';
    let text = '';
    if (method !== 'HEAD') {
      try {
        html = await readBodyCapped(response, maxBytes);
      } catch {
        html = '';
      }
      if (html && (contentType.includes('html') || contentType === '')) {
        try {
          const $ = cheerio.load(html);
          $('script, style, noscript, svg').remove();
          text = $('body').text().replace(/\s+/g, ' ').trim();
        } catch {
          text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        }
      } else {
        text = html;
      }
    } else {
      try { if (response.body) await response.body.cancel(); } catch { /* ignore */ }
    }

    return {
      url: current, status: response.status, redirectChain, headers,
      html, text, contentType, responseTimeMs: Date.now() - started, error: null,
    };
  }

  return {
    url: current, status: lastStatus, redirectChain, headers: {}, html: '', text: '',
    contentType: '', responseTimeMs: Date.now() - started, error: 'Too many redirects.',
  };
}

// ---------------------------------------------------------------- robots.txt

export function parseRobots(content) {
  const sitemaps = [];
  const groups = []; // [{ agents: [], rules: [{type:'allow'|'disallow', path}] }]
  let current = null;
  let lastWasAgent = false;
  for (const rawLine of String(content || '').split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!line) continue;
    const idx = line.indexOf(':');
    if (idx === -1) continue;
    const field = line.slice(0, idx).trim().toLowerCase();
    const value = line.slice(idx + 1).trim();
    if (field === 'sitemap') {
      if (value) sitemaps.push(value);
    } else if (field === 'user-agent') {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
    } else if ((field === 'disallow' || field === 'allow') && current) {
      current.rules.push({ type: field, path: value });
      lastWasAgent = false;
    } else {
      lastWasAgent = false;
    }
  }
  // Rules that apply to us: our own UA group wins, otherwise the * group.
  const ours = groups.filter((g) => g.agents.some((a) => a && 'localseotoolkitbot'.includes(a.replace(/\*/g, '')) && a !== '*'));
  const star = groups.filter((g) => g.agents.includes('*'));
  const applicable = (ours.length ? ours : star).flatMap((g) => g.rules);
  return { sitemaps, rules: applicable, groups };
}

export function isDisallowed(rules, pathWithQuery) {
  let best = null; // { type, length }
  for (const rule of rules || []) {
    if (!rule.path) continue; // empty Disallow = allow all
    // Simple prefix match; treat a trailing * / $ loosely.
    const pattern = rule.path.replace(/\*$/, '').replace(/\$$/, '');
    if (pathWithQuery.startsWith(pattern)) {
      if (!best || pattern.length > best.length) best = { type: rule.type, length: pattern.length };
    }
  }
  return best ? best.type === 'disallow' : false;
}

export async function getRobotsInfo(origin) {
  const robotsUrl = `${origin}/robots.txt`;
  const res = await fetchPage(robotsUrl, { timeoutMs: 6000, maxBytes: 512 * 1024 });
  const found = res.status === 200 && typeof res.text === 'string' && res.text.length > 0
    && !/^\s*</.test(res.text); // an HTML 404 page is not a robots.txt
  if (!found) {
    return {
      found: false, url: robotsUrl, status: res.status || 0, content: '',
      disallowedCount: 0, rules: [], sitemaps: [], error: res.error || null,
    };
  }
  const parsed = parseRobots(res.text);
  return {
    found: true,
    url: res.url,
    status: res.status,
    content: res.text.slice(0, 2000),
    disallowedCount: parsed.rules.filter((r) => r.type === 'disallow' && r.path).length,
    rules: parsed.rules,
    sitemaps: parsed.sitemaps,
    error: null,
  };
}

// ------------------------------------------------------------------- sitemap

async function fetchSitemapLocs(sitemapUrl) {
  const res = await fetchPage(sitemapUrl, { timeoutMs: 6000, maxBytes: MAX_HTML_BYTES });
  const body = res.html || res.text || '';
  const locs = [...body.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => m[1].trim());
  return { res, locs, isIndex: /<sitemapindex/i.test(body) };
}

export async function getSitemapInfo(origin, robots) {
  const candidates = [];
  for (const s of (robots && robots.sitemaps) || []) candidates.push(s);
  candidates.push(`${origin}/sitemap.xml`);
  const unique = [...new Set(candidates)].slice(0, 4);
  let lastStatus = 0;
  let lastUrl = unique[unique.length - 1] || `${origin}/sitemap.xml`;

  for (const candidate of unique) {
    lastUrl = candidate;
    try {
      const { res, locs, isIndex } = await fetchSitemapLocs(candidate);
      lastStatus = res.status || 0;
      if (res.status === 200 && locs.length > 0) {
        let urlCount = locs.length;
        if (isIndex) {
          // Count URLs inside up to 5 child sitemaps (in parallel).
          const childResults = await Promise.all(
            locs.slice(0, 5).map((child) => fetchSitemapLocs(child).catch(() => null)),
          );
          let counted = 0;
          let anyChild = false;
          for (const childRes of childResults) {
            if (childRes && childRes.res.status === 200) {
              counted += childRes.locs.length;
              anyChild = true;
            }
          }
          if (anyChild) urlCount = counted;
        }
        return { found: true, url: res.url, status: res.status, urlCount, isIndex };
      }
    } catch {
      // try next candidate
    }
  }
  return { found: false, url: lastUrl, status: lastStatus, urlCount: 0, isIndex: false };
}

// ------------------------------------------------------------- page analysis

const LOCAL_BUSINESS_TYPES = new Set([
  'localbusiness', 'dentist', 'plumber', 'electrician', 'hvacbusiness', 'roofingcontractor',
  'generalcontractor', 'attorney', 'legalservice', 'physician', 'medicalbusiness', 'restaurant',
  'foodestablishment', 'store', 'automotivedealer', 'autorepair', 'beautysalon', 'hairsalon',
  'realestateagent', 'locksmith', 'movingcompany', 'pestcontrol', 'cleaningservice',
  'landscapingbusiness', 'homeandconstructionbusiness', 'professionalservice', 'financialservice',
  'insuranceagency', 'travelagency', 'lodgingbusiness', 'hotel', 'veterinarycare', 'childcare',
  'preschool', 'daycare', 'optician', 'pharmacy', 'florist', 'bakery', 'cafeorcoffeeshop',
  'barorpub', 'nightclub', 'gym', 'healthclub', 'drycleaningorlaundry', 'selfstorage',
]);

function collectSchemaTypes(node, out, depth = 0) {
  if (!node || depth > 6) return;
  if (Array.isArray(node)) {
    node.forEach((item) => collectSchemaTypes(item, out, depth + 1));
    return;
  }
  if (typeof node === 'object') {
    const type = node['@type'];
    if (typeof type === 'string') out.push(type);
    if (Array.isArray(type)) type.forEach((t) => { if (typeof t === 'string') out.push(t); });
    Object.values(node).forEach((v) => {
      if (v && typeof v === 'object') collectSchemaTypes(v, out, depth + 1);
    });
  }
}

const PHONE_RE = /(?:\+?1[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]\d{3}[\s.-]\d{4}\b|\+\d{1,3}[\s.-]\d{3,5}[\s.-]\d{4,}\b/g;
const ZIP_RE = /\b\d{5}(?:-\d{4})?\b/g;
const UK_POSTCODE_RE = /\b[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}\b/i;
const STREET_RE = /\b\d{1,6}\s+[A-Za-z0-9.'-]+(?:\s+[A-Za-z0-9.'-]+){0,3}\s+(?:Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Drive|Dr|Lane|Ln|Court|Ct|Place|Pl|Highway|Hwy|Parkway|Pkwy)\b/i;
const HOURS_RE = /\b(?:opening\s+hours|business\s+hours|hours\s*:|open\s+(?:mon|tue|wed|thu|fri|sat|sun|daily|24))|(?:mon|tue|wed|thu|fri|sat|sun)(?:day)?\s*(?:-|–|to|through)\s*(?:mon|tue|wed|thu|fri|sat|sun)(?:day)?[^.]{0,40}\d{1,2}(?::\d{2})?\s*(?:am|pm)/i;

/** Turn a fetchPage() result into a pageAnalysis object. */
export function analyzePage(fetched) {
  const url = fetched.url;
  let parsedUrl = null;
  try { parsedUrl = new URL(url); } catch { /* keep null */ }
  const html = fetched.html || '';
  const $ = cheerio.load(html || '<html><body></body></html>');

  const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const metaContent = (selector) => {
    const el = $(selector).first();
    return el.length ? clean(el.attr('content')) : '';
  };

  const title = clean($('title').first().text());
  const metaDescription = metaContent('meta[name="description" i]');
  const h1 = $('h1').map((_, el) => clean($(el).text())).get().filter(Boolean);
  const h2 = $('h2').map((_, el) => clean($(el).text())).get().filter(Boolean);
  const h3 = $('h3').map((_, el) => clean($(el).text())).get().filter(Boolean);
  const canonicalRaw = $('link[rel="canonical" i]').first().attr('href') || '';
  let canonical = '';
  if (canonicalRaw) {
    try { canonical = new URL(canonicalRaw, url).toString(); } catch { canonical = canonicalRaw; }
  }
  const robotsMeta = metaContent('meta[name="robots" i]');
  const viewport = metaContent('meta[name="viewport" i]');
  const lang = clean($('html').first().attr('lang') || '');

  const og = {
    title: metaContent('meta[property="og:title" i]'),
    description: metaContent('meta[property="og:description" i]'),
    image: metaContent('meta[property="og:image" i]'),
    type: metaContent('meta[property="og:type" i]'),
  };
  const twitterCard = metaContent('meta[name="twitter:card" i]');

  // Structured data (JSON-LD @type values, incl. @graph nesting).
  const schemaTypes = [];
  let hasOpeningHoursSchema = false;
  $('script[type="application/ld+json" i]').each((_, el) => {
    const raw = $(el).text();
    if (/openingHours/i.test(raw)) hasOpeningHoursSchema = true;
    try {
      collectSchemaTypes(JSON.parse(raw), schemaTypes);
    } catch {
      // Malformed JSON-LD: still note a @type if one is visible.
      const m = raw.match(/"@type"\s*:\s*"([^"]+)"/g) || [];
      m.forEach((hit) => {
        const t = hit.match(/"@type"\s*:\s*"([^"]+)"/);
        if (t) schemaTypes.push(t[1]);
      });
    }
  });
  const structuredData = [...new Set(schemaTypes)];
  const hasLocalBusinessSchema = structuredData.some(
    (t) => LOCAL_BUSINESS_TYPES.has(String(t).toLowerCase()),
  );

  // Images
  const imageItems = [];
  const missingAlt = [];
  let emptyAlt = 0;
  $('img').each((_, el) => {
    const srcRaw = $(el).attr('src') || $(el).attr('data-src') || '';
    let src = srcRaw;
    try { if (srcRaw) src = new URL(srcRaw, url).toString(); } catch { /* keep raw */ }
    const altAttr = $(el).attr('alt');
    if (altAttr === undefined) {
      if (src) missingAlt.push(src);
    } else if (clean(altAttr) === '') {
      emptyAlt += 1;
    }
    if (imageItems.length < 100) {
      imageItems.push({ src, alt: altAttr === undefined ? null : altAttr });
    }
  });
  const imageTotal = $('img').length;

  // Links
  const internal = [];
  const external = [];
  const seenInternal = new Set();
  const seenExternal = new Set();
  $('a[href]').each((_, el) => {
    const href = ($(el).attr('href') || '').trim();
    if (!href || href.startsWith('#') || /^(mailto|tel|sms|javascript|data):/i.test(href)) return;
    let abs;
    try {
      const u = new URL(href, url);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return;
      u.hash = '';
      abs = u.toString();
    } catch {
      return;
    }
    const key = urlKey(abs);
    if (sameHost(abs, url)) {
      if (!seenInternal.has(key)) { seenInternal.add(key); internal.push(abs); }
    } else if (!seenExternal.has(key)) {
      seenExternal.add(key);
      external.push(abs);
    }
  });

  // Body text
  $('script, style, noscript, svg').remove();
  const bodyText = clean($('body').text());
  const wordCount = bodyText ? bodyText.split(/\s+/).filter(Boolean).length : 0;

  const phones = [...new Set((bodyText.match(PHONE_RE) || []).map((p) => p.trim()))].slice(0, 10);
  const postalCodes = [...new Set(bodyText.match(ZIP_RE) || [])].slice(0, 10);
  const hasAddressTag = $('address').filter((_, el) => clean($(el).text()).length > 5).length > 0;
  const hasAddressHint = hasAddressTag || STREET_RE.test(bodyText)
    || (postalCodes.length > 0 && STREET_RE.test(bodyText))
    || UK_POSTCODE_RE.test(bodyText);
  const hasPhoneHint = phones.length > 0 || $('a[href^="tel:" i]').length > 0;
  let hasMapsEmbed = false;
  $('iframe[src]').each((_, el) => {
    const src = ($(el).attr('src') || '').toLowerCase();
    if (src.includes('google.com/maps') || src.includes('maps.google') || src.includes('maps.googleapis')) {
      hasMapsEmbed = true;
    }
  });
  const hasOpeningHoursHint = hasOpeningHoursSchema || HOURS_RE.test(bodyText);

  const pathname = parsedUrl ? parsedUrl.pathname : '/';
  const urlDepth = pathname.split('/').filter(Boolean).length;

  return {
    url,
    status: fetched.status,
    redirectChain: fetched.redirectChain || [],
    title,
    titleLength: title.length,
    metaDescription,
    metaDescriptionLength: metaDescription.length,
    h1,
    h2,
    h3,
    h3Count: h3.length,
    canonical,
    robotsMeta,
    viewport,
    lang,
    og,
    twitterCard,
    structuredData,
    images: { total: imageTotal, missingAlt: missingAlt.slice(0, 50), emptyAlt, items: imageItems },
    links: {
      internal: internal.slice(0, 300),
      external: external.slice(0, 300),
      internalCount: internal.length,
      externalCount: external.length,
    },
    wordCount,
    textSample: bodyText.slice(0, 2000),
    phones,
    postalCodes,
    hasLocalBusinessSchema,
    hasAddressHint,
    hasPhoneHint,
    hasMapsEmbed,
    hasOpeningHoursHint,
    https: parsedUrl ? parsedUrl.protocol === 'https:' : false,
    urlDepth,
    urlLength: url.length,
    hasUnderscores: pathname.includes('_'),
    responseTimeMs: fetched.responseTimeMs || 0,
    contentType: fetched.contentType || '',
    error: fetched.error || null,
  };
}

// --------------------------------------------------------------------- crawl

const SKIP_EXTENSIONS = /\.(pdf|jpe?g|png|gif|svg|webp|avif|ico|css|js|mjs|json|xml|zip|rar|gz|mp4|mp3|wav|avi|mov|woff2?|ttf|eot|docx?|xlsx?|pptx?)(\?.*)?$/i;

function isProbablyHtmlUrl(raw) {
  try {
    const u = new URL(raw);
    return !SKIP_EXTENSIONS.test(u.pathname);
  } catch {
    return false;
  }
}

async function checkLinkStatus(targetUrl) {
  let res = await fetchPage(targetUrl, { timeoutMs: 5000, method: 'HEAD' });
  // Some servers reject/block HEAD; confirm with GET before calling it broken.
  // (No retry on timeout/DNS failure — a second request rarely helps and
  // would double the time spent on dead hosts.)
  if ([403, 405, 501].includes(res.status)) {
    res = await fetchPage(targetUrl, { timeoutMs: 4000, method: 'GET', maxBytes: 64 * 1024 });
  }
  return res;
}

async function runPool(items, concurrency, worker, deadlineAt = Infinity) {
  let index = 0;
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (index < items.length) {
      if (Date.now() > deadlineAt) return; // out of time budget; stop starting new checks
      const item = items[index];
      index += 1;
      await worker(item);
      await sleep(10);
    }
  });
  await Promise.all(runners);
}

/**
 * BFS same-host crawl. Respects robots.txt Disallow rules for * / our UA.
 * Returns pages (pageAnalysis[]), broken links, robots + sitemap info.
 */
export async function crawlSite(startUrl, { limit = 50, deadlineMs = 45000 } = {}) {
  const deadlineAt = Date.now() + deadlineMs;
  const pageLimit = Math.max(1, Math.min(100, Number(limit) || 50));
  const errors = [];
  const validation = await validatePublicUrl(startUrl);
  if (!validation.ok) {
    return {
      startUrl: String(startUrl || ''), finalUrl: '', robots: { found: false, disallowedCount: 0, content: '' },
      sitemap: { found: false, url: '', status: 0, urlCount: 0 },
      pages: [], brokenLinks: [], crawledCount: 0, errors: [validation.error],
    };
  }
  const start = validation.url.toString();
  const origin = validation.url.origin;

  const robots = await getRobotsInfo(origin);
  const sitemap = await getSitemapInfo(origin, robots);

  const pages = [];
  const queue = [start];
  const queued = new Set([urlKey(start)]);
  const visited = new Set();
  const referrer = new Map(); // urlKey -> { url, fromPage }
  let finalUrl = start;
  let allowedHost = normalizeHost(validation.url.hostname);

  while (queue.length > 0 && pages.length < pageLimit && Date.now() < deadlineAt) {
    const batch = [];
    while (queue.length > 0 && batch.length < 4 && pages.length + batch.length < pageLimit) {
      const next = queue.shift();
      const key = urlKey(next);
      if (visited.has(key)) continue;
      // robots.txt check (never block the explicitly requested start page).
      if (pages.length > 0 || batch.length > 0 || next !== start) {
        try {
          const u = new URL(next);
          if (isDisallowed(robots.rules, `${u.pathname}${u.search}`)) continue;
        } catch { continue; }
      }
      visited.add(key);
      batch.push(next);
    }
    if (batch.length === 0) break;

    const results = await Promise.all(batch.map(async (target) => {
      const remaining = deadlineAt - Date.now();
      const fetched = await fetchPage(target, { timeoutMs: Math.max(2000, Math.min(10000, remaining)) });
      return { target, fetched };
    }));

    for (const { target, fetched } of results) {
      if (pages.length === 0 && target === start) {
        finalUrl = fetched.url || start;
        try { allowedHost = normalizeHost(new URL(finalUrl).hostname); } catch { /* keep */ }
      }
      if (fetched.error && fetched.status === 0) {
        errors.push(`${target}: ${fetched.error}`);
        pages.push(analyzePage(fetched));
        continue;
      }
      const isHtml = !fetched.contentType
        || fetched.contentType.includes('text/html')
        || fetched.contentType.includes('application/xhtml');
      if (!isHtml && fetched.status === 200) {
        errors.push(`${target}: skipped non-HTML content (${fetched.contentType}).`);
        continue;
      }
      const analysis = analyzePage(fetched);
      pages.push(analysis);
      // The final URL may differ (redirect); mark it visited too.
      visited.add(urlKey(analysis.url));

      for (const link of analysis.links.internal) {
        const key = urlKey(link);
        if (!referrer.has(key)) referrer.set(key, { url: link, fromPage: analysis.url });
        if (visited.has(key) || queued.has(key)) continue;
        if (!isProbablyHtmlUrl(link)) continue;
        try {
          if (normalizeHost(new URL(link).hostname) !== allowedHost
            && normalizeHost(new URL(link).hostname) !== normalizeHost(validation.url.hostname)) continue;
        } catch { continue; }
        queued.add(key);
        queue.push(link);
      }
      for (const link of analysis.links.external) {
        const key = urlKey(link);
        if (!referrer.has(key)) referrer.set(key, { url: link, fromPage: analysis.url });
      }
    }
    if (queue.length > 0 && pages.length < pageLimit) await sleep(100);
  }

  // ---------------------------------------------------------- broken links
  const brokenLinks = [];
  const brokenSeen = new Set();
  const addBroken = (url, status, fromPage, type) => {
    const key = urlKey(url);
    if (brokenSeen.has(key)) return;
    brokenSeen.add(key);
    brokenLinks.push({ url, status, fromPage, type });
  };

  const crawledKeys = new Set();
  for (const page of pages) {
    crawledKeys.add(urlKey(page.url));
    if (page.status >= 400 || page.status === 0) {
      const ref = referrer.get(urlKey(page.url));
      addBroken(page.url, page.status, ref ? ref.fromPage : start, 'internal');
    }
  }

  // Internal links we discovered but did not crawl (limit / queue leftovers):
  // verify up to 40 so broken internal links are still reported honestly.
  const uncheckedInternal = [];
  const uncheckedExternal = [];
  for (const [key, ref] of referrer.entries()) {
    if (crawledKeys.has(key) || brokenSeen.has(key)) continue;
    if (sameHost(ref.url, finalUrl) || sameHost(ref.url, start)) {
      if (!isProbablyHtmlUrl(ref.url)) continue;
      try {
        const u = new URL(ref.url);
        if (isDisallowed(robots.rules, `${u.pathname}${u.search}`)) continue;
      } catch { continue; }
      uncheckedInternal.push(ref);
    } else {
      uncheckedExternal.push(ref);
    }
  }

  // Link checks share whatever is left of the crawl time budget so the
  // whole crawl stays inside the API route's maxDuration.
  await runPool(uncheckedInternal.slice(0, 40), 8, async (ref) => {
    const res = await checkLinkStatus(ref.url);
    if (res.status >= 400 || res.status === 0) addBroken(ref.url, res.status, ref.fromPage, 'internal');
  }, deadlineAt);
  await runPool(uncheckedExternal.slice(0, 60), 8, async (ref) => {
    const res = await checkLinkStatus(ref.url);
    if (res.status >= 400 || res.status === 0) addBroken(ref.url, res.status, ref.fromPage, 'external');
  }, deadlineAt);

  return {
    startUrl: start,
    finalUrl,
    robots: {
      found: robots.found,
      url: robots.url,
      status: robots.status,
      disallowedCount: robots.disallowedCount,
      content: robots.content,
      sitemaps: robots.sitemaps,
    },
    sitemap,
    pages,
    brokenLinks,
    crawledCount: pages.length,
    errors,
  };
}
