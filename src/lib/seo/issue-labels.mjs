// Centralized issue-label system (pure module, no imports — unit-testable).
//
// Every audit check has ONE stable checkId and outcome-specific titles:
//   pass      -> positive wording ("LocalBusiness schema present")
//   fail      -> problem wording ("LocalBusiness schema missing")
//   warning   -> problem wording for warning severity (defaults to fail)
//   notTested -> neutral "not tested" wording, never passed/failed phrasing
//   manual    -> manual-check wording (local/GBP checks)
//
// Titles may contain {count}, interpolated from the issue count.
// `legacy` lists titles older saved audits may carry for the same check, so
// comparison matching and PDF rendering of old audits stay correct: an old
// audit that stored the positive title with CRITICAL severity renders with
// the corrected fail title (saved data itself is never mutated).

const L = (pass, fail, extra = {}) => ({ pass, fail, ...extra });

export const CHECK_LABELS = {
  // ---------------------------------------------------------- website audit
  'https-enabled': L('HTTPS enabled', 'HTTPS not enabled (page served over HTTP)'),
  'healthy-status-code': L('Pages return a healthy status code', 'Page returns an error status code'),
  'redirect-chains': L('No long redirect chains', 'Long redirect chain found'),
  'redirect-loops': L('No redirect loops', 'Redirect loop detected'),
  'single-canonical': L('Single canonical tag', 'Multiple canonical tags on page'),
  'canonical-targets-live': L('Canonical targets are live pages', 'Canonical target is dead or redirecting'),
  'http-to-https-redirect': L('HTTP redirects to HTTPS', 'HTTP does not redirect to HTTPS'),
  'robots-blocks-all': L('robots.txt does not block the whole site', 'robots.txt blocks the whole site'),
  'canonical-present': L('Canonical tag present', 'Canonical tag missing'),
  'canonical-self': L('Canonical points to the page itself', 'Canonical points to a different URL'),
  'no-noindex': L('No accidental noindex', 'Page is set to noindex'),
  'mobile-viewport': L('Mobile viewport tag present', 'Mobile viewport tag missing'),
  'html-lang': L('HTML lang attribute set', 'HTML lang attribute missing'),
  'xml-sitemap': L('XML sitemap found', 'XML sitemap missing'),
  'robots-txt': L('robots.txt found', 'robots.txt missing'),
  'broken-internal-links': L('No broken internal links', 'Broken internal links found ({count})'),
  'broken-external-links': L('No broken external links', 'Broken external links found ({count})'),
  'internal-linking-coverage': L('Internal linking covers all crawled pages', 'Orphan pages with no internal links found'),
  'pages-link-internally': L('Pages link to other internal pages', 'Page has no outgoing internal links (dead end)'),
  'title-present': L('Title tag present', 'Title tag missing'),
  'title-length': L('Title length 30–60 characters', 'Title length outside 30–60 characters'),
  'meta-description-present': L('Meta description present', 'Meta description missing'),
  'meta-description-length': L('Meta description length 120–160 characters', 'Meta description length outside 120–160 characters'),
  'exactly-one-h1': L('Exactly one H1 heading', 'H1 heading problem (missing or multiple)'),
  'h2-present': L('H2 subheadings present', 'H2 subheadings missing'),
  'image-alt-text': L('Images have alt text', 'Images missing alt text'),
  'open-graph': L('Open Graph tags present', 'Open Graph tags missing'),
  'structured-data-present': L('Structured data (schema) present', 'Structured data (schema) missing'),
  'heading-hierarchy': L('Heading hierarchy has no skipped levels', 'Heading levels skipped'),
  'json-ld-valid': L('JSON-LD structured data is valid', 'Invalid JSON-LD structured data'),
  'duplicate-content': L('No duplicate page content detected', 'Duplicate content signal: identical page text'),
  'duplicate-titles': L('No duplicate title tags', 'Duplicate title tags found'),
  'duplicate-meta-descriptions': L('No duplicate meta descriptions', 'Duplicate meta descriptions found'),
  'duplicate-h1': L('No duplicate H1 headings', 'Duplicate H1 headings found'),
  'thin-content': L('No thin content (300+ words)', 'Thin content (under 300 words)'),
  'clean-url-structure': L('Clean URL structure', 'URL structure issues found'),
  'localbusiness-schema': L('LocalBusiness schema present', 'LocalBusiness schema missing'),
  'localbusiness-schema-complete': L('LocalBusiness schema is complete', 'LocalBusiness schema incomplete (missing fields)'),
  'business-address-visible': L('Business address visible on website', 'Business address not visible on website'),
  'phone-visible': L('Phone number visible on website', 'Phone number not visible on website'),
  'maps-embed': L('Google Maps embed present', 'Google Maps embed missing'),
  'opening-hours': L('Opening hours mentioned', 'Opening hours not mentioned'),
  'service-location-pages': L('Dedicated service or location pages', 'No dedicated service or location pages found'),
  // ------------------------------------------- Phase 1 Master checks (2026-12-26)
  'title-same-as-h1': L('Title tag differs from H1 heading', 'Title tag is identical to H1 heading'),
  'brand-in-title': L('Brand name present in homepage title', 'Brand name missing from homepage title', { notTested: 'Brand in title — not tested (no brand name supplied)' }),
  'keyword-in-title': L('Target keyword present in homepage title', 'Target keyword missing from homepage title', { notTested: 'Target keyword checks — not tested (no target keyword supplied)' }),
  'keyword-in-h1': L('Target keyword present in homepage H1', 'Target keyword missing from homepage H1', { notTested: 'Target keyword in H1 — not tested (no target keyword supplied)' }),
  'keyword-in-url': L('Target keyword present in homepage URL', 'Target keyword missing from homepage URL', { notTested: 'Target keyword in URL — not tested (no target keyword supplied)' }),
  'keyword-first-100-words': L('Target keyword present in first 100 words', 'Target keyword missing from first 100 words', { notTested: 'Target keyword in first 100 words — not tested (no target keyword supplied)' }),
  'multiple-meta-descriptions': L('Single meta description tag per page', 'Multiple meta description tags on page'),
  'url-uppercase': L('URLs use lowercase letters', 'URLs contain uppercase letters'),
  'url-query-params': L('Crawled URLs have no query parameters', 'Crawled URLs contain query parameters'),
  'generic-anchor-text': L('No generic anchor text (e.g. "click here")', 'Generic anchor text found (e.g. "click here")'),
  'excessive-links-per-page': L('No page has more than 100 links', 'Page has more than 100 links'),
  'image-generic-filenames': L('Image filenames are descriptive', 'Generic image filenames found (e.g. IMG_1234.jpg)'),
  'image-oversized': L('Sampled images are 150KB or smaller', 'Oversized images over 150KB found in sample', { notTested: 'Image file sizes — not tested (size unknown for sampled images)' }),
  'image-modern-format': L('Images use modern WebP/AVIF formats', 'Few images use WebP/AVIF formats'),
  'image-lazy-loading': L('Images use lazy loading', 'Images do not use lazy loading'),
  'image-dimensions': L('Images declare width and height attributes', 'Images missing width/height attributes'),
  'nofollow-sponsored-counts': L('Nofollow/sponsored link counts measured', 'Nofollow/sponsored link counts could not be measured', { notTested: 'Nofollow/sponsored link counts — not tested' }),
  'crawl-depth': L('All crawled pages within 4 clicks of homepage', 'Pages deeper than 4 clicks from homepage', { notTested: 'Crawl depth — not tested' }),
  'sitemap-orphans': L('Sitemap pages are linked internally', 'Sitemap pages with no internal links (orphans)', { notTested: 'Sitemap orphan pages — not tested' }),
  'sitemap-noindex-redirect': L('Sitemap URLs are indexable and do not redirect', 'Sitemap contains noindex or redirecting URLs', { notTested: 'Sitemap URL indexability — not tested' }),
  'image-sitemap': L('Image sitemap present', 'No image sitemap found', { notTested: 'Image sitemap — not tested' }),
  'redirect-types': L('Redirects are permanent (301/308)', 'Temporary redirects (302/307) found'),
  'mixed-content': L('No mixed content (HTTP resources on HTTPS pages)', 'Mixed content found (HTTP resources on HTTPS pages)'),
  'analytics-tags': L('GA4 or GTM analytics tag present', 'No GA4 or GTM analytics tag found', { notTested: 'Analytics tags — not tested' }),
  'ssl-validity': L('SSL certificate valid and not expiring soon', 'SSL certificate invalid or expiring soon', { notTested: 'SSL certificate — not tested' }),
  'schema-inventory': L('Core schema types present (inventory checked)', 'Core schema types missing (inventory checked)'),
  'author-signals': L('Author byline or author schema found', 'No author byline or author schema found', { notTested: 'Author signals — not tested' }),
  'trust-pages': L('About and Contact pages present', 'About and/or Contact page missing'),
  'legal-pages': L('Privacy Policy and Terms pages present', 'Privacy Policy and/or Terms page missing'),
  'faq-section': L('FAQ section or FAQ schema present', 'No FAQ section or FAQ schema found'),
  'question-headings': L('Question-based H2/H3 headings present', 'No question-based H2/H3 headings found'),
  'average-word-count': L('Average page word count is healthy', 'Average page word count is low'),
  'content-freshness': L('Content freshness dates found', 'No content freshness dates found', { notTested: 'Content freshness dates — not tested' }),
  'external-citations': L('External citation links present', 'No external citation links found'),
  'credentials-signals': L('Credentials/experience signals found (text signal only)', 'No credentials/experience signals found (text signal only)', { notTested: 'Credentials signals — not tested' }),
  'direct-answer-structure': L('Direct-answer structure after question headings (heuristic)', 'No direct-answer structure after question headings (heuristic)', { notTested: 'Direct-answer structure — not tested (no question headings)' }),
  // Standalone / not-tested issues (already problem-worded)
  'website-not-crawled': L('Website crawled successfully', 'Website could not be crawled'),
  'canonical-targets-not-checked': L('Canonical targets checked', 'Canonical targets not checked', { notTested: 'Some canonical targets not checked' }),
  'http-https-not-tested': L('HTTP-to-HTTPS redirect verified', 'HTTP-to-HTTPS redirect missing', { notTested: 'HTTP-to-HTTPS redirect not tested' }),
  'robots-no-sitemap-ref': L('robots.txt references the sitemap', 'robots.txt has no Sitemap reference'),
  'robots-blocked-pages': L('No pages blocked by robots.txt', 'Pages blocked by robots.txt', { notTested: 'Pages blocked by robots.txt (not crawled)' }),
  'links-unverified': L('All links verified', 'Links could not be verified', { notTested: 'Some links could not be verified' }),
  'links-not-checked': L('All links checked', 'Links were not checked', { notTested: 'Some links were not checked' }),
  'duplicate-url-variants': L('No duplicate URL variants', 'Duplicate URL variants found'),
  'multiple-phones': L('One consistent phone number', 'Multiple phone numbers found (NAP inconsistency)'),
  'partial-crawl': L('Full crawl completed', 'Crawl was partial', { notTested: 'Crawl was partial — results cover crawled pages only' }),
  // ------------------------------------------------------------ local audit
  'local-business-name': L('Business name found on website', 'Business name not found on website', {
    notTested: 'Business name on website — not tested', manual: 'Business name on website — manual check',
    legacy: ['Business name on website'],
  }),
  'local-phone-nap': L('Phone number matches GBP (NAP)', 'Phone number missing or does not match GBP (NAP)', {
    notTested: 'Phone number on website (NAP) — not tested', manual: 'Phone number on website (NAP) — manual check',
    legacy: ['Phone number on website (NAP)', 'Phone number in page text (NAP)'],
  }),
  'local-address-nap': L('Address found on website (NAP)', 'Address not found on website (NAP)', {
    notTested: 'Address on website (NAP) — not tested', manual: 'Address on website (NAP) — manual check',
    legacy: ['Address on website (NAP)'],
  }),
  'local-city-h1': L('City present in H1', 'City missing from H1', {
    warning: 'City missing from H1 on most pages',
    notTested: 'City in H1 — not tested',
  }),
  'local-city-mentioned': L('City mentioned on website', 'City not mentioned on website', {
    notTested: 'City mentioned on website — not tested', manual: 'City mentioned on website — manual check',
    legacy: ['City mentioned on website'],
  }),
  'local-schema': L('LocalBusiness schema present on website', 'LocalBusiness schema missing on website', {
    notTested: 'LocalBusiness schema — not tested', legacy: ['LocalBusiness schema'],
  }),
  'local-maps-embed': L('Google Maps embed present on website', 'Google Maps embed missing on website', {
    notTested: 'Google Maps embed — not tested', legacy: ['Google Maps embed'],
  }),
  'local-opening-hours': L('Opening hours found on website', 'Opening hours not found on website', {
    notTested: 'Opening hours on website — not tested', legacy: ['Opening hours on website'],
  }),
  'local-service-area': L('Service-area content found', 'Service-area content missing', {
    notTested: 'Service-area mention — not tested', legacy: ['Service-area mention'],
  }),
  'local-location-keyword': L('Location keyword found in title/meta', 'Location keyword missing from title/meta', {
    notTested: 'Location keyword in title/meta — not tested', manual: 'Location keyword in title/meta — manual check',
    legacy: ['Location keyword in title/meta'],
  }),
  'local-city-pages': L('City location pages linked internally', 'No city location pages linked internally', {
    notTested: 'Local internal links (city pages) — not tested', manual: 'Local internal links (city pages) — manual check',
    legacy: ['Local internal links (city pages)'],
  }),
  'local-schema-completeness': L('LocalBusiness schema completeness: all key fields present', 'LocalBusiness schema completeness: missing fields', {
    legacy: ['LocalBusiness schema completeness'],
  }),
  'local-phone-consistency': L('Phone consistency across pages: one number', 'Phone inconsistency across pages: multiple numbers', {
    legacy: ['Phone consistency across pages'],
  }),
  'gbp-claimed-manual': L('Google Business Profile claimed & complete', 'Google Business Profile incomplete', {
    manual: 'Google Business Profile claimed & complete (manual check)', notTested: 'Google Business Profile claimed & complete (manual check)',
  }),
  'reviews-manual': L('Reviews & ratings healthy', 'Reviews & ratings need attention', {
    warning: 'Reviews & ratings need attention',
    manual: 'Reviews & ratings (manual check)', notTested: 'Reviews & ratings (manual check)',
    legacy: ['Reviews & ratings'],
  }),
  'citations-manual': L('Citation / NAP consistency verified', 'Citation / NAP inconsistencies found', {
    warning: 'Citation / NAP consistency needs attention',
    manual: 'Citation / NAP consistency (manual check)', notTested: 'Citation / NAP consistency (manual check)',
    legacy: ['Citation / NAP consistency'],
  }),
  // -------------------------------------------------------------- GBP audit
  'gbp-business-name': L('Business name set', 'Business name missing', { legacy: ['Business name'] }),
  'gbp-primary-category': L('Primary category set', 'Primary category missing', { legacy: ['Primary category'] }),
  'gbp-additional-categories': L('Additional categories added', 'Additional categories missing', {
    warning: 'Only one additional category added', legacy: ['Additional categories'],
  }),
  'gbp-description': L('Business description complete', 'Business description missing', {
    warning: 'Business description needs improvement', legacy: ['Business description'],
  }),
  'gbp-opening-hours': L('Opening hours set', 'Opening hours missing', { legacy: ['Opening hours'] }),
  'gbp-services': L('Services listed', 'No services listed', {
    warning: 'Few services listed', legacy: ['Services listed'],
  }),
  'gbp-products': L('Products listed', 'Products not listed', {
    warning: 'Few products listed', legacy: ['Products listed'],
  }),
  'gbp-website-link': L('Website link set', 'Website link missing', { legacy: ['Website link'] }),
  'gbp-phone': L('Phone number set', 'Phone number missing', { legacy: ['Phone number'] }),
  'gbp-address-service-area': L('Address / service area set', 'Address / service area missing', { legacy: ['Address / service area'] }),
  'gbp-photos': L('Photos added (10+)', 'Too few photos', {
    warning: 'More photos needed', legacy: ['Photos'],
  }),
  'gbp-review-count': L('Review count healthy (25+)', 'No reviews yet', {
    warning: 'Review count low', legacy: ['Review count'],
  }),
  'gbp-average-rating': L('Average rating 4.5+', 'Average rating low or missing', {
    warning: 'Average rating below 4.5', legacy: ['Average rating'],
  }),
  'gbp-responds-to-reviews': L('Responds to reviews', 'Not responding to reviews', { legacy: ['Responds to reviews'] }),
  'gbp-attributes': L('Attributes enabled', 'No attributes enabled', {
    warning: 'Few attributes enabled', legacy: ['Attributes'],
  }),
  'gbp-posts-activity': L('Google Posts activity regular', 'No Google Posts activity', {
    warning: 'Google Posts activity infrequent', legacy: ['Google Posts activity'],
  }),
  'gbp-qna': L('Q&A section active', 'Q&A section empty', { legacy: ['Q&A section'] }),
};

