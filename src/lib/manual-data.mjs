// Manual audit data (Phase 2, 2026-12-26): user-entered data for scorecard
// elements the crawler cannot measure (AI visibility, backlinks/authority,
// social, SERP features, cannibalization, CWV, GBP override, competitor gap).
//
// Honesty rules:
//   - Every field is optional. An empty entry is dropped entirely, so the
//     element stays Unavailable — never a fake score.
//   - A manual SCORE (0–10) only counts when source + date are also given;
//     validation blocks saving a score without them, and the live preview
//     strips such a score so it never shows as "Manual scored".
//   - Raw metrics without a score are stored and shown as findings only;
//     they are never converted into an invented /10 (see scorecard.mjs).
//
// Shape: { [manualKey]: { score?, source?, date?, note?, ...flatMetrics } }
// Metric keys are flat strings/numbers so scorecard findings render cleanly.

export const SOCIAL_PLATFORMS = ['LinkedIn', 'Facebook', 'Instagram', 'X', 'YouTube', 'TikTok'];
export const SERP_FEATURES = [
  ['featuredSnippet', 'Featured snippet'],
  ['peopleAlsoAsk', 'People Also Ask'],
  ['localPack', 'Local Pack / Map Pack'],
  ['aiOverview', 'AI Overview'],
  ['sitelinks', 'Sitelinks'],
  ['imagePack', 'Image pack'],
  ['videoResults', 'Video results'],
  ['faqRichResult', 'FAQ rich result'],
  ['reviewsStars', 'Review stars'],
  ['knowledgePanel', 'Knowledge panel'],
];

// Field config per manualKey: drives the entry panel UI and validation.
// type: 'number' | 'text' | 'textarea' | 'select'
export const MANUAL_SECTIONS = [
  {
    key: 'aiVisibility', element: '3.1', title: 'AI visibility (GEO)',
    hint: 'Check AI Overviews, ChatGPT and Perplexity for your main queries and record whether this business is cited.',
    fields: [
      { name: 'aiOverviewPresent', label: 'AI Overview present for main query?', type: 'select', options: [['', 'Not checked'], ['yes', 'Yes'], ['no', 'No']] },
      { name: 'chatgptCitations', label: 'ChatGPT citations (notes)', type: 'textarea', placeholder: 'e.g. Cited for "rodent control renton" on 2026-12-26, not cited for "rat removal near me"' },
      { name: 'perplexityCitations', label: 'Perplexity citations (notes)', type: 'textarea', placeholder: 'e.g. Listed as source #3 for main query' },
    ],
  },
  {
    key: 'competitorContentGap', element: '3.6', title: 'Competitor content gap',
    hint: 'From Semrush/Ahrefs: ranking keywords and top pages competitors have that this site does not.',
    fields: [
      { name: 'gapKeywords', label: 'Gap keywords count (optional)', type: 'number', min: 0 },
      { name: 'note', label: 'Gap notes', type: 'textarea', placeholder: 'e.g. Competitor ranks for 42 keywords we miss; biggest gaps: …' },
    ],
  },
  {
    key: 'gbp', element: '3.5', title: 'Google Business Profile (manual score override)',
    hint: 'Optional override of the website-side local score, e.g. after reviewing the actual GBP listing (reviews, photos, posts).',
    fields: [
      { name: 'note', label: 'GBP notes', type: 'textarea', placeholder: 'e.g. 4.8 stars, 212 reviews, photos current, posts weekly' },
    ],
  },
  {
    key: 'coreWebVitals', element: '2.8', title: 'Core Web Vitals (manual metrics)',
    hint: 'From PageSpeed Insights (field data preferred). LCP/INP/TTFB in milliseconds or seconds as shown by the source; CLS is unitless.',
    fields: [
      { name: 'lcp', label: 'LCP', type: 'text', placeholder: 'e.g. 2.4s' },
      { name: 'inp', label: 'INP', type: 'text', placeholder: 'e.g. 180ms' },
      { name: 'cls', label: 'CLS', type: 'number', min: 0, step: '0.01', placeholder: 'e.g. 0.08' },
      { name: 'ttfb', label: 'TTFB', type: 'text', placeholder: 'e.g. 0.6s' },
    ],
  },
  {
    key: 'inboundLinks', element: '4.1', title: 'Backlinks',
    hint: 'From Ahrefs / Semrush / Moz backlink report.',
    fields: [
      { name: 'totalBacklinks', label: 'Total backlinks', type: 'number', min: 0 },
      { name: 'toxicLinks', label: 'Toxic links', type: 'number', min: 0 },
      { name: 'lost90d', label: 'Lost (last 90 days)', type: 'number', min: 0 },
      { name: 'gained90d', label: 'Gained (last 90 days)', type: 'number', min: 0 },
    ],
  },
  {
    key: 'rootDomains', element: '4.2', title: 'Referring / root domains',
    hint: 'Unique domains linking to this site.',
    fields: [
      { name: 'referringDomains', label: 'Referring domains', type: 'number', min: 0 },
    ],
  },
  {
    key: 'authority', element: '4.3', title: 'Domain authority & trust',
    hint: 'DR (Ahrefs), DA (Moz), Authority Score (Semrush) — enter whichever you have.',
    fields: [
      { name: 'domainRating', label: 'DR — Domain Rating (Ahrefs, 0–100)', type: 'number', min: 0, max: 100 },
      { name: 'domainAuthority', label: 'DA — Domain Authority (Moz, 0–100)', type: 'number', min: 0, max: 100 },
      { name: 'authorityScore', label: 'Authority Score (Semrush, 0–100)', type: 'number', min: 0, max: 100 },
    ],
  },
  {
    key: 'social', element: '4.5', title: 'Social media signals',
    hint: 'Followers and typical engagement per platform, from the profiles themselves or a social tool.',
    fields: SOCIAL_PLATFORMS.flatMap((p) => {
      const id = p.toLowerCase().replace(/[^a-z]/g, '');
      return [
        { name: `${id}Followers`, label: `${p} followers`, type: 'number', min: 0, platform: p },
        { name: `${id}Engagement`, label: `${p} engagement`, type: 'text', platform: p, placeholder: 'e.g. 2.1% or ~40 likes/post' },
      ];
    }),
  },
  {
    key: 'competitiveLinkGap', element: '4.6', title: 'Competitive link gap',
    hint: 'Strongest competitor authority numbers, for comparison with this site.',
    fields: [
      { name: 'competitorName', label: 'Competitor name / domain', type: 'text' },
      { name: 'competitorDR', label: 'Competitor DR (0–100)', type: 'number', min: 0, max: 100 },
      { name: 'competitorRootDomains', label: 'Competitor root domains', type: 'number', min: 0 },
      { name: 'competitorBacklinks', label: 'Competitor backlinks', type: 'number', min: 0 },
      { name: 'note', label: 'Link gap notes', type: 'textarea', placeholder: 'e.g. Competitor has links from 3 local news sites we lack' },
    ],
  },
  {
    key: 'serpFeatures', element: '1.12', title: 'SERP features owned / opportunity',
    hint: 'For the main queries: mark each feature Owned (this site appears), Opportunity (feature shows, site absent) or leave Not checked.',
    fields: SERP_FEATURES.map(([name, label]) => ({
      name, label, type: 'select',
      options: [['', 'Not checked'], ['owned', 'Owned'], ['opportunity', 'Opportunity'], ['absent', 'Not present in SERP']],
    })),
  },
  {
    key: 'cannibalization', element: '1.11', title: 'Keyword cannibalization',
    hint: 'From Search Console / Semrush: keywords where 2+ of your own pages compete.',
    fields: [
      { name: 'note', label: 'Competing page pairs (notes)', type: 'textarea', placeholder: 'e.g. "rodent control renton": / and /services/rodent-control/ both ranking, positions 6 and 11' },
    ],
  },
];

