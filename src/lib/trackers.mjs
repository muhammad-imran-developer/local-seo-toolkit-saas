// Phase 4: Citations + Off-Page tracker model (pure, unit-testable).
// Persistence rides the existing businessProfiles cloud-sync collection:
// one row per client (+ optional project) with type 'citations-tracker' or
// 'offpage-tracker' and an `entries` array in the row's data jsonb.
// No DB migration, no auto submission — tracking only.

export const TRACKER_STATUSES = ['Not Started', 'Submitted', 'Live', 'Rejected', 'Needs Attention'];
export const NAP_STATES = ['Match', 'Mismatch', 'Not checked'];
export const CITATIONS_TRACKER_TYPE = 'citations-tracker';
export const OFFPAGE_TRACKER_TYPE = 'offpage-tracker';
export const OFFPAGE_CATEGORIES = [
  'Foundational Links', 'Local Citations', 'Social Signals', 'Forums',
  'Google Stack / Cloud / Podcast', 'Blog Comments', 'Guest Posts',
  'Article Marketing', 'Slides / Document Sharing',
];

const str = (v) => (v == null ? '' : String(v).trim());

export function isValidHttpUrl(v) {
  if (!str(v)) return false;
  try {
    const u = new URL(str(v));
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch { return false; }
}

export function isValidDate(v) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(str(v))) return false;
  const d = new Date(`${str(v)}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === str(v);
}

// Validate + clean one tracker entry. kind: 'citations' | 'offpage'.
// Returns { errors: string[], entry } — entry is always a cleaned object;
// callers must not save when errors is non-empty.
export function validateTrackerEntry(input, kind) {
  const errors = [];
  const e = { ...(input || {}) };
  e.siteName = str(e.siteName);
  e.status = TRACKER_STATUSES.includes(e.status) ? e.status : 'Not Started';
  e.submissionDate = str(e.submissionDate);
  e.liveUrl = str(e.liveUrl);
  e.notes = str(e.notes);
  if (!e.siteName) errors.push('Site name is required.');
  if (e.submissionDate && !isValidDate(e.submissionDate)) errors.push('Submission date must be a valid date (YYYY-MM-DD).');
  if (e.liveUrl && !isValidHttpUrl(e.liveUrl)) errors.push('Live URL must be a valid http(s) URL.');
  if (e.status === 'Live' && !e.liveUrl) errors.push('A Live entry needs its live URL.');
  if (kind === 'citations') {
    e.napConsistency = NAP_STATES.includes(e.napConsistency) ? e.napConsistency : 'Not checked';
    e.submissionUrl = str(e.submissionUrl);
    if (e.submissionUrl && !isValidHttpUrl(e.submissionUrl)) errors.push('Submission URL must be a valid http(s) URL.');
  } else {
    e.category = OFFPAGE_CATEGORIES.includes(e.category) ? e.category : 'Foundational Links';
    e.targetUrl = str(e.targetUrl);
    e.anchorText = str(e.anchorText);
    if (e.targetUrl && !isValidHttpUrl(e.targetUrl)) errors.push('Target URL must be a valid http(s) URL.');
    if (e.da === '' || e.da == null) e.da = null;
    else {
      const da = Number(e.da);
      if (!Number.isFinite(da) || da < 0 || da > 100) { errors.push('DA must be a number between 0 and 100.'); e.da = null; }
      else e.da = Math.round(da);
    }
  }
  return { errors, entry: e };
}

export function newCitationEntry(site, id) {
  return {
    id, siteId: site.id || '', siteName: site.name || '', domain: site.domain || '',
    type: site.type || '', da: site.da ?? null, value: site.value || '',
    submissionUrl: site.submissionUrl || '', reachability: site.reachability || 'unverified',
    status: 'Not Started', submissionDate: '', liveUrl: '',
    napConsistency: 'Not checked', notes: '',
    addedAt: new Date().toISOString(),
  };
}

export function newOffpageEntry(seed, category, id) {
  return {
    id, siteId: seed.id || '', siteName: seed.name || '', domain: seed.domain || '',
    category, targetUrl: seed.url || '', da: seed.da ?? null, anchorText: '',
    reachability: seed.reachability || 'unverified',
    status: 'Not Started', submissionDate: '', liveUrl: '', notes: '',
    addedAt: new Date().toISOString(),
  };
}

// Immutable CRUD over an entries array.
export function addEntry(entries, entry) {
  return [entry, ...(entries || [])];
}
export function updateEntry(entries, id, patch) {
  return (entries || []).map((e) => (e.id === id ? { ...e, ...patch } : e));
}
export function removeEntry(entries, id) {
  return (entries || []).filter((e) => e.id !== id);
}
export function hasSite(entries, siteId) {
  return !!siteId && (entries || []).some((e) => e.siteId === siteId);
}

export function trackerProgress(entries) {
  const list = entries || [];
  const byStatus = Object.fromEntries(TRACKER_STATUSES.map((s) => [s, 0]));
  for (const e of list) if (byStatus[e.status] != null) byStatus[e.status] += 1;
  const total = list.length;
  const live = byStatus.Live;
  const submitted = byStatus.Submitted;
  return {
    total, live, submitted, byStatus,
    livePct: total ? Math.round((live / total) * 100) : 0,
    submittedOrLivePct: total ? Math.round(((live + submitted) / total) * 100) : 0,
  };
}

export function offpageSummary(entries) {
  const byCategory = {};
  for (const c of OFFPAGE_CATEGORIES) byCategory[c] = { total: 0, live: 0, submitted: 0 };
  for (const e of entries || []) {
    const bucket = byCategory[e.category] || (byCategory[e.category] = { total: 0, live: 0, submitted: 0 });
    bucket.total += 1;
    if (e.status === 'Live') bucket.live += 1;
    if (e.status === 'Submitted') bucket.submitted += 1;
  }
  return { byCategory, progress: trackerProgress(entries) };
}

// Find the tracker row for a client (+ optional project) among
// businessProfiles rows. projectId '' matches the client-level tracker.
export function findTrackerRow(rows, type, clientId, projectId) {
  return (rows || []).find((r) => r.type === type && r.clientId === clientId
    && (r.projectId || '') === (projectId || '')) || null;
}

export function isTrackerRow(row) {
  return row && (row.type === CITATIONS_TRACKER_TYPE || row.type === OFFPAGE_TRACKER_TYPE);
}
