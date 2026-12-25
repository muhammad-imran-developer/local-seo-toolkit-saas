// Data layer — two modes, one synchronous UI cache:
//  * Local Mode (no Supabase env vars): accounts + data in localStorage,
//    clearly labelled in the UI. Seeded admin exists ONLY in this mode.
//  * Cloud Mode (NEXT_PUBLIC_SUPABASE_URL + NEXT_PUBLIC_SUPABASE_ANON_KEY):
//    Supabase Auth + PostgreSQL are primary. On login / session restore the
//    user's profile, collections and platform settings are pulled into the
//    local cache (so existing pages keep working synchronously and on any
//    device), and every insert/update/delete is pushed back through a
//    persistent retry queue. Local rows are never deleted by cloud sync;
//    "Import my local data" (Settings) uploads them explicitly.
// Sync contract: supabase/migrations/0001_init.sql + 0002_cloud_sync.sql,
// payload mapping in ./cloud-sync.mjs. No service-role/secret key is used.
import { getSupabase, isSupabaseConfigured } from './supabase';
import { TABLE_MAP, SYNC_COLLECTIONS, OWN_COLLECTIONS, toCloudPayload,
  fromCloudRow, mergeCollection, importCandidates, isUuid } from './cloud-sync.mjs';

const KEY = 'lseo_db_v1';
export const ADMIN_EMAIL = 'admin@localseotoolkit.app';
export const ADMIN_PASSWORD = 'Admin@12345';
export const TOOLS = ['audit','local-audit','gbp-audit','keywords','competitors','schema','tools','content-tools','projects','reports'];
export { isSupabaseConfigured, OWN_COLLECTIONS };

const defaultSettings = () => ({
  platformName: 'Local SEO Toolkit', logoUrl: '', faviconUrl: '', primaryColor: '#2563eb',
  homepageTitle: 'Local SEO Toolkit — Free Local SEO Audit Tools',
  metaDescription: 'Free local SEO toolkit: website audit, local SEO audit, GBP checker, keyword research, competitor analysis and white-label PDF reports.',
  crawlLimit: 50, usageLimitPerDay: 100,
  toolsEnabled: Object.fromEntries(TOOLS.map(t => [t, true])),
});
export function uid() { return Math.random().toString(36).slice(2, 10) + Date.now().toString(36); }
async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}
export async function hashPassword(password, salt) { return sha256(salt + '::' + password); }

function emptyDB() {
  return { users: [], session: null, clients: [], projects: [], websites: [], audits: [],
    keywords: [], competitors: [], reports: [], schemas: [], businessProfiles: [],
    activity: [], errors: [], settings: defaultSettings(),
    syncQueue: [], cloudUserId: null, lastCloudPullAt: 0 };
}
export function getDB() {
  if (typeof window === 'undefined') return emptyDB();
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) { const db = emptyDB(); localStorage.setItem(KEY, JSON.stringify(db)); return db; }
    const db = { ...emptyDB(), ...JSON.parse(raw) };
    db.settings = { ...defaultSettings(), ...(db.settings || {}) };
    db.settings.toolsEnabled = { ...defaultSettings().toolsEnabled, ...(db.settings.toolsEnabled || {}) };
    if (!Array.isArray(db.syncQueue)) db.syncQueue = [];
    return db;
  } catch { return emptyDB(); }
}
export function saveDB(db) { if (typeof window !== 'undefined') localStorage.setItem(KEY, JSON.stringify(db)); }

