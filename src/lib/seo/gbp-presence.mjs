// GBP Presence Check — evidence-based, honest by design.
//
// Without the Google Places API (paid/key) or scraping Google (prohibited),
// the actual existence of a Google Business Profile CANNOT be definitively
// confirmed from a website alone. This module only extracts evidence that
// the website itself links to / signals a GBP (Maps links, place_id, g.page,
// review links, LocalBusiness schema, ...). Verdict wording must never claim
// "GBP exists" or "GBP does not exist" as fact.

const decodeEntities = (s) => String(s || '')
  .replace(/&#0*38;/g, '&').replace(/&amp;/gi, '&').replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'")
  .replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/\\u0026/gi, '&').replace(/\\\//g, '/');

function extractUrls(html) {
  const urls = [];
  const attrRe = /(?:href|src|content|data-src|action)\s*=\s*["']([^"']+)["']/gi;
  let m;
  while ((m = attrRe.exec(html)) !== null) urls.push(decodeEntities(m[1].trim()));
  const rawRe = /https?:\/\/[^\s"'<>)\]]+/gi;
  while ((m = rawRe.exec(html)) !== null) urls.push(decodeEntities(m[0].replace(/[.,;]+$/, '')));
  return [...new Set(urls)];
}

function parseJsonLd(html) {
  const blocks = [];
  const re = /<script[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    try { blocks.push(JSON.parse(decodeEntities(m[1].trim()))); } catch { /* invalid JSON-LD ignored here */ }
  }
  const flat = [];
  const walk = (node) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) { node.forEach(walk); return; }
    flat.push(node);
    if (Array.isArray(node['@graph'])) node['@graph'].forEach(walk);
  };
  blocks.forEach(walk);
  return flat;
}

const LOCAL_TYPES = new Set([
  'localbusiness', 'plumber', 'dentist', 'restaurant', 'store', 'medicalclinic',
  'attorney', 'realestateagent', 'hvacbusiness', 'electrician', 'roofingcontractor',
  'generalcontractor', 'automotiverepair', 'beautysalon', 'hairsalon', 'gym',
  'lodgingbusiness', 'foodestablishment', 'professionalservice', 'homeandconstructionbusiness',
  'healthandbeautybusiness', 'medicalbusiness', 'legalservice', 'financialservice',
  'childcare', 'veterinarycare', 'petstore', 'pharmacy', 'optician', 'physician',
]);

function schemaTypes(node) {
  const t = node && node['@type'];
  return (Array.isArray(t) ? t : [t]).filter(Boolean).map((x) => String(x).toLowerCase());
}

function metaContent(html, prop) {
  const re = new RegExp(`<meta[^>]+(?:property|name)\\s*=\\s*["']${prop}["'][^>]*content\\s*=\\s*["']([^"']+)["']`, 'i');
  const m = html.match(re) || html.match(new RegExp(`<meta[^>]+content\\s*=\\s*["']([^"']+)["'][^>]*(?:property|name)\\s*=\\s*["']${prop}["']`, 'i'));
  return m ? decodeEntities(m[1].trim()) : '';
}

function titleText(html) {
  const m = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return m ? decodeEntities(m[1].replace(/\s+/g, ' ').trim()) : '';
}

const isGoogleHost = (u) => /(^|\.)google\.[a-z.]+$/i.test(u.hostname) || /(^|\.)goo\.gl$/i.test(u.hostname);

/**
 * Extract GBP evidence from fetched pages.
 * pages: [{ url, html }] — homepage first.
 * Returns { evidence, verdict, detected, pagesChecked }
 */
