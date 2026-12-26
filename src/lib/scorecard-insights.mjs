// Scorecard insights (Phase 2, 2026-12-26): per-element guidelines,
// executive-summary top-9 and 90-day roadmap preview, all derived from the
// audit's real issues/scorecard. Nothing is invented: empty buckets stay
// empty and say so in the UI. Full PDF roadmap is Phase 5.

export const ELEMENT_GUIDELINES = {
  '1.1': 'One clear target keyword/topic per page; use it naturally in title, H1, URL and the first 100 words. Build topical depth with supporting pages, not keyword stuffing.',
  '1.2': 'Short, lowercase, hyphenated URLs that describe the page. Avoid parameters, underscores and deep nesting where possible.',
  '1.3': 'Unique title per page, roughly 30–60 characters, main keyword near the front, brand at the end. Different from the H1.',
  '1.4': 'Unique meta description per page, roughly 120–160 characters, with the service, city and a reason to click/call.',
  '1.5': 'Valid JSON-LD schema that matches visible page content: LocalBusiness, Service, FAQ, Breadcrumb, Article where relevant.',
  '1.6': 'Exactly one H1 per page; H2/H3 in logical order without skipped levels. Headings describe sections, not styling.',
  '1.7': 'Substantial, original, up-to-date content written or reviewed by a named expert; cite trustworthy external sources.',
  '1.8': 'Every important page linked internally with descriptive anchor text (never "click here"); no orphan pages.',
  '1.9': 'Descriptive filenames and alt text, WebP/AVIF, compressed under ~150KB, width/height set, lazy-load below the fold.',
  '1.10': 'Use rel="nofollow"/"sponsored" for paid or untrusted outbound links; followed links should be editorial and relevant.',
  '1.11': 'One page should target each keyword. Merge or differentiate competing pages and consolidate internal links to the chosen page.',
  '1.12': 'Win featured snippets, People Also Ask, Local Pack and AI Overview presence with direct answers, FAQ and local signals.',
  '2.1': 'Mobile-first: responsive viewport, readable text, tap targets and the same content on mobile as desktop.',
  '2.2': 'Flat architecture: important pages within ~3 clicks of the homepage, logical folders, no orphan pages.',
  '2.3': 'robots.txt must not block important pages; noindex only where deliberate (admin, thank-you, duplicates).',
  '2.4': 'XML sitemap listing only live, indexable, canonical URLs; referenced from robots.txt; image sitemap for image-heavy sites.',
  '2.5': 'Permanent moves use 301; temporary use 302. No redirect chains or loops; HTTP always redirects to HTTPS.',
  '2.6': 'Self-referencing canonical on every indexable page; duplicate content consolidated to one canonical URL.',
  '2.7': 'Zero broken internal links; fix or remove broken external links; important pages return 200.',
  '2.8': 'Targets: LCP ≤ 2.5s, INP ≤ 200ms, CLS ≤ 0.1 (field data). Compress images, limit JS, fast hosting/CDN.',
  '2.9': 'Valid HTML/JSON-LD, HTTPS everywhere with a valid certificate, no mixed content.',
  '2.10': 'GA4 (and GTM if used) installed once on every page, conversions tracked, no duplicate tags.',
  '3.1': 'Be citable by AI search: clear entity info, direct answers, structured data, reviews and mentions on trusted sites.',
  '3.2': 'Answer questions directly in the first lines, use question headings and FAQ sections AI engines can extract.',
  '3.3': 'Show who is behind the business: author bios, credentials, About/Contact/Privacy/Terms pages, fresh dates.',
  '3.5': 'Complete, accurate Google Business Profile: categories, hours, photos, reviews replied to, posts, consistent NAP.',
  '3.6': 'Cover the topics/keywords competitors rank for with better, locally relevant pages; prioritise by search demand.',
  '4.1': 'Earn followed links from relevant, trusted sites; remove/disavow toxic links; replace lost links.',
  '4.2': 'More unique referring domains beats many links from one domain; local and niche domains matter most.',
  '4.3': 'Authority grows from quality links, citations and brand mentions over time — no shortcuts or bought link schemes.',
  '4.5': 'Active, consistent profiles on the platforms your customers use, linked from the website, with real engagement.',
  '4.6': 'Find domains linking to competitors but not you (local news, directories, partners) and earn those links.',
};

const issueRank = (i) => (i.priority === 'critical' ? 0 : i.priority === 'warning' ? 1 : 2);
const dedupeKey = (i) => i.checkId || (i.name || '').toLowerCase();

