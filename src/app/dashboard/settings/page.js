'use client';
import { useEffect, useState } from 'react';
import Shell from '@/components/Shell';
import { Check } from 'lucide-react';
import { useAuth, toast, Loading } from '@/components/ui';
import { getDB, getSettings, isSupabaseConfigured, logActivity, updateUserSettings,
  importLocalDataToCloud, localImportCounts, importDataJSON, clearOwnData, getSyncStatus, syncNow } from '@/lib/store';

const CRAWL_KEY = 'lseo_crawl_limit_pref';
const OWN_COLLECTIONS = ['clients', 'projects', 'websites', 'audits', 'keywords', 'competitors',
  'reports', 'schemas', 'businessProfiles'];

export default function SettingsPage() {
  const user = useAuth();
  const [crawlPref, setCrawlPref] = useState('');
  const [branding, setBranding] = useState({ reportCompany: '', reportLogoUrl: '', reportContact: '' });
  const [counts, setCounts] = useState({});
  const [importCounts, setImportCounts] = useState({});
  const [busy, setBusy] = useState(false);
  const settings = getSettings();
  const sync = getSyncStatus();

  const refreshCounts = () => {
    if (!user) return;
    const db = getDB();
    setCounts(Object.fromEntries(OWN_COLLECTIONS.map(c =>
      [c, (db[c] || []).filter(r => r.userId === user.id).length])));
  };
  useEffect(() => {
    if (!user) return;
    setCrawlPref(user.crawlPref || localStorage.getItem(CRAWL_KEY) || '');
    setImportCounts(localImportCounts());
    setBranding({ reportCompany: user.reportCompany || user.company || '',
      reportLogoUrl: user.reportLogoUrl || '', reportContact: user.reportContact || '' });
    refreshCounts();
  }, [user]);
  if (!user) return <Loading />;

  const saveCrawl = async () => {
    const n = parseInt(crawlPref, 10);
    if (!n || n < 1) return toast('Enter a crawl limit of at least 1 page.', 'error');
    if (n > settings.crawlLimit)
      return toast(`Your preference cannot exceed the platform crawl limit (${settings.crawlLimit} pages).`, 'error');
    localStorage.setItem(CRAWL_KEY, String(n));
    try { await updateUserSettings({ crawlPref: String(n) }); } catch (e) { return toast(e.message, 'error'); }
    toast(`Default crawl limit set to ${n} pages.`);
  };
  const saveBranding = async () => {
    setBusy(true);
    try {
      await updateUserSettings({ reportCompany: branding.reportCompany.trim(),
        reportLogoUrl: branding.reportLogoUrl.trim(), reportContact: branding.reportContact.trim() });
      logActivity(user.id, 'Updated report branding defaults');
      toast('Report branding defaults saved — they will pre-fill the Reports page.');
    } catch (e) { toast(e.message, 'error'); }
    setBusy(false);
  };
  const exportData = () => {
    const db = getDB();
    const { passwordHash, salt, resetToken, ...safeUser } = db.users.find(u => u.id === user.id) || {};
    const payload = { exportedAt: new Date().toISOString(), mode: isSupabaseConfigured ? 'supabase' : 'local',
      user: safeUser,
      data: Object.fromEntries(OWN_COLLECTIONS.map(c => [c, (db[c] || []).filter(r => r.userId === user.id)])) };
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a'); a.href = url;
    a.download = 'local-seo-toolkit-my-data.json'; a.click(); URL.revokeObjectURL(url);
    logActivity(user.id, 'Exported own data (JSON)');
    toast('Your data export downloaded.');
  };
  const clearData = async () => {
    const total = Object.values(counts).reduce((n, x) => n + x, 0);
    if (!confirm(`Delete ALL your data (${total} records: clients, projects, audits, keywords, reports…)?${isSupabaseConfigured ? ' This also deletes it from the cloud database.' : ''} Your account stays, but this cannot be undone.`)) return;
    setBusy(true);
    try {
      await clearOwnData();
      refreshCounts(); setImportCounts(localImportCounts());
      toast('All your data has been deleted.');
    } catch (e) { toast(e.message, 'error'); }
    setBusy(false);
  };
  const importLocal = async () => {
    const total = Object.values(importCounts).reduce((n, x) => n + x, 0);
    if (!confirm(`Upload ${total} local records from this browser into your cloud account? Records already in the cloud are skipped (no duplicates). Local copies stay in this browser.`)) return;
    setBusy(true);
    try {
      const summary = await importLocalDataToCloud();
      const done = Object.values(summary).reduce((n, x) => n + x, 0);
      refreshCounts(); setImportCounts(localImportCounts());
      toast(`Imported ${done} local records into your cloud account.`);
    } catch (e) { toast(e.message, 'error'); }
    setBusy(false);
  };
  const importJsonFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    try {
      const payload = JSON.parse(await file.text());
      const summary = importDataJSON(payload);
      const done = Object.values(summary).reduce((n, x) => n + x, 0);
      refreshCounts(); setImportCounts(localImportCounts());
      toast(`Imported ${done} records from ${file.name}.`);
    } catch (err) { toast(err.message || 'Could not import that file.', 'error'); }
    setBusy(false);
  };
  const B = (key, label, ph) => (
    <div><label className="lbl">{label}</label>
      <input className="inp" value={branding[key]} placeholder={ph}
        onChange={e => setBranding(b => ({ ...b, [key]: e.target.value }))} /></div>
  );

  return (
    <Shell user={user} title="Settings">
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(330px,1fr))', gap: 18, alignItems: 'start' }}>
        <div className="card fade" style={{ padding: 22 }}>
          <h2 style={{ fontWeight: 600, fontSize: 16, marginBottom: 8 }}>Audit preferences</h2>
          <p style={{ color: 'var(--muted)', fontSize: 14, marginBottom: 14 }}>
            Default number of pages to crawl per audit. The platform maximum set by the admin is{' '}
            <strong>{settings.crawlLimit} pages</strong>; daily audit limit is{' '}
            <strong>{settings.usageLimitPerDay}</strong>.
          </p>
          <label className="lbl">Default crawl limit (pages)</label>
          <div style={{ display: 'flex', gap: 10 }}>
            <input className="inp" type="number" min="1" max={settings.crawlLimit} value={crawlPref}
              placeholder={String(settings.crawlLimit)} onChange={e => setCrawlPref(e.target.value)} />
            <button className="btn" onClick={saveCrawl}>Save</button>
          </div>
        </div>

        <div className="card fade" style={{ padding: 22 }}>
          <h2 style={{ fontWeight: 600, fontSize: 16, marginBottom: 8 }}>Report branding defaults</h2>
          <p style={{ color: 'var(--muted)', fontSize: 14, marginBottom: 14 }}>
            Used to pre-fill white-label PDF reports.
          </p>
          <div style={{ display: 'grid', gap: 12 }}>
            {B('reportCompany', 'Company name', 'Your agency / business')}
            {B('reportLogoUrl', 'Logo URL', 'https://example.com/logo.png')}
            {B('reportContact', 'Contact (email / phone)', 'hello@youragency.com')}
          </div>
          <button className="btn" style={{ marginTop: 16 }} onClick={saveBranding}>Save branding</button>
        </div>

        <div className="card fade" style={{ padding: 22 }}>
          <h2 style={{ fontWeight: 600, fontSize: 16, marginBottom: 12 }}>Integration status</h2>
          {isSupabaseConfigured ? (
            <>
              <span className="badge b-pass" style={{ fontSize: 14, padding: '6px 14px' }}><Check size={15} /> Supabase connected (Cloud Mode)</span>
              <p style={{ fontSize: 14, marginTop: 12 }}>
                Accounts use Supabase Auth and your data is saved in the Supabase cloud database, so it is
                available on any device after login. Changes sync automatically
                {sync.pending > 0 ? ` — ${sync.pending} change(s) waiting to sync.` : '.'}
              </p>
              {sync.pending > 0 && (
                <button className="btn-ghost" style={{ marginTop: 10 }} disabled={busy}
                  onClick={async () => { setBusy(true); const r = await syncNow(); setBusy(false);
                    toast(r.failed ? `${r.failed} change(s) still could not sync.` : 'All changes synced.', r.failed ? 'error' : 'success'); }}>
                  Retry sync now</button>
              )}
            </>
          ) : (
            <>
              <span className="badge b-warn" style={{ fontSize: 14, padding: '6px 14px' }}>Local Mode — Supabase not connected</span>
              <ul style={{ fontSize: 14, marginTop: 12, display: 'flex', flexDirection: 'column', gap: 7, paddingLeft: 18, listStyle: 'disc' }}>
                <li>All accounts and data are stored only in this browser (localStorage).</li>
                <li>Clearing browser data permanently deletes your account and data.</li>
                <li>No cross-device access, no real password-reset emails.</li>
                <li>Admin user management only sees accounts created in this browser.</li>
                <li>To enable Cloud Mode, add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY and redeploy.</li>
              </ul>
            </>
          )}
        </div>

        <div className="card fade" style={{ padding: 22 }}>
          <h2 style={{ fontWeight: 600, fontSize: 16, marginBottom: 8 }}>Your data</h2>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 16 }}>
            {OWN_COLLECTIONS.map(c => <span key={c} className="badge b-gray">{c}: {counts[c] ?? 0}</span>)}
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button className="btn" onClick={exportData}>Export my data (JSON)</button>
            <label className="btn-ghost" style={{ cursor: 'pointer' }}>
              Import data (JSON)
              <input type="file" accept="application/json,.json" style={{ display: 'none' }} onChange={importJsonFile} />
            </label>
            <button className="btn-danger" onClick={clearData} disabled={busy}>Clear my data</button>
          </div>
          {isSupabaseConfigured && Object.values(importCounts).reduce((n, x) => n + x, 0) > 0 && (
            <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: 12, padding: 14, marginTop: 14, fontSize: 14 }}>
              <strong>Local data found in this browser:</strong>{' '}
              {Object.entries(importCounts).filter(([, n]) => n > 0).map(([c, n]) => `${c}: ${n}`).join(' · ')}.
              Upload it into your cloud account so it is available on every device. Nothing is deleted locally.
              <div style={{ marginTop: 10 }}>
                <button className="btn" onClick={importLocal} disabled={busy}>
                  {busy ? <span className="spin" /> : null} Import my local data into my cloud account</button>
              </div>
            </div>
          )}
          <p style={{ fontSize: 13, color: 'var(--muted)', marginTop: 12 }}>
            Export downloads everything you own as one JSON file. “Clear my data” permanently deletes your
            clients, projects, audits and other records, but keeps your account.
          </p>
        </div>
      </div>
    </Shell>
  );
}