export function extractGbpEvidence(pages = []) {
  const usable = (pages || []).filter((p) => p && p.html);
  const allUrls = []; // {url, pageUrl}
  const schemas = [];
  let combinedText = '';
  for (const page of usable) {
    for (const u of extractUrls(page.html)) allUrls.push({ url: u, pageUrl: page.url });
    schemas.push(...parseJsonLd(page.html));
    combinedText += ' ' + decodeEntities(page.html.replace(/<[^>]+>/g, ' ')).toLowerCase();
  }
  const parsed = allUrls.map((e) => {
    try { return { ...e, parsed: new URL(e.url, usable[0]?.url || 'https://example.com') }; }
    catch { return { ...e, parsed: null }; }
  }).filter((e) => e.parsed && /^https?:$/.test(e.parsed.protocol));

  // Each distinct URL counts once: a Maps embed URL must not also count as
  // a generic Maps link (and likewise place/directions/review URLs).
  const claimedUrls = new Set();
  const find = (fn) => {
    const hit = parsed.find((e) => !claimedUrls.has(e.url) && fn(e.parsed, e.url)) || null;
    if (hit) claimedUrls.add(hit.url);
    return hit;
  };
  const ev = (id, label, strength, hit, detail) => ({
    id, label, strength,
    found: Boolean(hit),
    value: hit ? (hit.value || hit.url) : '',
    pageUrl: hit ? (hit.pageUrl || '') : '',
    detail,
  });

  // Most specific first so one URL is claimed by its best evidence type.
  const writeReviewHit = find((u) => /search\.google\.[a-z.]+\/local\/writereview/i.test(u.href) || /google\.[a-z.]+\/maps\/.*review/i.test(u.href));
  const placeIdHit = find((u) => isGoogleHost(u) && (u.searchParams.has('place_id') || u.searchParams.has('query_place_id') || u.searchParams.has('placeid') || u.searchParams.has('cid')));
  const gPageHit = find((u) => /(^|\.)g\.page$/i.test(u.hostname) || /(^|\.)share\.google$/i.test(u.hostname));
  const mapsPlaceHit = find((u) => isGoogleHost(u) && /\/maps\/place\//i.test(u.pathname));
  const shortMapsHit = find((u) => /(^|\.)maps\.app\.goo\.gl$/i.test(u.hostname) || (/(^|\.)goo\.gl$/i.test(u.hostname) && /\/maps/i.test(u.pathname)));
  const mapsEmbedHit = find((u) => isGoogleHost(u) && (/\/maps\/embed/i.test(u.pathname) || (u.pathname.includes('/maps') && u.searchParams.get('output') === 'embed')));
  const directionsHit = find((u) => isGoogleHost(u) && /\/maps\/dir(\/|$)/i.test(u.pathname));
  const genericMapsHit = find((u) => isGoogleHost(u) && /\/maps(\/|$|\?)/i.test(u.pathname + u.search));

  const localSchema = schemas.find((s) => schemaTypes(s).some((t) => LOCAL_TYPES.has(t))) || null;
  const sameAsGoogle = schemas.flatMap((s) => (Array.isArray(s.sameAs) ? s.sameAs : [s.sameAs]).filter(Boolean))
    .find((v) => /google\.[a-z.]+\/maps|g\.page|maps\.app\.goo\.gl/i.test(String(v)));
  const ratingSchema = schemas.find((s) => s.aggregateRating || s.review) || null;
  const reviewText = /google reviews?|review us on google|rate us on google|read our google/i.test(combinedText);

  const schemaValue = localSchema
    ? [localSchema.name, localSchema.telephone,
      localSchema.address && (localSchema.address.streetAddress || localSchema.address.addressLocality),
      localSchema.geo ? 'geo coordinates present' : ''].filter(Boolean).join(' · ')
    : '';

  const evidence = [
    ev('place-id', 'Google Place ID / CID link', 'strong', placeIdHit,
      'A link containing a Google place_id or CID points to one specific Google listing — the strongest website-side signal.'),
    ev('g-page', 'g.page short link', 'strong', gPageHit,
      'g.page links are created from a Google Business Profile, so this strongly suggests a profile exists.'),
    ev('write-review', 'Google review link', 'strong', writeReviewHit,
      'A "write a review" link only works for a business that has a Google listing.'),
    ev('maps-place', 'Google Maps place link', 'strong', mapsPlaceHit,
      'A /maps/place/ link points to a specific place on Google Maps.'),
    ev('maps-short', 'Google Maps short link (maps.app.goo.gl)', 'strong', shortMapsHit,
      'A shared Google Maps short link, usually copied from the business listing.'),
    ev('schema-sameas-google', 'LocalBusiness schema sameAs → Google', 'strong',
      sameAsGoogle ? { url: String(sameAsGoogle), value: String(sameAsGoogle), pageUrl: usable[0]?.url || '' } : null,
      'The site\'s schema explicitly links this business to its Google listing.'),
    ev('maps-embed', 'Google Maps embed on website', 'some', mapsEmbedHit,
      'An embedded map shows the location, but embeds also work without a Business Profile.'),
    ev('directions', 'Google Maps directions link', 'some', directionsHit,
      'A directions link helps customers reach the business; it does not by itself prove a profile.'),
    ev('maps-generic', 'Other Google Maps link', 'some', genericMapsHit,
      'A general Google Maps link was found on the site.'),
    ev('local-schema', 'LocalBusiness schema', 'some',
      localSchema ? { url: '', value: schemaValue || schemaTypes(localSchema).join(', '), pageUrl: usable[0]?.url || '' } : null,
      'LocalBusiness schema tells Google the business name/address/phone, but a profile can exist with or without it.'),
    ev('review-schema', 'Review / aggregateRating schema', 'some',
      ratingSchema ? { url: '', value: ratingSchema.aggregateRating
        ? `Rating ${ratingSchema.aggregateRating.ratingValue || '?'} (${ratingSchema.aggregateRating.reviewCount || ratingSchema.aggregateRating.ratingCount || '?'} reviews)`
        : 'Review schema present', pageUrl: usable[0]?.url || '' } : null,
      'Review schema suggests the business collects reviews, possibly from Google.'),
    ev('google-reviews-text', '"Google reviews" mentioned on website', 'some',
      reviewText ? { url: '', value: 'Mentioned in page text', pageUrl: usable[0]?.url || '' } : null,
      'The website mentions Google reviews, which usually means customers can review it on Google.'),
  ];

  const strong = evidence.filter((e) => e.found && e.strength === 'strong');
  const some = evidence.filter((e) => e.found && e.strength === 'some');
  let verdict;
  if (strong.length > 0) {
    verdict = {
      level: 'strong',
      title: 'Strong evidence — website links to a Google listing',
      explanation: 'The website contains direct Google listing link(s) (' +
        strong.map((e) => e.label).join(', ') +
        '). This is strong evidence a Google Business Profile exists and is linked, ' +
        'but only Google itself can confirm the profile is claimed, verified and live — use the manual verify links below.',
    };
  } else if (some.length > 0) {
    verdict = {
      level: 'some',
      title: 'Some evidence — local signals found, no direct GBP link',
      explanation: 'The website has local signals (' + some.map((e) => e.label).join(', ') +
        ') but no direct link to a Google listing. A profile may still exist without being linked from the website — check manually with the links below.',
    };
  } else {
    verdict = {
      level: 'none',
      title: 'No GBP evidence found on this website',
      explanation: 'No Google Maps link, review link, Place ID or LocalBusiness schema was found on the checked page(s). ' +
        'This does NOT prove the business has no Google Business Profile — many businesses have a profile that is simply not linked from their website. ' +
        'Use the manual verify links below to check Google directly.',
    };
  }

  // Detected business name / city (editable in UI).
  const home = usable[0]?.html || '';
  const addr = localSchema && typeof localSchema.address === 'object' ? localSchema.address : {};
  let detectedName = (localSchema && localSchema.name) || metaContent(home, 'og:site_name') || '';
  if (!detectedName) {
    const t = titleText(home);
    detectedName = t.split(/[|\-–—:]/).map((s) => s.trim()).filter(Boolean).pop() || '';
    if (detectedName.length > 60) detectedName = '';
  }
  const detectedCity = addr.addressLocality || '';
  if (/^(not[_ ]?found|undefined|null|home|homepage)$/i.test(String(detectedName || '').trim())) detectedName = '';
  const detected = {
    businessName: String(detectedName || '').trim(),
    city: String(detectedCity || '').trim(),
    phone: String((localSchema && localSchema.telephone) || '').trim(),
    address: [addr.streetAddress, addr.addressLocality, addr.addressRegion, addr.postalCode]
      .filter(Boolean).join(', '),
  };

  return { evidence, verdict, detected, pagesChecked: usable.map((p) => p.url) };
}

export function gbpVerifyLinks(businessName = '', city = '') {
  const q = [businessName, city].filter(Boolean).join(' ').trim();
  if (!q) return { mapsSearch: '', googleSearch: '' };
  return {
    mapsSearch: `https://www.google.com/maps/search/${encodeURIComponent(q)}`,
    googleSearch: `https://www.google.com/search?q=${encodeURIComponent(q + ' google business profile')}`,
  };
}

/** Same-host contact/about/location links worth also checking (bounded). */
export function findContactLinks(html, baseUrl, max = 2) {
  let base;
  try { base = new URL(baseUrl); } catch { return []; }
  const out = [];
  const re = /<a[^>]+href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(html || '')) !== null && out.length < max) {
    const href = decodeEntities(m[1].trim());
    const text = m[2].replace(/<[^>]+>/g, ' ').toLowerCase();
    if (!/contact|about|location|visit|find-us|directions/.test(href.toLowerCase() + ' ' + text)) continue;
    try {
      const u = new URL(href, base);
      if (u.hostname !== base.hostname || !/^https?:$/.test(u.protocol)) continue;
      u.hash = '';
      const s = u.toString();
      if (s !== base.toString() && !out.includes(s)) out.push(s);
    } catch { /* skip */ }
  }
  return out;
}

export const GBP_HONEST_LIMIT =
  'Honest limit: without Google\'s Places API, no tool can confirm from a website alone whether a ' +
  'Google Business Profile definitely exists. This check reads the evidence on the website itself ' +
  '(Maps/review links, Place ID, schema). "No evidence found" means the website does not link to a ' +
  'profile — the business may still have one. Always confirm on Google with the manual verify links.';
