// 32-element Master SEO Audit scorecard model (Phase 1, 2026-12-26).
//
// Elements/groups/numbering follow docs/audit-templates-analysis.md §3
// (Master SEO Audit 2026 template). Template numbering gaps are preserved
// and labelled, never silently renumbered:
//   - Section 01 runs 1.1–1.9, then 1.11, 1.12 (1.10 missing in template;
//     the scorecard's 12th Content element, NoFollow/Sponsored, sits there).
//   - Section 03 runs 3.1, 3.2, 3.3, 3.5, 3.6 (3.4 missing in template).
//   - Section 04 runs 4.1, 4.2, 4.3, 4.5, 4.6 (4.4 missing in template).
//   - Section 05 is missing in the template; Section 06 is the 90-day roadmap.
//
// Scoring honesty rules:
//   - Measured elements score /10 from mapped audit checks:
//     score = 10 x (sum earned / sum possible) over mapped checks that
//     actually ran. Not Tested checks contribute nothing to either side.
//   - If no mapped check ran, score is null (never a fake /10) and status
//     is 'not-tested' (checks exist but did not run) or 'unavailable'
//     (needs paid/manual data).
//   - Manual elements score ONLY when manualData supplies an explicit
//     score (0–10) with source/date; labelled 'manual'. Raw metrics without
//     a score are listed in findings but never converted into a fake score.
//   - RAG: red < 4, amber 4–7.9, green >= 8.
//   - The template group weights (26/12/Growing/40) are recorded for the
//     report layout only; they do NOT change the toolkit overall formula
//     (30 Technical / 30 On-Page / 20 Content / 20 Local).

export const SCORECARD_GROUPS = [
  { id: 'content', number: '01', title: 'Content & On-Page', templateWeight: '26%' },
  { id: 'technical', number: '02', title: 'Technical & Indexing', templateWeight: '12%' },
  { id: 'ai', number: '03', title: 'AI Search — GEO · AEO · Local', templateWeight: 'Growing' },
  { id: 'linking', number: '04', title: 'Linking & Authority', templateWeight: '40%' },
];

