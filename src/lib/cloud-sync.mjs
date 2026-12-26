// Pure cloud-sync helpers (no imports — unit-testable with plain Node).
// Contract with supabase/migrations/0001_init.sql + 0002_cloud_sync.sql:
// every synced table has user_id uuid, client_id text (the app's stable row
// id), data jsonb (the full app row) and typed columns filled for querying.

export const TABLE_MAP = {
  clients: 'clients', projects: 'projects', websites: 'websites', audits: 'audits',
  keywords: 'keyword_research', competitors: 'competitor_analyses', reports: 'seo_reports',
  schemas: 'generated_schemas', businessProfiles: 'business_profiles', activity: 'activity_logs',
};
export const SYNC_COLLECTIONS = Object.keys(TABLE_MAP);
export const OWN_COLLECTIONS = SYNC_COLLECTIONS.filter(c => c !== 'activity');

const pick = (v, allowed, fallback) => (allowed.includes(v) ? v : fallback);
const str = (v) => (v == null ? '' : String(v));
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const arr = (v) => (Array.isArray(v) ? v : []);

// App row -> Supabase row. FK uuid columns stay null on purpose: app
// relationships use client ids and are preserved inside `data`.
export function toCloudPayload(collection, row) {
  const base = {
    user_id: row.userId,
    client_id: row.id,
    data: row,
    created_at: row.createdAt || new Date().toISOString(),
    updated_at: row.updatedAt || row.createdAt || new Date().toISOString(),
  };
  switch (collection) {
    case 'clients': return { ...base,
      name: str(row.name) || 'Unnamed client', company: str(row.company), email: str(row.email),
      phone: str(row.phone), website: str(row.website), address: str(row.address),
      city: str(row.city), country: str(row.country), notes: str(row.notes),
      status: pick(String(row.status || '').toLowerCase(), ['active', 'archived'], 'active') };
    case 'projects': return { ...base,
      name: str(row.name) || 'Untitled project', description: str(row.description),
      status: pick(String(row.status || '').toLowerCase(),
        ['active', 'paused', 'completed', 'archived'], 'active') };
    case 'websites': return { ...base,
      name: str(row.name), url: str(row.url), domain: str(row.domain), platform: str(row.platform),
      city: str(row.city), country: str(row.country), category: str(row.category),
      status: pick(String(row.status || '').toLowerCase(), ['active', 'archived'], 'active') };
    case 'audits': return { ...base,
      url: str(row.url || row.websiteUrl),
      type: pick(row.type, ['website', 'local', 'gbp', 'competitor', 'page'], 'website'),
      status: pick(row.status, ['running', 'completed', 'failed'], 'completed'),
      overall_score: (row.scores && row.scores.overall != null) ? row.scores.overall
        : (row.score != null ? row.score : null),
      scores: obj(row.scores), issues: arr(row.issues),
      summary: typeof row.summary === 'string' ? row.summary : '' };
    case 'keywords': return { ...base,
      keyword: str(row.keyword), city: str(row.city), country: str(row.country),
      business_type: str(row.businessType || row.business_type),
      results: obj(row.result || row.results) };
    case 'competitors': return { ...base,
      own_url: str(row.mainUrl || (arr(row.urls)[0])),
      competitor_url: str(arr(row.urls)[1] || row.competitorUrl),
      competitor_name: str(row.competitorName), scores: obj(row.scores) };
    case 'businessProfiles': return { ...base,
      name: str(row.name || row.businessName) || 'Business',
      category: str(row.category || row.primaryCategory), phone: str(row.phone),
      email: str(row.email), website: str(row.website || row.url), address: str(row.address),
      city: str(row.city), state: str(row.state), postal_code: str(row.postalCode),
      country: str(row.country),
      hours: obj(row.hours), services: arr(row.services), social_links: arr(row.socialLinks) };
    case 'schemas': return { ...base,
      type: str(row.type) || 'LocalBusiness', name: str(row.name),
      schema_json: obj(row.schema) };
    case 'reports': return { ...base,
      title: str(row.reportTitle || row.title) || 'Local SEO Audit Report',
      client_name: str(row.clientName), website_url: str(row.websiteUrl),
      company_name: str(row.companyName),
      scores: (row.scores && Object.keys(obj(row.scores)).length) ? obj(row.scores)
        : (row.score != null ? { overall: row.score } : {}),
      status: pick(row.status, ['draft', 'generated', 'sent'], 'generated') };
    case 'activity': return { ...base,
      action: str(row.action), entity_type: str(row.entityType), details: obj(row.details) };
    default: return base;
  }
}

// Supabase row -> app row. `data` is the lossless app row; columns are the
// fallback for rows created outside the app.
export function fromCloudRow(collection, cloud) {
  const data = obj(cloud.data);
  const id = cloud.client_id || data.id || cloud.id;
  if (data.id || cloud.client_id) {
    return { ...data, id, userId: cloud.user_id,
      createdAt: data.createdAt || cloud.created_at,
      updatedAt: cloud.updated_at || data.updatedAt || cloud.created_at, _cloud: true };
  }
  return { id, userId: cloud.user_id, createdAt: cloud.created_at,
    updatedAt: cloud.updated_at, _cloud: true,
    name: cloud.name || '', url: cloud.url || cloud.website_url || cloud.own_url || '',
    action: cloud.action || '', keyword: cloud.keyword || '', type: cloud.type || '' };
}

const ts = (r) => Date.parse(r.updatedAt || r.createdAt || 0) || 0;

// Merge cloud rows into the local cache. Cloud wins by id unless the local
// copy is strictly newer (offline edit still queued for push). Local rows
// absent from the cloud are NEVER deleted here (local-mode data safety).
export function mergeCollection(localRows, cloudRows) {
  const byId = new Map();
  for (const r of localRows || []) byId.set(r.id, r);
  let added = 0, updated = 0, keptLocalNewer = 0;
  for (const c of cloudRows || []) {
    const local = byId.get(c.id);
    if (!local) { byId.set(c.id, c); added++; }
    else if (ts(c) >= ts(local)) { byId.set(c.id, { ...c, _cloud: true }); updated++; }
    else keptLocalNewer++;
  }
  const rows = [...byId.values()].sort((a, b) =>
    String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  return { rows, added, updated, keptLocalNewer };
}

// Rows eligible for "Import my local data into my cloud account":
// owned by the cloud user already (offline-created) or by a local account
// with the same email, and not already present in the cloud by client id.
export function importCandidates(localRows, cloudClientIds, cloudUserId, localOwnerIds) {
  const inCloud = new Set(cloudClientIds || []);
  const owners = new Set([cloudUserId, ...(localOwnerIds || [])]);
  return (localRows || []).filter(r => owners.has(r.userId) && !inCloud.has(r.id));
}

export function isUuid(v) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v || ''));
}