// Local seeded admin — Local Mode only. In Cloud Mode the admin is a real
// Supabase user promoted via SQL (see SUPABASE_SETUP.md); existing local
// data (including a previously seeded admin) is left untouched, just unused.
export async function ensureSeed() {
  const db = getDB();
  if (!isSupabaseConfigured && !db.users.find(u => u.email === ADMIN_EMAIL)) {
    const salt = uid();
    db.users.push({ id: 'admin-1', name: 'Platform Admin', email: ADMIN_EMAIL, role: 'admin',
      salt, passwordHash: await hashPassword(ADMIN_PASSWORD, salt), status: 'active',
      company: 'Local SEO Toolkit', phone: '', createdAt: new Date().toISOString() });
    saveDB(db);
  }
  return getDB();
}
export function currentUser() {
  const db = getDB(); if (!db.session) return null;
  const u = db.users.find(x => x.id === db.session.userId);
  if (!u || u.status === 'suspended') return null;
  if (isSupabaseConfigured && !u.cloud) return null; // local session ≠ cloud session
  const { passwordHash, salt, resetToken, ...safe } = u; return safe;
}

// ---------------------------------------------------------------------------
// Sync error surfacing (toast via ui.js listener + persisted error log)
// ---------------------------------------------------------------------------
let lastSyncToastAt = 0;
function surfaceSyncError(message) {
  logError('Cloud sync: ' + message);
  if (typeof window !== 'undefined' && Date.now() - lastSyncToastAt > 15000) {
    lastSyncToastAt = Date.now();
    window.dispatchEvent(new CustomEvent('lseo-sync-error',
      { detail: 'Cloud sync failed — your change is saved in this browser and will retry. (' + message + ')' }));
  }
}
export function getSyncStatus() {
  const db = getDB();
  return { mode: isSupabaseConfigured ? 'cloud' : 'local',
    pending: db.syncQueue.length, lastCloudPullAt: db.lastCloudPullAt || 0 };
}

// ---------------------------------------------------------------------------
// Cloud push queue (insert/update/delete), persisted across reloads
// ---------------------------------------------------------------------------
function enqueue(op, collection, row) {
  if (!isSupabaseConfigured || !TABLE_MAP[collection] || !row) return;
  const db = getDB();
  if (!db.cloudUserId || row.userId !== db.cloudUserId) return; // only own rows
  db.syncQueue = db.syncQueue.filter(q => !(q.collection === collection && q.rowId === row.id));
  db.syncQueue.push({ op, collection, rowId: row.id, row: op === 'delete' ? null : row,
    userId: row.userId, at: Date.now(), tries: 0 });
  saveDB(db);
  flushSyncQueue();
}
let flushing = false;
export async function flushSyncQueue() {
  if (!isSupabaseConfigured || flushing || typeof window === 'undefined') return { pushed: 0, failed: 0 };
  flushing = true;
  let pushed = 0, failed = 0;
  try {
    // Loop: rows enqueued while a flush is running must not get stuck.
    for (let round = 0; round < 10; round++) {
      const r = await flushOnce();
      pushed += r.pushed; failed += r.failed;
      if (!getDB().syncQueue.length || r.failed > 0) break;
    }
  } finally { flushing = false; }
  return { pushed, failed };
}
async function flushOnce() {
  let pushed = 0, failed = 0;
  try {
    const sb = getSupabase();
    const { data: { session } } = await sb.auth.getSession();
    if (!session) return { pushed, failed };
    let db = getDB();
    const queue = [...db.syncQueue];
    const remaining = [];
    for (const item of queue) {
      if (item.userId !== session.user.id) { remaining.push(item); continue; }
      try {
        const table = TABLE_MAP[item.collection];
        if (item.op === 'delete') {
          const { error } = await sb.from(table).delete()
            .eq('user_id', item.userId).eq('client_id', item.rowId);
          if (error) throw error;
        } else {
          const { error } = await sb.from(table)
            .upsert(toCloudPayload(item.collection, item.row),
              { onConflict: 'user_id,client_id' });
          if (error) throw error;
        }
        pushed++;
      } catch (e) {
        failed++;
        remaining.push({ ...item, tries: (item.tries || 0) + 1, lastError: e.message || String(e) });
        surfaceSyncError(e.message || String(e));
      }
    }
    db = getDB();
    // Keep failures + anything enqueued while we were flushing.
    const inFlight = new Set(queue.map(q => q.collection + ':' + q.rowId + ':' + q.at));
    db.syncQueue = [...remaining,
      ...db.syncQueue.filter(q => !inFlight.has(q.collection + ':' + q.rowId + ':' + q.at))];
    // Mark successfully pushed rows as cloud-backed in the cache.
    const failedKeys = new Set(remaining.map(q => q.collection + ':' + q.rowId));
    for (const item of queue) {
      if (item.op === 'delete' || failedKeys.has(item.collection + ':' + item.rowId)) continue;
      const row = (db[item.collection] || []).find(r => r.id === item.rowId);
      if (row) row._cloud = true;
    }
    saveDB(db);
  } catch (e) {
    surfaceSyncError(e.message || String(e));
    failed++;
  }
  return { pushed, failed };
}
export const syncNow = flushSyncQueue;