const norm = (v) => String(v ?? '').trim().toLowerCase().replace(/\s+/g, ' ');

// Index every known title variant (pass/fail/warning/notTested/manual/legacy)
// back to its checkId, so old saved audits resolve to the same identity.
const TITLE_TO_ID = new Map();
for (const [id, labels] of Object.entries(CHECK_LABELS)) {
  for (const variant of [labels.pass, labels.fail, labels.warning, labels.notTested, labels.manual, ...(labels.legacy || [])]) {
    if (variant) TITLE_TO_ID.set(norm(variant.replace(/\s*\(\{count\}\)/, '')), id);
  }
}

export function checkIdForTitle(title) {
  const t = norm(title).replace(/\s*\(\d+\)\s*$/, '');
  return TITLE_TO_ID.get(t) || null;
}

export function labelsForCheckId(id) {
  return (id && CHECK_LABELS[id]) || null;
}

/** Labels for a check identified by its (pass/legacy) name. */
export function labelsForName(name) {
  const id = checkIdForTitle(name);
  return id ? { id, ...CHECK_LABELS[id] } : null;
}

const fill = (title, count) => String(title || '').replace('{count}', count ?? 1);

/**
 * Title for an outcome. status: passed|critical|warning|not-tested|manual
 * (also accepts pass/fail). Returns null when the check is unknown.
 */
