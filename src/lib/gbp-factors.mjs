// GBP audit model (Phase 3, 2026-12-26): 24 GMB factors + 11 metrics from
// docs/audit-templates-analysis.md section 7. All values are MANUAL entry —
// never verified from Google. Score = YES / (YES + NO); Not Checked excluded.

export const GBP_FACTORS = [
  'Listing Verified & Live', 'Business Name', 'Business Description', 'Address',
  'Phone Number', 'Website Link', 'Appointment Link', 'Primary Category',
  'Secondary Categories', 'Opening Date', 'Operating Hours', 'Payments Accepted',
  'Services Added', 'Service Areas Added', 'Products Added', 'NAP Added & Complete',
  'Attributes Added', 'Call History On', 'Messaging On', 'Cover Photo',
  'Profile Photo', 'General Photos', 'Real Photos', 'Geo-Tagged Photos',
].map((label) => ({ id: label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''), label }));

export const GBP_METRICS = [
  { id: 'photosQuantity', label: 'Photos Quantity', type: 'count' },
  { id: 'lastPhotoUpdated', label: 'Last Photo Updated', type: 'date' },
  { id: 'totalPosts', label: 'Total Posts', type: 'count' },
  { id: 'lastPostDate', label: 'Last Post Date', type: 'date' },
  { id: 'totalReviews', label: 'Total Reviews', type: 'count' },
  { id: 'lastReviewDate', label: 'Last Review Date', type: 'date' },
  { id: 'responseRate', label: 'Response Rate %', type: 'percent' },
  { id: 'lastResponseDate', label: 'Last Response Date', type: 'date' },
  { id: 'negativeReviews', label: 'Negative Reviews', type: 'count' },
  { id: 'negativeRespondedPct', label: '% Negative Responded', type: 'percent' },
  { id: 'positiveRespondedPct', label: '% Positive Responded', type: 'percent' },
];

export const GBP_MANUAL_LABEL = 'Manually entered — not verified from Google';

const STATUSES = ['yes', 'no', 'not-checked'];
export function normalizeFactorStatus(v) {
  const s = String(v ?? '').trim().toLowerCase().replace(/[\s_]+/g, '-');
  if (s === 'yes' || s === 'y' || s === 'true') return 'yes';
  if (s === 'no' || s === 'n' || s === 'false') return 'no';
  return 'not-checked';
}

// Accepts array of {id|label,status,notes} or object map id->{status,notes}|status.
// Always returns all 24 factors in template order; unknown ids dropped.
export function normalizeGbpFactors(input) {
  const byId = {};
  if (Array.isArray(input)) {
    for (const f of input) {
      if (!f || typeof f !== 'object') continue;
      const match = GBP_FACTORS.find((x) => x.id === f.id || x.label === f.label || x.label === f.name);
      if (match) byId[match.id] = f;
    }
  } else if (input && typeof input === 'object') {
    for (const [k, v] of Object.entries(input)) {
      byId[k] = (v && typeof v === 'object') ? v : { status: v };
    }
  }
  return GBP_FACTORS.map((f) => ({
    id: f.id, label: f.label,
    status: normalizeFactorStatus(byId[f.id]?.status),
    notes: String(byId[f.id]?.notes ?? '').trim(),
  }));
}

export function gbpFactorScore(factors) {
  const list = normalizeGbpFactors(factors);
  const yes = list.filter((f) => f.status === 'yes').length;
  const no = list.filter((f) => f.status === 'no').length;
  const notChecked = list.length - yes - no;
  const checked = yes + no;
  return {
    yes, no, notChecked, checked, total: list.length,
    score: checked ? Math.round((yes / checked) * 100) : null,
    label: 'Manual checklist score (YES ÷ (YES + NO), Not Checked excluded)',
  };
}

// Returns { errors, cleaned } — cleaned holds only entered, valid metrics.
// Empty = not entered (never defaulted to 0 / fake).
export function validateGbpMetrics(input = {}, today = new Date()) {
  const errors = [];
  const cleaned = {};
  const src = (input && typeof input === 'object') ? input : {};
  for (const m of GBP_METRICS) {
    const raw = src[m.id];
    if (raw === undefined || raw === null || String(raw).trim() === '') continue;
    if (m.type === 'date') {
      const v = String(raw).trim();
      const d = new Date(v + (v.length === 10 ? 'T00:00:00' : ''));
      if (isNaN(d)) { errors.push(`${m.label}: enter a valid date.`); continue; }
      if (d > today) { errors.push(`${m.label}: date cannot be in the future.`); continue; }
      cleaned[m.id] = v.slice(0, 10);
    } else {
      const n = Number(raw);
      if (!Number.isFinite(n) || n < 0) { errors.push(`${m.label}: enter a number 0 or more.`); continue; }
      if (m.type === 'percent' && n > 100) { errors.push(`${m.label}: percentage cannot exceed 100.`); continue; }
      cleaned[m.id] = m.type === 'count' ? Math.round(n) : Math.round(n * 10) / 10;
    }
  }
  // Cross-checks only when both sides were actually entered.
  if (cleaned.negativeReviews != null && cleaned.totalReviews != null
      && cleaned.negativeReviews > cleaned.totalReviews) {
    errors.push('Negative Reviews cannot exceed Total Reviews.');
    delete cleaned.negativeReviews;
  }
  return { errors, cleaned };
}

export function gbpMetricsList(metrics = {}) {
  return GBP_METRICS.map((m) => ({
    ...m,
    value: (metrics && metrics[m.id] !== undefined && metrics[m.id] !== null && metrics[m.id] !== '')
      ? metrics[m.id] : null,
  }));
}