function sortedActionableIssues(audit) {
  const breakdown = new Map();
  for (const c of audit?.scoreBreakdown?.checks || []) {
    if (c?.checkId) breakdown.set(c.checkId, Math.max(0, (c.possible || 0) - (c.earned || 0)));
  }
  const seen = new Set();
  return (audit?.issues || [])
    .filter((i) => i && (i.priority === 'critical' || i.priority === 'warning'))
    .slice()
    .sort((a, b) =>
      issueRank(a) - issueRank(b)
      || (breakdown.get(b.checkId) || 0) - (breakdown.get(a.checkId) || 0)
      || (b.count || 1) - (a.count || 1))
    .filter((i) => {
      const k = dedupeKey(i);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
}

const toAction = (i, why) => ({
  title: i.name,
  priority: i.priority,
  detail: i.solution || i.recommendation || i.explanation || '',
  count: i.count || 1,
  checkId: i.checkId || null,
  why,
});

/**
 * Executive summary top-9: Fix First (critical / biggest point losses),
 * Fix Next (warnings / weakest scored elements), Build Out (unavailable or
 * manual-data opportunities + remaining improvements). Max 3 per bucket,
 * no duplicates across buckets.
 */
export function buildExecSummary(audit, scorecard) {
  const issues = sortedActionableIssues(audit);
  const critical = issues.filter((i) => i.priority === 'critical');
  const warnings = issues.filter((i) => i.priority === 'warning');
  const used = new Set();
  const take = (list, n, why) => {
    const out = [];
    for (const i of list) {
      if (out.length >= n) break;
      const k = dedupeKey(i);
      if (used.has(k)) continue;
      used.add(k);
      out.push(toAction(i, why));
    }
    return out;
  };

  const fixFirst = take(critical, 3, 'Critical issue — biggest score/ranking risk.');
  if (fixFirst.length < 3) fixFirst.push(...take(warnings, 3 - fixFirst.length, 'Highest-impact warning.'));

  const fixNext = take(warnings, 3, 'Warning — fix after the critical items.');
  if (fixNext.length < 3 && scorecard) {
    const weak = scorecard.elements
      .filter((e) => e.score !== null && e.score < 8)
      .sort((a, b) => a.score - b.score);
    for (const e of weak) {
      if (fixNext.length >= 3) break;
      const k = 'element:' + e.id;
      if (used.has(k)) continue;
      used.add(k);
      fixNext.push({
        title: `Improve ${e.id} ${e.title} (${e.score}/10)`,
        priority: 'warning',
        detail: ELEMENT_GUIDELINES[e.id] || '',
        count: 1, checkId: null, why: 'Weakest scored scorecard element.',
      });
    }
  }

  const buildOut = [];
  if (scorecard) {
    const gaps = scorecard.elements.filter((e) => e.score === null);
    for (const e of gaps) {
      if (buildOut.length >= 3) break;
      buildOut.push({
        title: `Measure ${e.id} ${e.title} (${e.status === 'manual' ? 'manual data, no score yet' : e.status === 'not-tested' ? 'Not Tested' : 'Unavailable'})`,
        priority: 'build',
        detail: e.manualKey
          ? 'Add manual data with source + date in the panel below to score this element honestly.'
          : (ELEMENT_GUIDELINES[e.id] || ''),
        count: 1, checkId: null, why: 'Unscored element — closing the data gap comes before optimising it.',
      });
    }
  }
  if (buildOut.length < 3) buildOut.push(...take(warnings, 3 - buildOut.length, 'Remaining improvement.'));

  return { fixFirst, fixNext, buildOut, total: fixFirst.length + fixNext.length + buildOut.length };
}

/**
 * Section 06 preview: 90-day roadmap grouped from real issues.
 * Days 1–30 critical/foundation, 31–60 warnings/authority,
 * 61–90 build-out (remaining warnings + unscored elements).
 */
export function buildRoadmapPreview(audit, scorecard) {
  const issues = sortedActionableIssues(audit);
  const critical = issues.filter((i) => i.priority === 'critical');
  const warnings = issues.filter((i) => i.priority === 'warning');
  const authorityChecks = new Set(['localbusiness-schema', 'localbusiness-schema-complete', 'business-address-visible', 'phone-visible', 'maps-embed', 'opening-hours', 'service-location-pages', 'external-citations', 'author-signals', 'credentials-signals', 'trust-pages']);
  const authorityWarnings = warnings.filter((i) => authorityChecks.has(i.checkId));
  const otherWarnings = warnings.filter((i) => !authorityChecks.has(i.checkId));

  const phase = (days, title, items, note) => ({
    days, title, note,
    actions: items.slice(0, 8).map((i) => (i.title ? i : toAction(i, ''))),
    moreCount: Math.max(0, items.length - 8),
  });

  const unscored = (scorecard?.elements || [])
    .filter((e) => e.score === null)
    .map((e) => ({
      title: `Measure & improve ${e.id} ${e.title}`,
      priority: 'build',
      detail: e.manualKey ? 'Enter manual data (source + date) and act on the gap.' : (ELEMENT_GUIDELINES[e.id] || ''),
      count: 1, checkId: null, why: '',
    }));

  return [
    phase('Days 1–30', 'Fix critical & foundation', critical,
      'Critical issues and technical foundation first — these block indexing, trust or conversions.'),
    phase('Days 31–60', 'Warnings, authority & local', [...authorityWarnings, ...otherWarnings.slice(0, Math.max(0, 8 - authorityWarnings.length))],
      'Warnings plus authority/local signals (schema, NAP, E-E-A-T, citations) once the foundation is clean.'),
    phase('Days 61–90', 'Build out & measure', [...otherWarnings.slice(Math.max(0, 8 - authorityWarnings.length)), ...unscored],
      'Remaining improvements and the currently Unavailable/Not Tested elements — measure them, then optimise.'),
  ];
}