export const MANUAL_SECTION_BY_KEY = Object.fromEntries(MANUAL_SECTIONS.map((s) => [s.key, s]));

const isBlank = (v) => v === null || v === undefined || (typeof v === 'string' && v.trim() === '');

/**
 * Validate + clean a manualData object (form state: values may be strings).
 * Returns { errors: string[], cleaned } where cleaned drops empty entries
 * and coerces numeric fields to numbers. A score without source+date is an
 * error (the score is kept out of `cleaned` until fixed).
 */
export function validateManualData(input) {
  const errors = [];
  const cleaned = {};
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { errors, cleaned };
  const today = new Date(); today.setHours(23, 59, 59, 999);

  for (const section of MANUAL_SECTIONS) {
    const raw = input[section.key];
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const entry = {};

    for (const field of section.fields) {
      const v = raw[field.name];
      if (isBlank(v)) continue;
      if (field.type === 'number') {
        const n = Number(v);
        if (!Number.isFinite(n)) { errors.push(`${section.title}: "${field.label}" must be a number.`); continue; }
        if (field.min != null && n < field.min) { errors.push(`${section.title}: "${field.label}" cannot be below ${field.min}.`); continue; }
        if (field.max != null && n > field.max) { errors.push(`${section.title}: "${field.label}" cannot be above ${field.max}.`); continue; }
        entry[field.name] = n;
      } else if (field.type === 'select') {
        const allowed = field.options.map(([val]) => val);
        if (!allowed.includes(String(v))) { errors.push(`${section.title}: "${field.label}" has an invalid value.`); continue; }
        entry[field.name] = String(v);
      } else {
        entry[field.name] = String(v).trim().slice(0, 2000);
      }
    }
    // Free note on sections without an explicit note field is still allowed.
    if (!section.fields.some((f) => f.name === 'note') && !isBlank(raw.note)) {
      entry.note = String(raw.note).trim().slice(0, 2000);
    }

    const hasScore = !isBlank(raw.score);
    let score = null;
    if (hasScore) {
      score = Number(raw.score);
      if (!Number.isFinite(score) || score < 0 || score > 10) {
        errors.push(`${section.title}: manual score must be between 0 and 10.`);
        score = null;
      }
    }
    const source = isBlank(raw.source) ? '' : String(raw.source).trim().slice(0, 300);
    const date = isBlank(raw.date) ? '' : String(raw.date).trim();
    if (date) {
      const d = new Date(date + 'T00:00:00');
      if (Number.isNaN(d.getTime())) errors.push(`${section.title}: date is not a valid date.`);
      else if (d > today) errors.push(`${section.title}: date cannot be in the future.`);
    }
    if (score !== null && (!source || !date)) {
      errors.push(`${section.title}: a manual score needs both a source and a date before it can count as Manual scored. Add them, or clear the score to save metrics only.`);
      score = null; // never let an unsourced score into cleaned data
    }

    if (score !== null) entry.score = Math.round(score * 10) / 10;
    if (source) entry.source = source;
    if (date) entry.date = date;
    if (Object.keys(entry).length > 0) cleaned[section.key] = entry;
  }
  return { errors, cleaned };
}

/**
 * Data safe for the live scorecard preview: same cleaning as validation,
 * but errors are ignored — an unsourced/invalid score is simply stripped,
 * so the preview never shows a Manual score that could not be saved.
 */
export function manualDataForPreview(input) {
  return validateManualData(input).cleaned;
}

/** True when an entry carries a countable manual score (score+source+date). */
export function isManualScored(entry) {
  return !!entry && typeof entry.score === 'number' && !!entry.source && !!entry.date;
}