// checkIds reference src/lib/seo/issue-labels.mjs registry entries.
// manualKey references manualData keys (see MANUAL_KEYS).
export const SCORECARD_ELEMENTS = [
  // ---- 01 Content & On-Page (12)
  { id: '1.1', group: 'content', title: 'Keyword Focus & Topical Authority',
    checks: ['keyword-in-title', 'keyword-in-h1', 'keyword-in-url', 'keyword-first-100-words', 'duplicate-h1', 'question-headings'] },
  { id: '1.2', group: 'content', title: 'URL Structure',
    checks: ['clean-url-structure', 'url-uppercase', 'url-query-params', 'duplicate-url-variants', 'keyword-in-url'] },
  { id: '1.3', group: 'content', title: 'Title Tags',
    checks: ['title-present', 'title-length', 'duplicate-titles', 'title-same-as-h1', 'brand-in-title', 'keyword-in-title'] },
  { id: '1.4', group: 'content', title: 'Meta Description Tags',
    checks: ['meta-description-present', 'meta-description-length', 'duplicate-meta-descriptions', 'multiple-meta-descriptions'] },
  { id: '1.5', group: 'content', title: 'Schema & Structured Data',
    checks: ['structured-data-present', 'schema-inventory', 'json-ld-valid', 'localbusiness-schema', 'localbusiness-schema-complete'] },
  { id: '1.6', group: 'content', title: 'Heading Tags (H1–H6)',
    checks: ['exactly-one-h1', 'h2-present', 'heading-hierarchy', 'title-same-as-h1', 'duplicate-h1', 'keyword-in-h1'] },
  { id: '1.7', group: 'content', title: 'Content Quality & E-E-A-T',
    checks: ['thin-content', 'average-word-count', 'duplicate-content', 'author-signals', 'content-freshness', 'credentials-signals', 'external-citations'] },
  { id: '1.8', group: 'content', title: 'Internal Linking & Anchor Text',
    checks: ['internal-linking-coverage', 'pages-link-internally', 'generic-anchor-text', 'excessive-links-per-page', 'sitemap-orphans'] },
  { id: '1.9', group: 'content', title: 'Image Optimisation & Alt Tags',
    checks: ['image-alt-text', 'image-generic-filenames', 'image-oversized', 'image-modern-format', 'image-lazy-loading', 'image-dimensions'] },
  { id: '1.10', group: 'content', title: 'NoFollow / Sponsored Tags',
    note: 'Template gap: section 1.10 is missing in the Master template; this element comes from its scorecard list.',
    checks: ['nofollow-sponsored-counts', 'broken-external-links'] },
  { id: '1.11', group: 'content', title: 'Keyword Cannibalization',
    manualKey: 'cannibalization',
    manualHint: 'Needs ranking data (Search Console / Semrush / Ahrefs): competing pages per keyword. Enter a manual score with source + date.' },
  { id: '1.12', group: 'content', title: 'SERP Feature Opportunities',
    manualKey: 'serpFeatures',
    manualHint: 'Needs SERP data: featured snippets, People Also Ask, Local Pack and AI Overview presence owned vs available. Enter a manual score with source + date.' },
  // ---- 02 Technical & Indexing (10)
  { id: '2.1', group: 'technical', title: 'Mobile SEO & Mobile-First Indexing',
    checks: ['mobile-viewport', 'html-lang'] },
  { id: '2.2', group: 'technical', title: 'Site Architecture & Crawl Depth',
    checks: ['crawl-depth', 'sitemap-orphans', 'internal-linking-coverage', 'clean-url-structure'] },
  { id: '2.3', group: 'technical', title: 'Page Exclusions (robots.txt / NoIndex)',
    checks: ['robots-txt', 'robots-blocks-all', 'no-noindex', 'robots-no-sitemap-ref'] },
  { id: '2.4', group: 'technical', title: 'XML Sitemap & Page Inclusions',
    checks: ['xml-sitemap', 'image-sitemap', 'sitemap-noindex-redirect', 'sitemap-orphans'] },
  { id: '2.5', group: 'technical', title: 'URL Redirects (301 / 302)',
    checks: ['redirect-chains', 'redirect-loops', 'redirect-types', 'http-to-https-redirect'] },
  { id: '2.6', group: 'technical', title: 'Duplicate Content & Canonicals',
    checks: ['canonical-present', 'single-canonical', 'canonical-self', 'canonical-targets-live', 'duplicate-content', 'duplicate-url-variants'] },
  { id: '2.7', group: 'technical', title: 'Broken Links & Crawl Errors',
    checks: ['broken-internal-links', 'broken-external-links', 'healthy-status-code'] },
  { id: '2.8', group: 'technical', title: 'Core Web Vitals (LCP / INP / CLS)',
    manualKey: 'coreWebVitals',
    manualHint: 'Needs PageSpeed Insights field/lab data (LCP, INP, CLS, TTFB). Enter a manual score with source + date, or run the PageSpeed tool.' },
  { id: '2.9', group: 'technical', title: 'Code Validation & Security',
    checks: ['https-enabled', 'ssl-validity', 'mixed-content', 'json-ld-valid'] },
  { id: '2.10', group: 'technical', title: 'Analytics Setup (GA4 / GTM)',
    checks: ['analytics-tags'] },
  // ---- 03 AI Search — GEO · AEO · Local (5; 3.4 missing in template)
  { id: '3.1', group: 'ai', title: 'AI Overview Visibility (GEO)',
    manualKey: 'aiVisibility',
    manualHint: 'Needs AI-search tracking (AI Overviews, ChatGPT, Perplexity citations). Enter a manual score with source + date.' },
  { id: '3.2', group: 'ai', title: 'Answer Engine Optimisation (AEO)',
    checks: ['faq-section', 'question-headings', 'direct-answer-structure', 'schema-inventory'] },
  { id: '3.3', group: 'ai', title: 'E-E-A-T & Author Signals',
    checks: ['author-signals', 'trust-pages', 'legal-pages', 'credentials-signals', 'external-citations', 'content-freshness'] },
  { id: '3.5', group: 'ai', title: 'Local SEO & Google Business Profile',
    manualKey: 'gbp',
    manualHint: 'Website-side local signals are measured; full GBP data (reviews, photos, posts) needs manual entry.',
    checks: ['localbusiness-schema', 'localbusiness-schema-complete', 'business-address-visible', 'phone-visible', 'maps-embed', 'opening-hours', 'service-location-pages', 'trust-pages'] },
  { id: '3.6', group: 'ai', title: 'Competitor Content Gap',
    manualKey: 'competitorContentGap',
    manualHint: 'Needs competitor keyword data (ranking keywords, top-10 pages, gap keywords vs 2 competitors). Enter a manual score with source + date.' },
  // ---- 04 Linking & Authority (5; 4.4 missing in template)
  { id: '4.1', group: 'linking', title: 'Inbound Followed Links',
    manualKey: 'inboundLinks',
    manualHint: 'Needs backlink data (Ahrefs / Semrush / Moz): total backlinks, toxic links, lost/gained. Enter a manual score with source + date.' },
  { id: '4.2', group: 'linking', title: 'Linking Root Domains',
    manualKey: 'rootDomains',
    manualHint: 'Needs referring-domain data vs competitors. Enter a manual score with source + date.' },
  { id: '4.3', group: 'linking', title: 'Domain Authority & Trust',
    manualKey: 'authority',
    manualHint: 'Needs DR / DA / Authority Score from Ahrefs, Moz or Semrush. Enter a manual score with source + date.' },
  { id: '4.5', group: 'linking', title: 'Social Media Signals',
    manualKey: 'social',
    manualHint: 'Needs per-platform followers/engagement (LinkedIn, Facebook, Instagram, X, YouTube, TikTok). Enter a manual score with source + date.' },
  { id: '4.6', group: 'linking', title: 'Competitive Link Gap',
    manualKey: 'competitiveLinkGap',
    manualHint: 'Needs competitor DR, root domains, backlinks, traffic and AI-presence comparison. Enter a manual score with source + date.' },
];