// ---------------------------------------------------------------------------
// Cloud pull: profile + collections + platform settings into the cache
// ---------------------------------------------------------------------------
function cacheCloudUser(db, profile, authUser) {
  const settings = (profile && profile.settings) || {};
  const cached = {
    id: profile.id, email: profile.email, name: profile.name || authUser?.user_metadata?.name || profile.email,
    role: profile.role, company: profile.company || '', phone: profile.phone || '',
    status: profile.status, createdAt: profile.created_at,
    reportCompany: settings.reportCompany || '', reportLogoUrl: settings.reportLogoUrl || '',
    reportContact: settings.reportContact || '', crawlPref: settings.crawlPref || '',
    cloud: true, salt: '', passwordHash: 'supabase',
  };
  const i = db.users.findIndex(u => u.id === cached.id);
  if (i >= 0) db.users[i] = { ...db.users[i], ...cached }; else db.users.push(cached);
  return cached;
}
async function fetchProfile(sb, authUser) {
  let { data, error } = await sb.from('profiles').select('*').eq('id', authUser.id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) { // trigger normally creates it; safety net for older accounts
    const meta = authUser.user_metadata || {};
    const insert = { id: authUser.id, email: authUser.email || '', name: meta.name || '',
      role: meta.role === 'business' ? 'business' : 'seo', company: meta.company || '' };
    const res = await sb.from('profiles').insert(insert).select('*').single();
    if (res.error) throw new Error(res.error.message);
    data = res.data;
  }
  return data;
}
export async function loadPlatformSettings() {
  if (!isSupabaseConfigured) return getSettings();
  try {
    const { data, error } = await getSupabase().from('platform_settings')
      .select('settings').eq('id', 1).maybeSingle();
    if (error) throw error;
    if (data && data.settings && Object.keys(data.settings).length) {
      const db = getDB();
      db.settings = { ...defaultSettings(), ...data.settings };
      db.settings.toolsEnabled = { ...defaultSettings().toolsEnabled, ...(data.settings.toolsEnabled || {}) };
      saveDB(db);
    }
  } catch (e) { surfaceSyncError('platform settings: ' + (e.message || e)); }
  return getSettings();
}
async function pullCloudData(profile) {
  const sb = getSupabase();
  const isAdmin = profile.role === 'admin';
  const db = getDB();
  for (const collection of SYNC_COLLECTIONS) {
    let q = sb.from(TABLE_MAP[collection]).select('*')
      .order('created_at', { ascending: false }).limit(collection === 'activity' ? 500 : 1000);
    if (!isAdmin) q = q.eq('user_id', profile.id);
    const { data, error } = await q;
    if (error) { surfaceSyncError(collection + ': ' + error.message); continue; }
    const cloudRows = (data || []).map(r => fromCloudRow(collection, r));
    db[collection] = mergeCollection(db[collection] || [], cloudRows).rows;
  }
  if (isAdmin) { // user list for the admin dashboard
    const { data, error } = await sb.from('profiles').select('*').order('created_at', { ascending: true });
    if (error) surfaceSyncError('profiles: ' + error.message);
    else (data || []).forEach(p => cacheCloudUser(db, p, null));
  }
  db.cloudUserId = profile.id;
  db.lastCloudPullAt = Date.now();
  saveDB(db);
  await loadPlatformSettings();
}
async function establishCloudSession(authUser, { forcePull = false } = {}) {
  const sb = getSupabase();
  const profile = await fetchProfile(sb, authUser);
  if (profile.status === 'suspended') {
    await sb.auth.signOut();
    const db = getDB(); db.session = null; db.cloudUserId = null; saveDB(db);
    throw new Error('This account is suspended. Contact the administrator.');
  }
  const db = getDB();
  const cached = cacheCloudUser(db, profile, authUser);
  db.session = { userId: profile.id, at: Date.now(), cloud: true };
  saveDB(db);
  if (forcePull || db.cloudUserId !== profile.id || Date.now() - (db.lastCloudPullAt || 0) > 30000) {
    await pullCloudData(profile);
  }
  await flushSyncQueue();
  return currentUser() || cached;
}
// Recover a Supabase session on reload / another device. Local Mode: seed+cache.
export async function restoreSession() {
  if (!isSupabaseConfigured) { await ensureSeed(); return currentUser(); }
  try {
    const sb = getSupabase();
    const { data: { session } } = await sb.auth.getSession();
    if (!session) {
      const db = getDB();
      if (db.session) { db.session = null; db.cloudUserId = null; saveDB(db); }
      await loadPlatformSettings();
      return null;
    }
    return await establishCloudSession(session.user);
  } catch (e) {
    if (/suspended/i.test(e.message || '')) throw e;
    surfaceSyncError('session restore: ' + (e.message || e));
    return currentUser();
  }
}

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------
export async function registerUser({ name, email, password, role, company }) {
  email = email.trim().toLowerCase();
  if (role === 'admin') throw new Error('Admin role cannot be self-registered.');
  const safeRole = role === 'business' ? 'business' : 'seo';
  if (isSupabaseConfigured) {
    const sb = getSupabase();
    const { data, error } = await sb.auth.signUp({ email, password,
      options: { data: { name, role: safeRole, company: company || '' },
        emailRedirectTo: window.location.origin + '/login' } });
    if (error) throw new Error(error.message);
    // Existing-email signups return a user with no identities (anti-enumeration).
    if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0)
      throw new Error('An account with this email already exists. Please log in.');
    if (!data.session)
      throw new Error('Account created. Please confirm your email, then log in.');
    const user = await establishCloudSession(data.user, { forcePull: true });
    logActivity(user.id, 'Registered account');
    return user;
  }
  const db = await ensureSeed();
  if (db.users.find(u => u.email === email)) throw new Error('An account with this email already exists.');
  const salt = uid();
  const user = { id: uid(), name, email, role: safeRole, company: company || '', phone: '',
    salt, passwordHash: await hashPassword(password, salt), status: 'active', createdAt: new Date().toISOString() };
  db.users.push(user); db.session = { userId: user.id, at: Date.now() };
  saveDB(db); logActivity(user.id, 'Registered account'); return currentUser();
}
export async function loginUser(email, password) {
  email = email.trim().toLowerCase();
  if (isSupabaseConfigured) {
    const sb = getSupabase();
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error) throw new Error(error.message);
    const user = await establishCloudSession(data.user, { forcePull: true });
    logActivity(user.id, 'Logged in');
    return user;
  }
  const db = await ensureSeed();
  const u = db.users.find(x => x.email === email);
  if (!u) throw new Error('No account found for this email.');
  if (u.status === 'suspended') throw new Error('This account is suspended. Contact the administrator.');
  if ((await hashPassword(password, u.salt)) !== u.passwordHash) throw new Error('Incorrect password.');
  db.session = { userId: u.id, at: Date.now() }; saveDB(db);
  logActivity(u.id, 'Logged in'); return currentUser();
}
export async function logoutUser() {
  const u = currentUser();
  if (u) logActivity(u.id, 'Logged out');
  if (isSupabaseConfigured) {
    await flushSyncQueue();
    try { await getSupabase().auth.signOut(); } catch {}
  }
  const db = getDB(); db.session = null; db.cloudUserId = null; db.lastCloudPullAt = 0; saveDB(db);
}
export async function requestPasswordReset(email) {
  email = email.trim().toLowerCase();
  if (isSupabaseConfigured) {
    const { error } = await getSupabase().auth.resetPasswordForEmail(email,
      { redirectTo: window.location.origin + '/reset-password' });
    if (error) throw new Error(error.message);
    return 'Password reset email sent via Supabase. Check your inbox.';
  }
  const db = getDB(); const u = db.users.find(x => x.email === email);
  if (!u) throw new Error('No account found for this email.');
  const token = uid() + uid();
  u.resetToken = token; u.resetExpires = Date.now() + 3600e3; saveDB(db);
  return { localResetLink: '/reset-password?token=' + token + '&email=' + encodeURIComponent(email) };
}
export async function resetPassword(email, token, newPassword) {
  if (isSupabaseConfigured && !token) {
    const sb = getSupabase();
    // PKCE links arrive as ?code=...; implicit recovery links as #access_token
    // (auto-detected by supabase-js). Exchange the code if present.
    const code = new URLSearchParams(window.location.search).get('code');
    if (code) {
      const { error } = await sb.auth.exchangeCodeForSession(code);
      if (error) throw new Error('Reset link is invalid or expired. Request a new one.');
    }
    const { data: { session } } = await sb.auth.getSession();
    if (!session) throw new Error('Reset link is invalid or expired. Request a new one from the forgot password page.');
    const { error } = await sb.auth.updateUser({ password: newPassword });
    if (error) throw new Error(error.message);
    await sb.auth.signOut();
    const db = getDB(); db.session = null; db.cloudUserId = null; saveDB(db);
    return true;
  }
  const db = getDB(); const u = db.users.find(x => x.email === email.trim().toLowerCase());
  if (!u || u.resetToken !== token || u.resetExpires < Date.now()) throw new Error('Reset link is invalid or expired.');
  u.salt = uid(); u.passwordHash = await hashPassword(newPassword, u.salt);
  delete u.resetToken; delete u.resetExpires; saveDB(db); return true;
}
export async function changePassword(userId, current, next) {
  if (isSupabaseConfigured) {
    const me = currentUser();
    if (!me || me.id !== userId) throw new Error('You must be logged in to change your password.');
    const sb = getSupabase();
    const { error: verifyError } = await sb.auth.signInWithPassword({ email: me.email, password: current });
    if (verifyError) throw new Error('Current password is incorrect.');
    const { error } = await sb.auth.updateUser({ password: next });
    if (error) throw new Error(error.message);
    return true;
  }
  const db = getDB(); const u = db.users.find(x => x.id === userId);
  if (!u) throw new Error('User not found.');
  if ((await hashPassword(current, u.salt)) !== u.passwordHash)
    throw new Error('Current password is incorrect.');
  u.salt = uid(); u.passwordHash = await hashPassword(next, u.salt); saveDB(db); return true;
}
// Profile + per-user settings (cloud: profiles table; local: cache record)
export async function updateProfile(patch) {
  const me = currentUser();
  if (!me) throw new Error('You must be logged in.');
  const clean = {};
  ['name', 'company', 'phone'].forEach(k => { if (patch[k] != null) clean[k] = String(patch[k]).trim(); });
  if (isSupabaseConfigured) {
    const { data, error } = await getSupabase().from('profiles')
      .update(clean).eq('id', me.id).select('*').single();
    if (error) throw new Error(error.message);
    const db = getDB(); cacheCloudUser(db, data, null); saveDB(db);
  } else {
    const db = getDB(); const row = db.users.find(u => u.id === me.id);
    if (!row) throw new Error('Your account record was not found.');
    Object.assign(row, clean); saveDB(db);
  }
  logActivity(me.id, 'Updated profile');
  return currentUser();
}
export async function updateUserSettings(patch) {
  const me = currentUser();
  if (!me) throw new Error('You must be logged in.');
  if (isSupabaseConfigured) {
    const sb = getSupabase();
    const { data: profile, error: readError } = await sb.from('profiles')
      .select('settings').eq('id', me.id).single();
    if (readError) throw new Error(readError.message);
    const settings = { ...(profile.settings || {}), ...patch };
    const { data, error } = await sb.from('profiles')
      .update({ settings }).eq('id', me.id).select('*').single();
    if (error) throw new Error(error.message);
    const db = getDB(); cacheCloudUser(db, data, null); saveDB(db);
  } else {
    const db = getDB(); const row = db.users.find(u => u.id === me.id);
    if (!row) throw new Error('Your account record was not found.');
    Object.assign(row, patch); saveDB(db);
  }
  return currentUser();
}

