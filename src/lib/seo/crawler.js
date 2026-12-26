// SSRF-safe page fetcher + same-host BFS crawler with robots.txt respect,
// sitemap detection and broken-link checking. Plain JS, cheerio parsing.
import * as cheerio from 'cheerio';
import { createHash } from 'node:crypto';
import tls from 'node:tls';
import { validatePublicUrl } from './ssrf.js';
import { classifyUncheckedReason, BLOCKED_STATUSES } from '../reporting-exports.mjs';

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

// Duplicate-URL normalization (dedupe key). Two URLs are treated as the
// SAME page when they differ only by:
//   - scheme (http vs https)          - www vs non-www host
//   - host letter case                - default port (80/443, dropped by URL)
//   - fragment (#section)             - trailing slash (/page/ == /page)
//   - /index.html|htm|php suffix      - tracking query params (utm_*,
//     gclid, fbclid, msclkid, mc_cid, mc_eid)
// Remaining query params are sorted so ?a=1&b=2 == ?b=2&a=1.
// Path letter-case is preserved (paths can be case-sensitive on servers).
const TRACKING_PARAMS = /^(utm_|gclid$|fbclid$|msclkid$|mc_cid$|mc_eid$|_ga$|yclid$)/i;
export function urlKey(raw) {
  try {
    const u = new URL(raw);
    let path = u.pathname.replace(/\/index\.(html?|php)$/i, '/');
    if (path.length > 1 && path.endsWith('/')) path = path.slice(0, -1);
    const params = [...u.searchParams.entries()]
      .filter(([k]) => !TRACKING_PARAMS.test(k))
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    const qs = params.length ? `?${new URLSearchParams(params).toString()}` : '';
    const port = u.port ? `:${u.port}` : '';
    return `//${normalizeHost(u.hostname)}${port}${path}${qs}`;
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
export async function fetchPage(url, { timeoutMs = 10000, method = 'GET', maxBytes = MAX_HTML_BYTES, allowPrivateForTests = false } = {}) {
  const started = Date.now();
  const redirectChain = [];
  const redirectHops = []; // [{url, status, location}]
  const seenKeys = new Set();
  let current = String(url || '');
  let lastStatus = 0;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const validation = allowPrivateForTests
      ? { ok: true, url: new URL(current), error: null }
      : await validatePublicUrl(current);
    if (!validation.ok) {
      return {
        url: current, status: 0, redirectChain, redirectHops, redirectLoop: false, headers: {}, html: '', text: '',
        contentType: '', responseTimeMs: Date.now() - started,
        error: validation.error || 'URL blocked by SSRF protection.', errorCode: 'BLOCKED_SSRF',
      };
    }
    current = validation.url.toString();
    const currentKey = urlKey(current);
    if (seenKeys.has(currentKey)) {
      return {
        url: current, status: lastStatus, redirectChain, redirectHops, redirectLoop: true,
        headers: {}, html: '', text: '', contentType: '',
        responseTimeMs: Date.now() - started,
        error: `Redirect loop detected: ${current} was already visited in this chain (${[...redirectChain, current].join(' -> ')}).`,
      };
    }
    seenKeys.add(currentKey);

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
        url: current, status: 0, redirectChain, redirectHops, redirectLoop: false, headers: {}, html: '', text: '',
        contentType: '', responseTimeMs: Date.now() - started,
        errorCode: timedOut ? 'TIMEOUT' : ((err && err.cause && err.cause.code) || (err && err.code) || 'NETWORK_ERROR'),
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
          url: current, status: response.status, redirectChain, redirectHops, redirectLoop: false, headers, html: '', text: '',
          contentType, responseTimeMs: Date.now() - started,
          error: 'Redirect response had no Location header.',
        };
      }
      if (hop === MAX_REDIRECTS) {
        return {
          url: current, status: response.status, redirectChain, redirectHops, redirectLoop: false, headers, html: '', text: '',
          contentType, responseTimeMs: Date.now() - started,
          error: `Too many redirects (more than ${MAX_REDIRECTS}) — possible redirect loop or overly long chain.`, tooManyRedirects: true,
        };
      }
      let next;
      try {
        next = new URL(location, current).toString();
      } catch {
        return {
          url: current, status: response.status, redirectChain, redirectHops, redirectLoop: false, headers, html: '', text: '',
          contentType, responseTimeMs: Date.now() - started,
          error: 'Redirect Location header was not a valid URL.',
        };
      }
      redirectChain.push(current);
      redirectHops.push({ url: current, status: response.status, location: next });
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
      url: current, status: response.status, redirectChain, redirectHops, redirectLoop: false, headers,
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
    } else if (field === 'crawl-delay' && current) {
      current.crawlDelay = Number(value) || null;
      lastWasAgent = false;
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
  const applicableGroups = ours.length ? ours : star;
  const applicable = applicableGroups.flatMap((g) => g.rules);
  const crawlDelay = applicableGroups.map((g) => g.crawlDelay).find((v) => v != null) ?? null;
  return { sitemaps, rules: applicable, groups, crawlDelay };
}