export function titleForOutcome(idOrName, status, count = 1) {
  const labels = CHECK_LABELS[idOrName] || labelsForName(idOrName);
  if (!labels) return null;
  const s = norm(status);
  if (['passed', 'pass', 'ok', 'good'].includes(s)) return fill(labels.pass, count);
  if (['critical', 'fail', 'failed', 'error', 'high'].includes(s)) return fill(labels.fail, count);
  if (['warning', 'warn', 'partial', 'medium', 'low'].includes(s)) return fill(labels.warning || labels.fail, count);
  if (s === 'manual') return fill(labels.manual || labels.notTested || labels.pass, count);
  return fill(labels.notTested || labels.pass, count);
}

/**
 * Display title for any issue, including OLD saved audits whose stored title
 * may be the positive wording on a failed check. New audits already carry
 * the correct title + checkId; this is a render-time correction only and
 * never mutates saved data. Unknown checks keep their stored title.
 */
export function resolveDisplayTitle(issue) {
  const stored = String(issue?.name || issue?.title || 'Issue');
  const id = issue?.checkId || checkIdForTitle(stored);
  if (!id || !CHECK_LABELS[id]) return stored;
  const priority = norm(issue?.priority || issue?.severity || issue?.status);
  // Keep specific detail titles the engine generated (e.g. "Missing H1
  // heading", "Heading levels skipped (H1 → H3)", "Page returns HTTP 404"):
  // they already describe the problem and are not a registry variant.
  const isRegistryVariant = TITLE_TO_ID.get(norm(stored).replace(/\s*\(\d+\)\s*$/, '')) === id;
  if (!isRegistryVariant && priority !== 'passed') return stored;
  return titleForOutcome(id, priority || 'warning', issue?.count ?? 1) || stored;
}

/** Stable identity for comparison: checkId when known, else title+category. */
export function issueIdentity(issue) {
  const id = issue?.checkId || checkIdForTitle(issue?.name || issue?.title);
  if (id) return `check:${id}`;
  return [norm(issue?.name || issue?.title), norm(issue?.category)].join('|');
}