export const SCORECARD_GAPS = [
  { id: '1.10', note: 'Section 1.10 is missing in the Master template (sections jump 1.9 → 1.11). The NoFollow/Sponsored element from the template scorecard list is shown at 1.10.' },
  { id: '3.4', note: 'Section 3.4 is missing in the Master template (sections jump 3.3 → 3.5). No element is invented for it.' },
  { id: '4.4', note: 'Section 4.4 is missing in the Master template (sections jump 4.3 → 4.5). No element is invented for it.' },
  { id: '05', note: 'Section 05 is missing in the Master template (sections jump 04 → 06).' },
  { id: '06', note: 'Section 06 in the Master template is the 90-Day Implementation Roadmap (Days 1–30 / 31–60 / 61–90), not a scored element.' },
];

export const MANUAL_KEYS = [
  'cannibalization', 'serpFeatures', 'coreWebVitals', 'aiVisibility', 'gbp',
  'competitorContentGap', 'inboundLinks', 'rootDomains', 'authority', 'social',
  'competitiveLinkGap',
];

export function ragFor(score) {
  if (score === null || score === undefined || Number.isNaN(score)) return null;
  if (score < 4) return 'red';
  if (score < 8) return 'amber';
  return 'green';
}

const round1 = (n) => Math.round(n * 10) / 10;

// Normalize one manualData entry: number, or { score, source, date, note, ...metrics }.
function manualEntry(manualData, key) {
  if (!manualData || typeof manualData !== 'object' || !key) return null;
  const raw = manualData[key];
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? { score: Math.max(0, Math.min(10, raw)), source: '', date: '', note: '', metrics: {} } : null;
  }
  if (typeof raw !== 'object') return null;
  const { score, source, date, note, ...metrics } = raw;
  const hasScore = typeof score === 'number' && Number.isFinite(score);
  const hasMetrics = Object.values(metrics).some((v) => v !== null && v !== undefined && v !== '');
  if (!hasScore && !hasMetrics && !note) return null;
  return {
    score: hasScore ? Math.max(0, Math.min(10, score)) : null,
    source: String(source || ''), date: String(date || ''), note: String(note || ''),
    metrics,
  };
}

