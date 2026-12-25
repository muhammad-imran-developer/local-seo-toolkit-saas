// Data layer: Local Mode (localStorage, clearly labelled) when Supabase env vars
// are absent; Supabase Auth + table sync when NEXT_PUBLIC_SUPABASE_* are set.
import { getSupabase, isSupabaseConfigured } from './supabase';
const KEY = 'lseo_db_v1';
export const ADMIN_EMAIL = 'admin@localseotoolkit.app';
export const ADMIN_PASSWORD = 'Admin@12345';
export const TOOLS = ['audit','local-audit','gbp-audit','keywords','competitors','schema','tools','content-tools','projects','reports'];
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
    activity: [], errors: [], settings: defaultSettings() };
}
export function getDB() {
  if (typeof window === 'undefined') return emptyDB();
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) { const db = emptyDB(); localStorage.setItem(KEY, JSON.stringify(db)); return db; }
    const db = { ...emptyDB(), ...JSON.parse(raw) };
    db.settings = { ...defaultSettings(), ...(db.settings || {}) };
    db.settings.toolsEnabled = { ...defaultSettings().toolsEnabled, ...(db.settings.toolsEnabled || {}) };
    return db;
  } catch { return emptyDB(); }
}
export function saveDB(db) { if (typeof window !== 'undefined') localStorage.setItem(KEY, JSON.stringify(db)); }
export async function ensureSeed() {
  const db = getDB();
  if (!db.users.find(u => u.email === ADMIN_EMAIL)) {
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
  const { passwordHash, salt, ...safe } = u; return safe;
}
export async function registerUser({ name, email, password, role, company }) {
  email = email.trim().toLowerCase();
  if (role === 'admin') throw new Error('Admin role cannot be self-registered.');
  if (isSupabaseConfigured) {
    const sb = getSupabase();
    const { data, error } = await sb.auth.signUp({ email, password, options: { data: { name, role, company: company || '' } } });
    if (error) throw new Error(error.message);
    if (!data.session) throw new Error('Account created. Please confirm your email, then log in.');
  }
  const db = await ensureSeed();
  if (db.users.find(u => u.email === email)) throw new Error('An account with this email already exists.');
  const salt = uid();
  const user = { id: uid(), name, email, role: role || 'seo', company: company || '', phone: '',
    salt, passwordHash: await hashPassword(password, salt), status: 'active', createdAt: new Date().toISOString() };
  db.users.push(user); db.session = { userId: user.id, at: Date.now() };
  saveDB(db); logActivity(user.id, 'Registered account'); return currentUser();
}
export async function loginUser(email, password) {
  email = email.trim().toLowerCase();
  if (isSupabaseConfigured && email !== ADMIN_EMAIL) {
    const sb = getSupabase();
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error) throw new Error(error.message);
    const meta = data.user.user_metadata || {};
    const db = await ensureSeed();
    let u = db.users.find(x => x.email === email);
    if (!u) { u = { id: data.user.id, name: meta.name || email, email, role: meta.role || 'seo',
      company: meta.company || '', phone: '', salt: '', passwordHash: 'supabase', status: 'active',
      createdAt: new Date().toISOString() }; db.users.push(u); }
    db.session = { userId: u.id, at: Date.now() }; saveDB(db);
    logActivity(u.id, 'Logged in (Supabase)'); return currentUser();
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
  if (isSupabaseConfigured) { try { await getSupabase().auth.signOut(); } catch {} }
  const db = getDB(); db.session = null; saveDB(db);
  if (u) logActivity(u.id, 'Logged out');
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
    const { error } = await getSupabase().auth.updateUser({ password: newPassword });
    if (error) throw new Error(error.message); return true;
  }
  const db = getDB(); const u = db.users.find(x => x.email === email.trim().toLowerCase());
  if (!u || u.resetToken !== token || u.resetExpires < Date.now()) throw new Error('Reset link is invalid or expired.');
  u.salt = uid(); u.passwordHash = await hashPassword(newPassword, u.salt);
  delete u.resetToken; delete u.resetExpires; saveDB(db); return true;
}
export async function changePassword(userId, current, next) {
  const db = getDB(); const u = db.users.find(x => x.id === userId);
  if (!u) throw new Error('User not found.');
  if (u.passwordHash !== 'supabase' && (await hashPassword(current, u.salt)) !== u.passwordHash)
    throw new Error('Current password is incorrect.');
  u.salt = uid(); u.passwordHash = await hashPassword(next, u.salt); saveDB(db); return true;
}
// Generic collection CRUD (owner-scoped). Mirrors to Supabase tables when configured.
const TABLE_MAP = { clients:'clients', projects:'projects', websites:'websites', audits:'audits',
  keywords:'keyword_research', competitors:'competitor_analyses', reports:'seo_reports',
  schemas:'generated_schemas', businessProfiles:'business_profiles', activity:'activity_logs' };
function mirror(op, collection, row) {
  if (!isSupabaseConfigured || !TABLE_MAP[collection]) return;
  try {
    const sb = getSupabase(); const table = TABLE_MAP[collection];
    const payload = { id: undefined, user_id: row.userId, data: row, created_at: row.createdAt || new Date().toISOString() };
    if (op === 'insert') sb.from(table).insert(payload).then(() => {}, () => {});
    if (op === 'delete') sb.from(table).delete().eq('data->>id', row.id).then(() => {}, () => {});
  } catch {}
}
export function list(collection, userId) {
  const db = getDB(); const rows = db[collection] || [];
  if (!userId) return rows;
  const me = db.users.find(u => u.id === userId);
  return me && me.role === 'admin' ? rows : rows.filter(r => r.userId === userId);
}
export function add(collection, row) {
  const db = getDB(); const full = { id: uid(), createdAt: new Date().toISOString(), ...row };
  db[collection] = [full, ...(db[collection] || [])]; saveDB(db); mirror('insert', collection, full);
  return full;
}
export function update(collection, id, patch) {
  const db = getDB(); db[collection] = (db[collection] || []).map(r => r.id === id ? { ...r, ...patch } : r);
  saveDB(db); return db[collection].find(r => r.id === id);
}
export function remove(collection, id) {
  const db = getDB(); const row = (db[collection] || []).find(r => r.id === id);
  db[collection] = (db[collection] || []).filter(r => r.id !== id); saveDB(db);
  if (row) mirror('delete', collection, row);
}
export function logActivity(userId, action) {
  const db = getDB();
  db.activity = [{ id: uid(), userId, action, createdAt: new Date().toISOString() }, ...(db.activity || [])].slice(0, 500);
  saveDB(db);
}
export function logError(message) {
  const db = getDB();
  db.errors = [{ id: uid(), message: String(message).slice(0, 500), createdAt: new Date().toISOString() }, ...(db.errors || [])].slice(0, 200);
  saveDB(db);
}
export function getSettings() { return getDB().settings; }
export function updateSettings(patch) {
  const db = getDB(); db.settings = { ...db.settings, ...patch }; saveDB(db); return db.settings;
}
export function usageToday(userId) {
  const today = new Date().toISOString().slice(0, 10);
  return getDB().audits.filter(a => a.userId === userId && (a.createdAt || '').startsWith(today)).length;
}
export { isSupabaseConfigured };