export function isDisallowed(rules, pathWithQuery) {
  // RFC 9309 matching: * = any sequence, trailing $ = end anchor.
  // Longest matching pattern wins; Allow wins ties.
  let best = null;
  for (const rule of rules || []) {
    if (!rule.path) continue; // empty Disallow = allow all
    const pattern = rule.path;
    const anchored = pattern.endsWith('$');
    const body = anchored ? pattern.slice(0, -1) : pattern;
    const regex = new RegExp(
      `^${body.split('*').map((part) => part.replace(/[.*+?^${'{}'}()|[\]\\]/g, '\\$&')).join('.*')}${anchored ? '$' : ''}`,
    );
    if (regex.test(pathWithQuery)) {
      const length = body.replace(/\*/g, '').length;
      if (!best || length > best.length || (length === best.length && rule.type === 'allow')) {
        best = { type: rule.type, length };
      }
    }
  }
  return best ? best.type === 'disallow' : false;
}

export async function getRobotsInfo(origin, allowPrivateForTests = false) {
  const robotsUrl = `${origin}/robots.txt`;
  const res = await fetchPage(robotsUrl, { timeoutMs: 6000, maxBytes: 512 * 1024, allowPrivateForTests });
  const found = res.status === 200 && typeof res.text === 'string' && res.text.length > 0
    && !/^\s*</.test(res.text); // an HTML 404 page is not a robots.txt
  if (!found) {
    return {
      found: false, url: robotsUrl, status: res.status || 0, content: '',
      disallowedCount: 0, rules: [], sitemaps: [], blocksAll: false, crawlDelay: null, error: res.error || null,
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
    blocksAll: isDisallowed(parsed.rules, '/'),
    crawlDelay: parsed.crawlDelay,
    error: null,
  };
}

// ------------------------------------------------------------------- sitemap

async function fetchSitemapLocs(sitemapUrl, allowPrivateForTests = false) {
  const res = await fetchPage(sitemapUrl, { timeoutMs: 6000, maxBytes: MAX_HTML_BYTES, allowPrivateForTests });
  const body = res.html || res.text || '';
  const locs = [...body.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => m[1].trim());
  const hasImageEntries = /<image:image[\s>]/i.test(body) || /xmlns:image/i.test(body);
  return { res, locs, isIndex: /<sitemapindex/i.test(body), isUrlset: /<urlset/i.test(body), hasImageEntries };
}

export async function getSitemapInfo(origin, robots, allowPrivateForTests = false) {
  const candidates = [];
  for (const s of (robots && robots.sitemaps) || []) candidates.push(s);
  candidates.push(`${origin}/sitemap.xml`);
  const unique = [...new Set(candidates)].slice(0, 4);
  let lastStatus = 0;
  let lastUrl = unique[unique.length - 1] || `${origin}/sitemap.xml`;

  for (const candidate of unique) {
    lastUrl = candidate;
    try {
      const { res, locs, isIndex, isUrlset, hasImageEntries } = await fetchSitemapLocs(candidate, allowPrivateForTests);
      lastStatus = res.status || 0;
      if (res.status === 200 && locs.length > 0) {
        let urlCount = locs.length;
        let urlCountIsPartial = false;
        let childCount = 0;
        let pageUrls = isIndex ? [] : locs.slice(0, 200);
        let imageSitemapPresent = Boolean(hasImageEntries) || /image/i.test(candidate);
        let imageSitemapUrl = imageSitemapPresent ? candidate : '';
        if (isIndex) {
          childCount = locs.length;
          urlCountIsPartial = locs.length > 5;
          // Count URLs inside up to 5 child sitemaps (in parallel).
          const childResults = await Promise.all(
            locs.slice(0, 5).map((child) => fetchSitemapLocs(child, allowPrivateForTests).catch(() => null)),
          );
          let counted = 0;
          let anyChild = false;
          locs.slice(0, 5).forEach((child, i) => {
            const childRes = childResults[i];
            if (/image/i.test(child)) { imageSitemapPresent = true; imageSitemapUrl = child; }
            if (childRes && childRes.res.status === 200) {
              counted += childRes.locs.length;
              anyChild = true;
              if (childRes.hasImageEntries) { imageSitemapPresent = true; imageSitemapUrl = child; }
              if (!/image/i.test(child)) pageUrls.push(...childRes.locs.slice(0, 200));
            }
          });
          pageUrls = [...new Set(pageUrls)].slice(0, 200);
          if (anyChild) urlCount = counted;
        }
        return { found: true, url: res.url, status: res.status, urlCount, isIndex, validXml: Boolean(isIndex || isUrlset), urlCountIsPartial, childCount, sampleUrls: locs.slice(0, 20), urls: pageUrls, imageSitemapPresent, imageSitemapUrl };
      }
    } catch {
      // try next candidate
    }
  }
  return { found: false, url: lastUrl, status: lastStatus, urlCount: 0, isIndex: false, validXml: false, urlCountIsPartial: false, childCount: 0, sampleUrls: [], urls: [], imageSitemapPresent: false, imageSitemapUrl: '' };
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
  const canonicalCount = $('link[rel="canonical" i]').length;
  const canonicalRaw = $('link[rel="canonical" i]').first().attr('href') || '';
  let canonical = '';
  if (canonicalRaw) {
    try { canonical = new URL(canonicalRaw, url).toString(); } catch { canonical = canonicalRaw; }
  }
  const metaDescriptionCount = $('meta[name="description" i]').length;
  const authorMeta = metaContent('meta[name="author" i]');
  const publishedTime = metaContent('meta[property="article:published_time" i]');
  const modifiedTime = metaContent('meta[property="article:modified_time" i]');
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
  let invalidJsonLdCount = 0;
  const localBusinessFields = { name: false, address: false, telephone: false, openingHours: false, geo: false };
  const schemaDates = [];
  let hasAuthorSchema = false;
  const collectSchemaSignals = (node, depth = 0) => {
    if (!node || depth > 6) return;
    if (Array.isArray(node)) { node.forEach((n) => collectSchemaSignals(n, depth + 1)); return; }
    if (typeof node === 'object') {
      for (const k of ['datePublished', 'dateModified']) {
        if (typeof node[k] === 'string' && node[k]) schemaDates.push(node[k]);
      }
      if (node.author) {
        const authors = Array.isArray(node.author) ? node.author : [node.author];
        if (authors.some((a) => typeof a === 'string' ? a.trim() : (a && (a.name || String(a['@type'] || '').toLowerCase() === 'person')))) hasAuthorSchema = true;
      }
      Object.values(node).forEach((v) => { if (v && typeof v === 'object') collectSchemaSignals(v, depth + 1); });
    }
  };
  const collectLocalFields = (node, depth = 0) => {
    if (!node || depth > 6) return;
    if (Array.isArray(node)) { node.forEach((n) => collectLocalFields(n, depth + 1)); return; }
    if (typeof node === 'object') {
      const types = [].concat(node['@type'] || []).map((t) => String(t).toLowerCase());
      if (types.some((t) => LOCAL_BUSINESS_TYPES.has(t))) {
        if (node.name) localBusinessFields.name = true;
        if (node.address) localBusinessFields.address = true;
        if (node.telephone) localBusinessFields.telephone = true;
        if (node.openingHours || node.openingHoursSpecification) localBusinessFields.openingHours = true;
        if (node.geo) localBusinessFields.geo = true;
      }
      Object.values(node).forEach((v) => { if (v && typeof v === 'object') collectLocalFields(v, depth + 1); });
    }
  };
  $('script[type="application/ld+json" i]').each((_, el) => {
    const raw = $(el).text();
    if (/openingHours/i.test(raw)) hasOpeningHoursSchema = true;
    try {
      const parsed = JSON.parse(raw);
      collectSchemaTypes(parsed, schemaTypes);
      collectLocalFields(parsed);
      collectSchemaSignals(parsed);
    } catch {
      invalidJsonLdCount += 1;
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
  let modernFormatCount = 0; let rasterCount = 0; let lazyCount = 0;
  let dimensionsCount = 0; let genericFilenameCount = 0;
  const GENERIC_IMG = /^(img|image|photo|picture|pic|dsc|pxl|screenshot|untitled|download|file|wp-image|attachment)[-_ ]?\d*$/i;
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
    const pathname = (() => { try { return new URL(src).pathname; } catch { return srcRaw; } })();
    const ext = (pathname.match(/\.(webp|avif|jpe?g|png|gif|svg)(?:$|\?)/i) || [])[1]?.toLowerCase() || '';
    if (['webp', 'avif'].includes(ext)) modernFormatCount += 1;
    if (['webp', 'avif', 'jpg', 'jpeg', 'png', 'gif'].includes(ext)) rasterCount += 1;
    const loading = ($(el).attr('loading') || '').toLowerCase();
    if (loading === 'lazy') lazyCount += 1;
    const width = $(el).attr('width') || ''; const height = $(el).attr('height') || '';
    if (width && height) dimensionsCount += 1;
    const base = decodeURIComponent(pathname.split('/').pop() || '').replace(/\.[a-z0-9]+$/i, '');
    const genericFilename = GENERIC_IMG.test(base) || /^\d{4,}$/.test(base) || /^[a-f0-9]{16,}$/i.test(base);
    if (genericFilename) genericFilenameCount += 1;
    if (imageItems.length < 100) {
      imageItems.push({ src, alt: altAttr === undefined ? null : altAttr, loading, width, height, ext, genericFilename });
    }
  });
  const imageTotal = $('img').length;

  // Links
  const internal = [];
  const external = [];
  const rawLinkVariants = []; // every spelling seen, for duplicate-URL detection
  const seenInternal = new Set();
  const seenExternal = new Set();
  let anchorTotal = 0; let genericAnchorCount = 0;
  let nofollowCount = 0; let sponsoredCount = 0; let ugcCount = 0;
  const GENERIC_ANCHOR = /^(click here|here|read more|learn more|more|link|this|this page|go|visit|details|info|see more|view more|continue|next|previous|prev)$/i;
  $('a[href]').each((_, el) => {
    const rel = ($(el).attr('rel') || '').toLowerCase();
    if (/\bnofollow\b/.test(rel)) nofollowCount += 1;
    if (/\bsponsored\b/.test(rel)) sponsoredCount += 1;
    if (/\bugc\b/.test(rel)) ugcCount += 1;
    const anchorText = clean($(el).text());
    if (anchorText && GENERIC_ANCHOR.test(anchorText)) genericAnchorCount += 1;
    const href = ($(el).attr('href') || '').trim();
    if (!href || href.startsWith('#') || /^(mailto|tel|sms|javascript|data):/i.test(href)) return;
    let abs;
    try {
      const u = new URL(href, url);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return;
      anchorTotal += 1;
      u.hash = '';
      abs = u.toString();
    } catch {
      return;
    }
    const key = urlKey(abs);
    if (rawLinkVariants.length < 500) rawLinkVariants.push(abs);
    if (sameHost(abs, url)) {
      if (!seenInternal.has(key)) { seenInternal.add(key); internal.push(abs); }
    } else if (!seenExternal.has(key)) {
      seenExternal.add(key);
      external.push(abs);
    }
  });

  // Phase 1 signals (read before scripts are stripped).
  const analytics = {
    ga4: /\bG-[A-Z0-9]{6,}\b/.test(html) || /googletagmanager\.com\/gtag\/js/i.test(html),
    gtm: /\bGTM-[A-Z0-9]{4,}\b/.test(html) || /googletagmanager\.com\/gtm\.js/i.test(html),
  };
  const mixedContentUrls = [];
  if (parsedUrl && parsedUrl.protocol === 'https:') {
    $('img[src], script[src], link[href], iframe[src], source[src], video[src], audio[src]').each((_, el) => {
      const v = ($(el).attr('src') || $(el).attr('href') || '').trim();
      if (/^http:\/\//i.test(v) && mixedContentUrls.length < 20) mixedContentUrls.push(v);
    });
  }
  const questionHeadings = [...h2, ...h3].filter((t) => /\?\s*$/.test(t) || /^(how|what|why|when|where|who|which|can|do|does|is|are)\b/i.test(t));
  let directAnswerCount = 0;
  $('h2, h3').each((_, el) => {
    const t = clean($(el).text());
    if (!(/\?\s*$/.test(t) || /^(how|what|why|when|where|who|which|can|do|does|is|are)\b/i.test(t))) return;
    const para = clean($(el).nextAll('p').first().text());
    const words = para ? para.split(/\s+/).length : 0;
    if (words >= 10 && words <= 80) directAnswerCount += 1;
  });
  const hasFaqSection = [...h2, ...h3].some((t) => /faq|frequently asked/i.test(t))
    || structuredData.some((t) => String(t).toLowerCase() === 'faqpage');
  const hasAuthorByline = Boolean(authorMeta) || $('a[rel="author" i], [class*="author" i], [itemprop="author" i]').length > 0;

  // Body text
  $('script, style, noscript, svg').remove();
  const bodyText = clean($('body').text());
  const wordCount = bodyText ? bodyText.split(/\s+/).filter(Boolean).length : 0;
  const headingLevels = [];
  $('h1,h2,h3,h4,h5,h6').each((_, el) => {
    const level = Number(String(el.tagName || el.name || '').replace(/[^1-6]/g, ''));
    if (level >= 1 && level <= 6) headingLevels.push(level);
  });
  const skippedHeadingLevels = [];
  for (let i = 1; i < headingLevels.length; i += 1) {
    if (headingLevels[i] > headingLevels[i - 1] + 1) {
      skippedHeadingLevels.push(`H${headingLevels[i - 1]} -> H${headingLevels[i]}`);
    }
  }
  // Duplicate-content signal: hash of normalized body text (exact-match only).
  const bodyHash = bodyText.length >= 200
    ? createHash('sha256').update(bodyText.toLowerCase()).digest('hex').slice(0, 16)
    : '';

  const credentialSignals = [...new Set((bodyText.match(/\b(certified|licensed|insured|accredited|years of experience|years' experience|\d+\+? years|award[- ]winning|bbb accredited|master plumber|board[- ]certified)\b/gi) || []).map((x) => x.toLowerCase()))];
  const hasBylineText = /\b(by|written by|author:)\s+[A-Z][a-z]+\s+[A-Z][a-z]+\b/.test(bodyText.slice(0, 5000));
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
    redirectHops: fetched.redirectHops || [],
    redirectLoop: Boolean(fetched.redirectLoop),
    tooManyRedirects: Boolean(fetched.tooManyRedirects),
    title,
    titleLength: title.length,
    metaDescription,
    metaDescriptionLength: metaDescription.length,
    metaDescriptionCount,
    h1,
    h2,
    h3,
    h3Count: h3.length,
    canonical,
    canonicalCount,
    robotsMeta,
    xRobotsTag: (fetched.headers && fetched.headers['x-robots-tag']) || '',
    viewport,
    lang,
    og,
    twitterCard,
    structuredData,
    invalidJsonLdCount,
    localBusinessFields,
    images: {
      total: imageTotal, missingAlt: missingAlt.slice(0, 50), emptyAlt, items: imageItems,
      modernFormatCount, rasterCount, lazyCount, dimensionsCount, genericFilenameCount,
    },
    links: {
      internal: internal.slice(0, 300),
      external: external.slice(0, 300),
      internalCount: internal.length,
      externalCount: external.length,
      rawVariants: rawLinkVariants,
      anchorTotal, genericAnchorCount, nofollowCount, sponsoredCount, ugcCount,
    },
    analytics,
    mixedContentCount: mixedContentUrls.length,
    mixedContentUrls,
    questionHeadingCount: questionHeadings.length,
    questionHeadings: questionHeadings.slice(0, 20),
    directAnswerCount,
    hasFaqSection,
    authorSignals: {
      authorMeta: Boolean(authorMeta), byline: hasAuthorByline || hasBylineText,
      personSchema: structuredData.some((t) => String(t).toLowerCase() === 'person'),
      authorSchema: hasAuthorSchema,
    },
    freshnessDates: [...new Set([publishedTime, modifiedTime, ...schemaDates].filter(Boolean))].slice(0, 10),
    credentialSignals,
    wordCount,
    headingLevels: headingLevels.slice(0, 100),
    skippedHeadingLevels: [...new Set(skippedHeadingLevels)],
    bodyHash,
    textSample: bodyText.slice(0, 2000),
    textForSearch: bodyText.slice(0, 20000),
    phones,
    postalCodes,
    hasLocalBusinessSchema,
    hasAddressHint,
    hasPhoneHint,
    hasMapsEmbed,
    hasOpeningHoursHint,
    https: parsedUrl ? parsedUrl.protocol === 'https:' : false,
    urlDepth,
    crawlDepth: null,
    urlLength: url.length,
    hasUnderscores: pathname.includes('_'),
    hasUppercaseUrl: /[A-Z]/.test(pathname),
    queryParamCount: parsedUrl ? [...parsedUrl.searchParams.keys()].length : 0,
    responseTimeMs: fetched.responseTimeMs || 0,
    contentType: fetched.contentType || '',
    error: fetched.error || null,
    errorCode: fetched.errorCode || null,
  };
}

// ----------------------------------------------------------------------- SSL
/**
 * TLS certificate check for the audited host (SSRF-safe: host re-validated
 * with validatePublicUrl before connecting; only host:443, SNI set).
 * Never throws; timeouts/failures return checked:false (Not Tested).
 */
export async function checkSsl(hostname, { timeoutMs = 5000, allowPrivateForTests = false } = {}) {
  const host = String(hostname || '').toLowerCase().replace(/\.$/, '');
  if (!host) return { checked: false, valid: null, error: 'No hostname.' };
  if (!allowPrivateForTests) {
    const v = await validatePublicUrl(`https://${host}/`);
    if (!v.ok) return { checked: false, valid: null, error: v.error || 'Host blocked by SSRF protection.' };
  }
  return new Promise((resolve) => {
    let done = false;
    const finish = (r) => { if (!done) { done = true; try { socket.destroy(); } catch { /* ignore */ } resolve(r); } };
    const socket = tls.connect({ host, port: 443, servername: host, timeout: timeoutMs, rejectUnauthorized: false }, () => {
      try {
        const cert = socket.getPeerCertificate();
        const validTo = cert && cert.valid_to ? new Date(cert.valid_to) : null;
        const daysLeft = validTo && !Number.isNaN(validTo.getTime())
          ? Math.floor((validTo.getTime() - Date.now()) / 86400000) : null;
        finish({
          checked: true,
          valid: Boolean(socket.authorized) && (daysLeft === null || daysLeft >= 0),
          authorized: Boolean(socket.authorized),
          authorizationError: socket.authorizationError ? String(socket.authorizationError) : '',
          expiresAt: validTo && !Number.isNaN(validTo.getTime()) ? validTo.toISOString() : '',
          daysLeft,
          issuer: (cert && cert.issuer && (cert.issuer.O || cert.issuer.CN)) || '',
        });
      } catch (err) {
        finish({ checked: false, valid: null, error: `TLS check failed (${(err && err.message) || 'error'}).` });
      }
    });
    socket.on('timeout', () => finish({ checked: false, valid: null, error: `TLS check timed out after ${Math.round(timeoutMs / 1000)}s.` }));
    socket.on('error', (err) => finish({ checked: false, valid: null, error: `TLS connection failed (${(err && err.code) || (err && err.message) || 'network error'}).` }));
  });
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

async function checkLinkStatus(targetUrl, allowPrivateForTests = false) {
  let res = await fetchPage(targetUrl, { timeoutMs: 5000, method: 'HEAD', allowPrivateForTests });
  // Some servers reject/block HEAD; confirm with GET before calling it broken.
  // (No retry on timeout/DNS failure — a second request rarely helps and
  // would double the time spent on dead hosts.)
  if ([403, 405, 501, 0].includes(res.status)) {
    res = await fetchPage(targetUrl, { timeoutMs: 4000, method: 'GET', maxBytes: 64 * 1024, allowPrivateForTests });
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
export async function crawlSite(startUrl, { limit = 50, deadlineMs = 45000, allowPrivateForTests = false } = {}) {
  const deadlineAt = Date.now() + deadlineMs;
  const pageLimit = Math.max(1, Math.min(100, Number(limit) || 50));
  const errors = [];
  const validation = allowPrivateForTests
    ? { ok: true, url: new URL(startUrl), error: null }
    : await validatePublicUrl(startUrl);
  if (!validation.ok) {
    return {
      startUrl: String(startUrl || ''), finalUrl: '', robots: { found: false, disallowedCount: 0, content: '' },
      sitemap: { found: false, url: '', status: 0, urlCount: 0 },
      pages: [], brokenLinks: [], unverifiedLinks: [], crawledCount: 0, errors: [validation.error],
      crawlLimit: pageLimit, discoveredUrls: 0, queueRemaining: 0, queuedUrls: [],
      robotsBlocked: [], partial: false, partialReasons: [],
    };
  }
  const start = validation.url.toString();
  const origin = validation.url.origin;

  const robots = await getRobotsInfo(origin, allowPrivateForTests);
  const sitemap = await getSitemapInfo(origin, robots, allowPrivateForTests);

  const pages = [];
  const queue = [{ url: start, depth: 0 }];
  const queued = new Set([urlKey(start)]);
  const visited = new Set();
  const referrer = new Map(); // urlKey -> { url, fromPage }
  const robotsBlocked = [];
  const variantMap = new Map(); // urlKey -> Set of original URL spellings
  const noteVariant = (u) => {
    const k = urlKey(u);
    if (!variantMap.has(k)) variantMap.set(k, new Set());
    variantMap.get(k).add(u);
  };
  noteVariant(start);
  let finalUrl = start;
  let allowedHost = normalizeHost(validation.url.hostname);

  while (queue.length > 0 && pages.length < pageLimit && Date.now() < deadlineAt) {
    const batch = [];
    while (queue.length > 0 && batch.length < 4 && pages.length + batch.length < pageLimit) {
      const item = queue.shift();
      const next = item.url;
      const key = urlKey(next);
      if (visited.has(key)) continue;
      // robots.txt check (never block the explicitly requested start page).
      if (pages.length > 0 || batch.length > 0 || next !== start) {
        try {
          const u = new URL(next);
          if (isDisallowed(robots.rules, `${u.pathname}${u.search}`)) {
            if (robotsBlocked.length < 50 && !robotsBlocked.includes(next)) robotsBlocked.push(next);
            continue;
          }
        } catch { continue; }
      }
      visited.add(key);
      batch.push(item);
    }
    if (batch.length === 0) break;

    const results = await Promise.all(batch.map(async ({ url: target, depth }) => {
      const remaining = deadlineAt - Date.now();
      const fetched = await fetchPage(target, { timeoutMs: Math.max(2000, Math.min(10000, remaining)), allowPrivateForTests });
      return { target, depth, fetched };
    }));

    for (const { target, depth, fetched } of results) {
      if (pages.length === 0 && target === start) {
        finalUrl = fetched.url || start;
        try { allowedHost = normalizeHost(new URL(finalUrl).hostname); } catch { /* keep */ }
      }
      if (fetched.error && fetched.status === 0) {
        errors.push(`${target}: ${fetched.error}`);
        const failedPage = analyzePage(fetched);
        failedPage.crawlDepth = depth;
        pages.push(failedPage);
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
      analysis.crawlDepth = depth;
      pages.push(analysis);
      // The final URL may differ (redirect); mark it visited too.
      visited.add(urlKey(analysis.url));

      for (const link of analysis.links.rawVariants || analysis.links.internal) noteVariant(link);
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
        queue.push({ url: link, depth: depth + 1 });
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
  const unverifiedLinks = [];
  const brokenSeen = new Set();
  // Verified-broken vs Not Tested are strictly separate: no-response and
  // blocked (401/403/429) links are unverified with an exact reason and
  // are NEVER counted as broken.
  const addBroken = (url, status, fromPage, type, meta = {}) => {
    const key = urlKey(url);
    if (brokenSeen.has(key)) return;
    brokenSeen.add(key);
    const unverified = meta.unverified ?? (status === 0 || BLOCKED_STATUSES.includes(status));
    if (unverified) {
      const classified = meta.reason
        ? { reason: meta.reason, detail: meta.detail || '' }
        : classifyUncheckedReason({ status, error: meta.error, errorCode: meta.errorCode });
      unverifiedLinks.push({
        url, status, fromPage, type, unverified: true,
        reason: classified.reason, detail: classified.detail,
      });
    } else {
      brokenLinks.push({ url, status, fromPage, type, unverified: false });
    }
  };

  const crawledKeys = new Set();
  for (const page of pages) {
    crawledKeys.add(urlKey(page.url));
    if (page.status >= 400 || page.status === 0) {
      const ref = referrer.get(urlKey(page.url));
      addBroken(page.url, page.status, ref ? ref.fromPage : start, 'internal',
        { error: page.error, errorCode: page.errorCode });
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
  const linkCheckStats = { internalChecked: 0, internalTotal: uncheckedInternal.length, externalChecked: 0, externalTotal: uncheckedExternal.length };
  const attemptedLinks = new Set();
  const checkRef = async (ref, type) => {
    attemptedLinks.add(urlKey(ref.url));
    const res = await checkLinkStatus(ref.url, allowPrivateForTests);
    if (type === 'internal') linkCheckStats.internalChecked += 1;
    else linkCheckStats.externalChecked += 1;
    if (res.status >= 400 || res.status === 0) {
      addBroken(ref.url, res.status, ref.fromPage, type,
        { error: res.error, errorCode: res.errorCode });
    }
  };
  await runPool(uncheckedInternal.slice(0, 40), 8, (ref) => checkRef(ref, 'internal'), deadlineAt);
  await runPool(uncheckedExternal.slice(0, 60), 8, (ref) => checkRef(ref, 'external'), deadlineAt);
  // Complete Not Tested list: every discovered link that was not checked
  // (check cap / time budget) is listed with that exact reason.
  for (const [refs, type] of [[uncheckedInternal, 'internal'], [uncheckedExternal, 'external']]) {
    for (const ref of refs) {
      if (attemptedLinks.has(urlKey(ref.url))) continue;
      addBroken(ref.url, 0, ref.fromPage, type, {
        unverified: true,
        reason: 'not checked',
        detail: 'Not status-checked: the link-check limit/time budget for this audit was reached.',
      });
    }
  }

  // Canonical target verification: cross-page canonicals whose target was
  // not crawled get a real HEAD check (max 20, within remaining budget).
  const canonicalChecks = [];
  const crawledByKey = new Map(pages.map((p) => [urlKey(p.url), p]));
  const canonicalTargets = new Map();
  for (const page of pages) {
    if (!page.canonical || page.status >= 400 || page.status === 0) continue;
    const ck = urlKey(page.canonical);
    if (ck === urlKey(page.url)) continue;
    if (!canonicalTargets.has(ck)) canonicalTargets.set(ck, { page: page.url, canonical: page.canonical });
  }
  await runPool([...canonicalTargets.values()].slice(0, 20), 8, async (entry) => {
    const known = crawledByKey.get(urlKey(entry.canonical));
    if (known) {
      canonicalChecks.push({ ...entry, status: known.status, redirects: (known.redirectChain || []).length, checked: true });
      return;
    }
    const res = await checkLinkStatus(entry.canonical, allowPrivateForTests);
    canonicalChecks.push({ ...entry, status: res.status, redirects: (res.redirectChain || []).length, redirectLoop: Boolean(res.redirectLoop), checked: true });
  }, deadlineAt);
  const canonicalUnchecked = Math.max(0, canonicalTargets.size - canonicalChecks.length);

  // HTTP -> HTTPS redirect check (only when the site ended up on HTTPS).
  let httpsRedirect = { checked: false, redirectsToHttps: null, status: 0 };
  try {
    const finalU = new URL(finalUrl);
    if (finalU.protocol === 'https:' && Date.now() < deadlineAt) {
      const httpUrl = `http://${finalU.host}${finalU.pathname}`;
      const res = await fetchPage(httpUrl, { timeoutMs: 5000, method: 'HEAD', allowPrivateForTests });
      httpsRedirect = {
        checked: res.status > 0, // no response = not tested, never a fail
        status: res.status,
        redirectsToHttps: res.url ? res.url.startsWith('https://') : false,
        finalUrl: res.url || '',
        redirectHops: res.redirectHops || [],
      };
    }
  } catch { /* stays unchecked */ }

  // ---- Phase 1 bounded checks: image sizes, sitemap URLs, SSL ----
  // Image size sample: HEAD up to 30 unique images; unknown size (no
  // content-length / error / timeout) is counted as unknown, never oversized.
  const imageSrcs = [...new Set(pages.flatMap((pg) => ((pg.images && pg.images.items) || []).map((i) => i.src)).filter((src) => /^https?:\/\//i.test(src || '')))];
  const imageSample = imageSrcs.slice(0, 30);
  const imageSizeChecks = { sampled: 0, known: 0, unknown: 0, totalImages: imageSrcs.length, oversized: [] };
  await runPool(imageSample, 8, async (src) => {
    const res = await fetchPage(src, { timeoutMs: 4000, method: 'HEAD', allowPrivateForTests });
    imageSizeChecks.sampled += 1;
    const len = Number(res.headers && res.headers['content-length']);
    if (res.status >= 200 && res.status < 400 && Number.isFinite(len) && len > 0) {
      imageSizeChecks.known += 1;
      if (len > 150 * 1024) imageSizeChecks.oversized.push({ src, bytes: len });
    } else {
      imageSizeChecks.unknown += 1;
    }
  }, deadlineAt);
  imageSizeChecks.oversized.sort((a, b) => b.bytes - a.bytes);

  // Sitemap URL sample: up to 10 sitemap URLs not already crawled get a
  // bounded GET to detect noindex meta / redirects. Crawled sitemap URLs
  // reuse crawl data. Timeouts/errors = unverified, never a fail.
  const sitemapUrls = (sitemap.urls && sitemap.urls.length ? sitemap.urls : sitemap.sampleUrls) || [];
  const sitemapUrlChecks = { checked: 0, total: sitemapUrls.length, noindex: [], redirects: [], unverified: 0 };
  if (sitemap.found && sitemapUrls.length) {
    const byKey2 = new Map(pages.map((pg) => [urlKey(pg.url), pg]));
    const toFetch = [];
    for (const u of sitemapUrls) {
      const known = byKey2.get(urlKey(u));
      if (known) {
        sitemapUrlChecks.checked += 1;
        if (/noindex/i.test(`${known.robotsMeta || ''} ${known.xRobotsTag || ''}`)) sitemapUrlChecks.noindex.push(u);
        if ((known.redirectChain || []).length > 0) sitemapUrlChecks.redirects.push(u);
      } else if (toFetch.length < 10) toFetch.push(u);
    }
    await runPool(toFetch, 5, async (u) => {
      const res = await fetchPage(u, { timeoutMs: 4000, method: 'GET', maxBytes: 128 * 1024, allowPrivateForTests });
      if (res.status === 0 || res.status >= 400) { sitemapUrlChecks.unverified += 1; return; }
      sitemapUrlChecks.checked += 1;
      if ((res.redirectChain || []).length > 0) sitemapUrlChecks.redirects.push(u);
      const robotsMetaHit = /<meta[^>]+name\s*=\s*["']robots["'][^>]*content\s*=\s*["'][^"']*noindex/i.test(res.html || '')
        || /noindex/i.test((res.headers && res.headers['x-robots-tag']) || '');
      if (robotsMetaHit) sitemapUrlChecks.noindex.push(u);
    }, deadlineAt);
  }

  // SSL validity/expiry (only for HTTPS final URL; bounded 5s).
  let ssl = { checked: false, valid: null, error: 'Site is not served over HTTPS.' };
  try {
    const finalU2 = new URL(finalUrl);
    if (finalU2.protocol === 'https:' && Date.now() < deadlineAt) {
      ssl = await checkSsl(finalU2.hostname, { timeoutMs: 5000, allowPrivateForTests });
    }
  } catch { /* stays unchecked */ }

  const duplicateUrlVariants = [...variantMap.entries()]
    .filter(([, variants]) => variants.size > 1)
    .map(([key, variants]) => ({ key, variants: [...variants].sort() }))
    .sort((a, b) => (a.key < b.key ? -1 : 1))
    .slice(0, 50);

  const partialReasons = [];
  if (pages.length >= pageLimit && queue.length > 0) partialReasons.push(`page limit (${pageLimit}) reached with ${queue.length} URL(s) still queued`);
  if (Date.now() >= deadlineAt && queue.length > 0) partialReasons.push('crawl time budget reached');
  if (linkCheckStats.internalChecked < Math.min(40, linkCheckStats.internalTotal)) partialReasons.push('some internal link checks skipped (time budget)');
  if (linkCheckStats.externalChecked < Math.min(60, linkCheckStats.externalTotal)) partialReasons.push('some external link checks skipped (time budget)');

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
      blocksAll: Boolean(robots.blocksAll),
      crawlDelay: robots.crawlDelay ?? null,
    },
    sitemap,
    pages,
    brokenLinks,
    unverifiedLinks,
    crawledCount: pages.length,
    errors,
    robotsBlocked,
    duplicateUrlVariants,
    linkCheckStats,
    canonicalChecks,
    canonicalUnchecked,
    httpsRedirect,
    imageSizeChecks,
    sitemapUrlChecks,
    ssl,
    partial: partialReasons.length > 0,
    partialReasons,
    queueRemaining: queue.length,
    queuedUrls: queue.slice(0, 100).map((q) => q.url),
    crawlLimit: pageLimit,
    // Discovered = crawled + queued-not-crawled (robots-blocked excluded,
    // reported separately). Coverage is of discovered URLs, never a
    // claim about the entire website.
    discoveredUrls: pages.length + queue.length,
    robotsBlockedCount: robotsBlocked.length,
  };
}