// ---------------------------------------------------------------------------
// Generic collection CRUD (owner-scoped) with cloud push
// ---------------------------------------------------------------------------
export function list(collection, userId) {
  const db = getDB(); const rows = db[collection] || [];
  if (!userId) return rows;
  const me = db.users.find(u => u.id === userId);
  return me && me.role === 'admin' ? rows : rows.filter(r => r.userId === userId);
}
export function add(collection, row) {
  const db = getDB();
  const full = { id: uid(), createdAt: new Date().toISOString(), ...row };
  full.updatedAt = full.updatedAt || full.createdAt;
  db[collection] = [full, ...(db[collection] || [])]; saveDB(db);
  enqueue('upsert', collection, full);
  return full;
}
export function update(collection, id, patch) {
  const db = getDB();
  db[collection] = (db[collection] || []).map(r =>
    r.id === id ? { ...r, ...patch, updatedAt: new Date().toISOString() } : r);
  saveDB(db);
  const row = db[collection].find(r => r.id === id);
  if (row) enqueue('upsert', collection, row);
  return row;
}
export function remove(collection, id) {
  const db = getDB(); const row = (db[collection] || []).find(r => r.id === id);
  db[collection] = (db[collection] || []).filter(r => r.id !== id); saveDB(db);
  if (row) enqueue('delete', collection, row);
}
export function logActivity(userId, action) {
  const db = getDB();
  const row = { id: uid(), userId, action, createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString() };
  db.activity = [row, ...(db.activity || [])].slice(0, 500);
  saveDB(db);
  enqueue('upsert', 'activity', row);
}
export function logError(message) {
  const db = getDB();
  db.errors = [{ id: uid(), message: String(message).slice(0, 500), createdAt: new Date().toISOString() }, ...(db.errors || [])].slice(0, 200);
  saveDB(db);
}
export function getSettings() { return getDB().settings; }
export async function updateSettings(patch) {
  if (isSupabaseConfigured) {
    const me = currentUser();
    if (!me || me.role !== 'admin') throw new Error('Only an admin can change platform settings in Cloud Mode.');
  }
  const db = getDB(); db.settings = { ...db.settings, ...patch }; saveDB(db);
  if (isSupabaseConfigured) {
    const me = currentUser();
    const { error } = await getSupabase().from('platform_settings')
      .upsert({ id: 1, settings: db.settings, updated_by: me.id }, { onConflict: 'id' });
    if (error) { surfaceSyncError('platform settings: ' + error.message); throw new Error(error.message); }
  }
  return db.settings;
}
export function usageToday(userId) {
  const today = new Date().toISOString().slice(0, 10);
  return getDB().audits.filter(a => a.userId === userId && (a.createdAt || '').startsWith(today)).length;
}