// Per-check earned fractions from the audit's score breakdown (preferred,
// exact points) with an issues-based fallback for old saved audits.
function checkFractions({ scoreBreakdown, issues }) {
  const map = new Map(); // checkId -> {earned, possible, fraction, name, status, source}
  const checks = (scoreBreakdown && scoreBreakdown.checks) || [];
  for (const c of checks) {
    if (!c || !c.checkId || !(c.possible > 0)) continue;
    map.set(c.checkId, {
      earned: c.earned, possible: c.possible,
      fraction: Math.max(0, Math.min(1, c.earned / c.possible)),
      name: c.name || c.checkId, status: c.status || '', source: 'breakdown',
    });
  }
  if (map.size > 0) return { map, derivedFrom: 'score-breakdown' };

  // Old audits: derive from stored issues. Passed site/page checks carry a
  // count; each failing issue is one affected page/unit. Approximate and
  // labelled as such — never presented as exact points.
  const byCheck = new Map();
  for (const issue of issues || []) {
    const id = issue && issue.checkId;
    if (!id) continue;
    if (!byCheck.has(id)) byCheck.set(id, { passUnits: 0, failUnits: 0, notTested: 0, name: issue.name || id });
    const entry = byCheck.get(id);
    if (issue.priority === 'passed') entry.passUnits += Math.max(1, Number(issue.count) || 1);
    else if (issue.priority === 'critical' || issue.priority === 'warning') entry.failUnits += 1;
    else if (issue.priority === 'not-tested') entry.notTested += 1;
  }
  for (const [id, e] of byCheck.entries()) {
    const total = e.passUnits + e.failUnits;
    if (total === 0) {
      map.set(id, { earned: 0, possible: 0, fraction: null, name: e.name, status: 'not-tested', source: 'issues' });
    } else {
      map.set(id, {
        earned: e.passUnits, possible: total, fraction: e.passUnits / total,
        name: e.name, status: e.failUnits === 0 ? 'passed' : 'warning', source: 'issues',
      });
    }
  }
  return { map, derivedFrom: map.size ? 'stored-issues' : 'none' };
}

/**
 * Build the 32-element scorecard.
 * Input: { issues, scoreBreakdown, manualData } — all optional.
 * manualData: { [manualKey]: number | { score, source, date, note, ...metrics } }
 */
export function buildScorecard({ issues = [], scoreBreakdown = null, manualData = null } = {}) {
  const { map, derivedFrom } = checkFractions({ scoreBreakdown, issues });
  const notTestedIds = new Set(
    (issues || []).filter((i) => i && i.priority === 'not-tested' && i.checkId).map((i) => i.checkId),
  );

  const elements = SCORECARD_ELEMENTS.map((def) => {
    const mapped = (def.checks || []).map((checkId) => ({ checkId, ...(map.get(checkId) || { fraction: null, source: 'none' }) }));
    const tested = mapped.filter((c) => c.fraction !== null && c.fraction !== undefined && c.possible > 0);
    const manual = manualEntry(manualData, def.manualKey);

    let score = null;
    let status;
    let calculation;
    const findings = [];

    if (manual && manual.score !== null) {
      score = round1(manual.score);
      status = 'manual';
      calculation = `Manual score ${score}/10 entered by user${manual.source ? ` (source: ${manual.source})` : ''}${manual.date ? ` on ${manual.date}` : ''}. Not measured by the crawler.`;
      if (manual.note) findings.push(manual.note);
      const metricText = Object.entries(manual.metrics)
        .filter(([, v]) => v !== null && v !== undefined && v !== '')
        .map(([k, v]) => `${k}: ${v}`).join(', ');
      if (metricText) findings.push(metricText);
      if (tested.length) findings.push(`Website-side measured checks also available (${tested.length}); manual score takes precedence for this element.`);
    } else if (tested.length > 0) {
      const earned = tested.reduce((sum, c) => sum + c.earned, 0);
      const possible = tested.reduce((sum, c) => sum + c.possible, 0);
      score = round1(10 * (earned / possible));
      status = 'measured';
      calculation = `10 × ${round1(earned)}/${round1(possible)} points from ${tested.length} mapped check(s) that ran`
        + (derivedFrom === 'stored-issues' ? ' (derived approximately from stored issues of an older audit)' : '')
        + `: ${tested.map((c) => `${c.checkId} ${round1(c.earned)}/${round1(c.possible)}`).join(', ')}.`;
      const failing = tested.filter((c) => c.fraction < 1);
      findings.push(failing.length
        ? `Needs work: ${failing.map((c) => c.name || c.checkId).join('; ')}.`
        : 'All mapped checks that ran passed.');
      const untested = mapped.filter((c) => !tested.includes(c));
      if (untested.length) findings.push(`Not tested / no data: ${untested.map((c) => c.checkId).join(', ')} (excluded from score).`);
      if (manual && manual.score === null) findings.push('Manual metrics entered without a score; measured score shown.');
    } else if (manual) {
      status = 'manual';
      calculation = 'Manual data entered without an explicit 0–10 score, so no score is invented. Add a score to rate this element.';
      if (manual.note) findings.push(manual.note);
      const metricText = Object.entries(manual.metrics)
        .filter(([, v]) => v !== null && v !== undefined && v !== '')
        .map(([k, v]) => `${k}: ${v}`).join(', ');
      if (metricText) findings.push(metricText);
    } else if ((def.checks || []).some((id) => notTestedIds.has(id) || map.has(id))) {
      status = 'not-tested';
      calculation = 'Mapped checks did not run in this audit (see Not Tested issues), so no score is given.';
      findings.push('Re-run the audit (or supply the missing input) to measure this element.');
    } else {
      status = 'unavailable';
      calculation = 'No measured checks and no manual data for this element, so no score is given (Unavailable — never faked).';
      if (def.manualHint) findings.push(def.manualHint);
    }

    return {
      id: def.id, group: def.group, title: def.title,
      ...(def.note ? { note: def.note } : {}),
      score, maxScore: 10, rag: ragFor(score), status,
      calculation, findings,
      checks: mapped.map((c) => ({
        checkId: c.checkId,
        tested: tested.includes(c),
        earned: c.possible > 0 ? round1(c.earned) : null,
        possible: c.possible > 0 ? round1(c.possible) : null,
        earnedFraction: c.fraction === null || c.fraction === undefined ? null : Math.round(c.fraction * 1000) / 1000,
      })),
      ...(def.manualKey ? { manualKey: def.manualKey } : {}),
    };
  });

  const groups = SCORECARD_GROUPS.map((g) => {
    const els = elements.filter((e) => e.group === g.id);
    const scored = els.filter((e) => e.score !== null);
    return {
      ...g,
      elementCount: els.length,
      scoredCount: scored.length,
      // Group % = average of scored elements only; unscored elements are
      // excluded and counted, never treated as zero.
      scorePercent: scored.length ? Math.round((scored.reduce((s, e) => s + e.score, 0) / (scored.length * 10)) * 100) : null,
      elements: els.map((e) => e.id),
    };
  });

  return {
    version: 1,
    derivedFrom,
    totalElements: elements.length,
    scoredElements: elements.filter((e) => e.score !== null).length,
    groups,
    elements,
    gaps: SCORECARD_GAPS,
    note: 'Element scores are /10 from mapped checks that actually ran (or labelled manual entry). '
      + 'Unavailable/Not Tested elements have no score. Template group weights are layout only and do not change the overall score formula.',
  };
}

/**
 * Scorecard for a saved audit record (new or old). Uses the stored
 * scorecard when present and no new manual data is supplied; otherwise
 * derives from stored scoreBreakdown/issues (old audits included).
 */
export function scorecardForAudit(audit, manualData = null) {
  if (!audit || typeof audit !== 'object') return buildScorecard({ manualData });
  const manual = manualData || audit.manualData || null;
  if (audit.scorecard && audit.scorecard.elements && !manualData) return audit.scorecard;
  return buildScorecard({
    issues: audit.issues || [],
    scoreBreakdown: audit.scoreBreakdown || null,
    manualData: manual,
  });
}