// ---------------------------------------------------------------------------
// Local -> cloud import + JSON import/export support
// ---------------------------------------------------------------------------
function localOwnerIdsFor(email) {
  return getDB().users.filter(u => !u.cloud && u.email === email).map(u => u.id);
}
export function localImportCounts() {
  const me = currentUser();
  if (!isSupabaseConfigured || !me) return {};
  const db = getDB();
  const owners = localOwnerIdsFor(me.email);
  const counts = {};
  for (const c of OWN_COLLECTIONS) {
    const cloudIds = (db[c] || []).filter(r => r._cloud).map(r => r.id);
    const seen = new Set();
    counts[c] = importCandidates(db[c] || [], cloudIds, me.id, owners)
      .filter(r => !seen.has(r.id) && seen.add(r.id)).length;
  }
  return counts;
}
export async function importLocalDataToCloud() {
  const me = currentUser();
  if (!isSupabaseConfigured || !me) throw new Error('Cloud Mode login required for import.');
  const sb = getSupabase();
  const owners = localOwnerIdsFor(me.email);
  const db = getDB();
  const summary = {};
  for (const c of OWN_COLLECTIONS) {
    const { data, error } = await sb.from(TABLE_MAP[c]).select('client_id').eq('user_id', me.id);
    if (error) throw new Error(error.message);
    const cloudIds = (data || []).map(r => r.client_id).filter(Boolean);
    const candidates = importCandidates(db[c] || [], cloudIds, me.id, owners);
    let imported = 0;
    for (const row of candidates) {
      const owned = { ...row, userId: me.id, updatedAt: new Date().toISOString() };
      const { error: upError } = await sb.from(TABLE_MAP[c])
        .upsert(toCloudPayload(c, owned), { onConflict: 'user_id,client_id' });
      if (upError) { surfaceSyncError('import ' + c + ': ' + upError.message); continue; }
      const i = db[c].findIndex(r => r.id === row.id);
      if (i >= 0) db[c][i] = { ...owned, _cloud: true };
      imported++;
    }
    summary[c] = imported;
  }
  saveDB(db);
  const total = Object.values(summary).reduce((n, x) => n + x, 0);
  logActivity(me.id, `Imported ${total} local records into cloud account`);
  return summary;
}
export function importDataJSON(payload) {
  const me = currentUser();
  if (!me) throw new Error('You must be logged in.');
  if (!payload || typeof payload !== 'object' || !payload.data)
    throw new Error('Invalid export file: expected { data: { clients: [...], ... } }.');
  const db = getDB();
  const summary = {};
  for (const c of OWN_COLLECTIONS) {
    const rows = Array.isArray(payload.data[c]) ? payload.data[c] : [];
    let imported = 0;
    for (const raw of rows) {
      if (!raw || typeof raw !== 'object') continue;
      const id = raw.id && !(db[c] || []).some(r => r.id === raw.id) ? raw.id : uid();
      const row = { ...raw, id, userId: me.id,
        createdAt: raw.createdAt || new Date().toISOString(), updatedAt: new Date().toISOString() };
      delete row._cloud;
      db[c] = [row, ...(db[c] || [])];
      imported++;
      saveDB(db);
      enqueue('upsert', c, row);
    }
    summary[c] = imported;
  }
  logActivity(me.id, 'Imported data from JSON file');
  return summary;
}
export async function clearOwnData() {
  const me = currentUser();
  if (!me) throw new Error('You must be logged in.');
  if (isSupabaseConfigured) {
    const sb = getSupabase();
    for (const c of [...OWN_COLLECTIONS, 'activity']) {
      const { error } = await sb.from(TABLE_MAP[c]).delete().eq('user_id', me.id);
      if (error) throw new Error(error.message);
    }
  }
  const db = getDB();
  [...OWN_COLLECTIONS, 'activity'].forEach(c => {
    db[c] = (db[c] || []).filter(r => r.userId !== me.id);
  });
  db.syncQueue = db.syncQueue.filter(q => q.userId !== me.id);
  saveDB(db);
  logActivity(me.id, 'Cleared all own data');
}

// ---------------------------------------------------------------------------
// Admin (cloud: profiles + platform-wide rows via admin RLS policies)
// ---------------------------------------------------------------------------
export async function fetchAdminOverview() {
  if (!isSupabaseConfigured) return null;
  const me = currentUser();
  if (!me || me.role !== 'admin') throw new Error('Admin access required.');
  const sb = getSupabase();
  const [profiles, audits, projects, activity, clients, websites, reports] = await Promise.all([
    sb.from('profiles').select('*').order('created_at', { ascending: true }),
    sb.from('audits').select('*').order('created_at', { ascending: false }).limit(1000),
    sb.from('projects').select('*').order('created_at', { ascending: false }).limit(1000),
    sb.from('activity_logs').select('*').order('created_at', { ascending: false }).limit(500),
    sb.from('clients').select('id', { count: 'exact', head: true }),
    sb.from('websites').select('id', { count: 'exact', head: true }),
    sb.from('seo_reports').select('id', { count: 'exact', head: true }),
  ]);
  for (const r of [profiles, audits, projects, activity, clients, websites, reports])
    if (r.error) throw new Error(r.error.message);
  const users = (profiles.data || []).map(p => ({ id: p.id, name: p.name, email: p.email,
    role: p.role, company: p.company, phone: p.phone, status: p.status, createdAt: p.created_at }));
  const auditRows = (audits.data || []).map(r => fromCloudRow('audits', r));
  const activityRows = (activity.data || []).map(r => fromCloudRow('activity', r));
  const since30 = Date.now() - 30 * 864e5;
  const activeUserIds = new Set(activityRows
    .filter(a => Date.parse(a.createdAt || 0) >= since30).map(a => a.userId));
  return {
    users,
    totalUsers: users.length,
    activeUsers: users.filter(u => u.status === 'active').length,
    activeLast30Days: users.filter(u => activeUserIds.has(u.id)).length,
    totalAudits: auditRows.length,
    audits: auditRows,
    projects: (projects.data || []).map(r => fromCloudRow('projects', r)),
    activity: activityRows,
    counts: { users: users.length, clients: clients.count || 0, projects: (projects.data || []).length,
      websites: websites.count || 0, audits: auditRows.length, reports: reports.count || 0 },
  };
}
export async function adminUpdateUser(id, patch) {
  const me = currentUser();
  if (!me || me.role !== 'admin') throw new Error('Admin access required.');
  if (isSupabaseConfigured) {
    const clean = {};
    ['name', 'company', 'phone', 'role', 'status'].forEach(k => { if (patch[k] != null) clean[k] = patch[k]; });
    if (clean.role && !['admin', 'seo', 'business'].includes(clean.role)) throw new Error('Invalid role.');
    if (clean.status && !['active', 'suspended'].includes(clean.status)) throw new Error('Invalid status.');
    if (id === me.id && (clean.role === 'seo' || clean.role === 'business' || clean.status === 'suspended'))
      throw new Error('You cannot demote or suspend your own admin account.');
    const { data, error } = await getSupabase().from('profiles')
      .update(clean).eq('id', id).select('*').single();
    if (error) throw new Error(error.message);
    const db = getDB(); cacheCloudUser(db, data, null); saveDB(db);
    logActivity(me.id, `Admin updated user ${data.email}`);
    return data;
  }
  const db = getDB(); const row = db.users.find(u => u.id === id);
  if (!row) throw new Error('User not found.');
  Object.assign(row, patch); saveDB(db);
  return row;
}
export { isUuid };
