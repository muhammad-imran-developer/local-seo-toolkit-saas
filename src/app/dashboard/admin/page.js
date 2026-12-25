'use client';
import { useEffect, useState } from 'react';
import Shell from '@/components/Shell';
import { Check } from 'lucide-react';
import { useAuth, toast, Empty, Loading, BarChart } from '@/components/ui';
import { getDB, saveDB, getSettings, updateSettings, isSupabaseConfigured, TOOLS, logActivity } from '@/lib/store';

const TABS = [['users', 'Users'], ['tools', 'Tools & Limits'], ['activity', 'Projects & Activity'],
  ['platform', 'Platform Settings'], ['system', 'System']];
const COLLECTIONS = ['users', 'clients', 'projects', 'websites', 'audits', 'keywords', 'competitors',
  'reports', 'schemas', 'businessProfiles', 'activity', 'errors'];
const ROLE_LABEL = { admin: 'Admin', seo: 'SEO Specialist', business: 'Business Owner' };
const toolLabel = (t) => t.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase());

export default function AdminPage() {
  const user = useAuth(true);
  const [tab, setTab] = useState('users');
  const [db, setDb] = useState(null);
  const [settings, setSettings] = useState(null);
  const [search, setSearch] = useState('');
  const [editUser, setEditUser] = useState(null);
  const [limits, setLimits] = useState({ crawlLimit: '', usageLimitPerDay: '' });
  const [platform, setPlatform] = useState({});

  const refresh = () => {
    const d = getDB(); setDb(d);
    const s = getSettings(); setSettings(s);
    setLimits({ crawlLimit: s.crawlLimit, usageLimitPerDay: s.usageLimitPerDay });
    setPlatform({ platformName: s.platformName || '', logoUrl: s.logoUrl || '', faviconUrl: s.faviconUrl || '',
      primaryColor: s.primaryColor || '#2563eb', homepageTitle: s.homepageTitle || '',
      metaDescription: s.metaDescription || '' });
  };
  useEffect(() => { if (user) refresh(); }, [user]);
  if (!user || !db || !settings) return <Loading />;

  const mutateUser = (id, patch, msg) => {
    const d = getDB();
    const row = d.users.find(u => u.id === id);
    if (!row) return toast('User not found.', 'error');
    Object.assign(row, patch); saveDB(d); refresh(); toast(msg);
  };
  const deleteUser = (u) => {
    if (u.id === user.id) return toast('You cannot delete your own admin account.', 'error');
    if (!confirm(`Delete user "${u.name}" (${u.email})? Their data records are kept but orphaned.`)) return;
    const d = getDB(); d.users = d.users.filter(x => x.id !== u.id); saveDB(d);
    logActivity(user.id, `Admin deleted user ${u.email}`); refresh(); toast('User deleted.');
  };
  const toggleTool = (t) => {
    const next = { ...settings.toolsEnabled, [t]: settings.toolsEnabled?.[t] === false };
    updateSettings({ toolsEnabled: next }); refresh();
    toast(`${toolLabel(t)} ${next[t] ? 'enabled' : 'disabled'} for all users.`);
  };
  const saveLimits = () => {
    const crawlLimit = parseInt(limits.crawlLimit, 10);
    const usageLimitPerDay = parseInt(limits.usageLimitPerDay, 10);
    if (!crawlLimit || crawlLimit < 1 || !usageLimitPerDay || usageLimitPerDay < 1)
      return toast('Both limits must be numbers of at least 1.', 'error');
    updateSettings({ crawlLimit, usageLimitPerDay }); refresh(); toast('Limits updated.');
  };
  const savePlatform = () => {
    if (!platform.platformName.trim()) return toast('Platform name cannot be empty.', 'error');
    updateSettings(platform); refresh();
    toast('Platform settings saved. Reload to see name/logo changes in the sidebar and homepage.');
  };

  const users = db.users.filter(u =>
    !search.trim() || `${u.name} ${u.email} ${u.role} ${u.company || ''}`.toLowerCase().includes(search.trim().toLowerCase()));
  const ownerName = (id) => db.users.find(u => u.id === id)?.name || 'Unknown user';
  const failedAudits = db.audits.filter(a => a.status === 'failed' || a.error);
  const last7 = [...Array(7)].map((_, i) => {
    const d = new Date(); d.setDate(d.getDate() - (6 - i));
    const key = d.toISOString().slice(0, 10);
    return { label: d.toLocaleDateString(undefined, { weekday: 'short' }),
      value: db.audits.filter(a => (a.createdAt || '').startsWith(key)).length };
  });
  const P = (key, label, ph, area) => (
    <div key={key} style={area ? { gridColumn: '1 / -1' } : {}}>
      <label className="lbl">{label}</label>
      {area
        ? <textarea className="inp" rows={3} value={platform[key] || ''} placeholder={ph}
            onChange={e => setPlatform(p => ({ ...p, [key]: e.target.value }))} />
        : <input className="inp" value={platform[key] || ''} placeholder={ph}
            onChange={e => setPlatform(p => ({ ...p, [key]: e.target.value }))} />}
    </div>
  );

  return (
    <Shell user={user} title="Admin Panel">
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 18 }}>
        {TABS.map(([k, label]) => (
          <button key={k} className={tab === k ? 'btn' : 'btn-ghost'} style={{ padding: '8px 14px' }}
            onClick={() => { setTab(k); refresh(); }}>{label}</button>
        ))}
      </div>

      {tab === 'users' && (
        <div className="card fade" style={{ padding: 22 }}>
          <h2 style={{ fontWeight: 600, fontSize: 16, marginBottom: 6 }}>Users ({db.users.length})</h2>
          {!isSupabaseConfigured && (
            <p style={{ background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 12, padding: 12, fontSize: 14, marginBottom: 14 }}>
              <strong>Local Mode:</strong> only accounts created in this browser exist here. Connect Supabase
              for real multi-device user management.
            </p>)}
          <input className="inp" style={{ maxWidth: 380, marginBottom: 16 }} placeholder="Search name, email, role, company…"
            value={search} onChange={e => setSearch(e.target.value)} />
          {users.length === 0 ? <Empty title="No users match" hint="Try a different search." />
            : <div style={{ overflowX: 'auto' }}><table>
                <thead><tr><th>User</th><th>Role</th><th>Status</th><th>Joined</th><th>Actions</th></tr></thead>
                <tbody>{users.map(u => (
                  <tr key={u.id}>
                    <td>
                      {editUser?.id === u.id
                        ? <input className="inp" style={{ maxWidth: 220 }} value={editUser.name}
                            onChange={e => setEditUser({ ...editUser, name: e.target.value })} />
                        : <div style={{ fontWeight: 600 }}>{u.name}{u.id === user.id ? ' (you)' : ''}</div>}
                      <div style={{ fontSize: 13, color: 'var(--muted)' }}>{u.email}{u.company ? ` · ${u.company}` : ''}</div>
                    </td>
                    <td>{editUser?.id === u.id
                      ? <select className="inp" style={{ width: 170 }} value={editUser.role}
                          onChange={e => setEditUser({ ...editUser, role: e.target.value })}>
                          {Object.entries(ROLE_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                        </select>
                      : <span className="badge b-info">{ROLE_LABEL[u.role] || u.role}</span>}</td>
                    <td><span className={`badge ${u.status === 'suspended' ? 'b-crit' : 'b-pass'}`}>
                      {u.status === 'suspended' ? 'Suspended' : 'Active'}</span></td>
                    <td>{u.createdAt ? new Date(u.createdAt).toLocaleDateString() : '—'}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      {editUser?.id === u.id ? <>
                        <button className="btn" style={{ padding: '6px 12px', marginRight: 8 }}
                          onClick={() => { mutateUser(u.id, { name: editUser.name.trim() || u.name, role: editUser.role }, 'User updated.'); setEditUser(null); }}>Save</button>
                        <button className="btn-ghost" style={{ padding: '6px 12px' }} onClick={() => setEditUser(null)}>Cancel</button>
                      </> : <>
                        <button className="btn-ghost" style={{ padding: '6px 12px', marginRight: 8 }}
                          onClick={() => setEditUser({ id: u.id, name: u.name, role: u.role })}>Edit</button>
                        {u.id !== user.id && <>
                          <button className="btn-ghost" style={{ padding: '6px 12px', marginRight: 8 }}
                            onClick={() => mutateUser(u.id, { status: u.status === 'suspended' ? 'active' : 'suspended' },
                              u.status === 'suspended' ? 'User activated.' : 'User suspended.')}>
                            {u.status === 'suspended' ? 'Activate' : 'Suspend'}</button>
                          <button className="btn-danger" onClick={() => deleteUser(u)}>Delete</button>
                        </>}
                      </>}
                    </td>
                  </tr>))}
                </tbody></table></div>}
        </div>
      )}

      {tab === 'tools' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(330px,1fr))', gap: 18, alignItems: 'start' }}>
          <div className="card fade" style={{ padding: 22 }}>
            <h2 style={{ fontWeight: 600, fontSize: 16, marginBottom: 14 }}>Tool availability</h2>
            {TOOLS.map(t => {
              const on = settings.toolsEnabled?.[t] !== false;
              return <div key={t} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0', borderTop: '1px solid var(--border-soft)' }}>
                <div style={{ flex: 1, fontWeight: 700 }}>{toolLabel(t)}</div>
                <span className={`badge ${on ? 'b-pass' : 'b-crit'}`}>{on ? 'Enabled' : 'Disabled'}</span>
                <button className={on ? 'btn-danger' : 'btn'} style={{ padding: '6px 14px' }} onClick={() => toggleTool(t)}>
                  {on ? 'Disable' : 'Enable'}</button>
              </div>;
            })}
          </div>
          <div className="card fade" style={{ padding: 22 }}>
            <h2 style={{ fontWeight: 600, fontSize: 16, marginBottom: 14 }}>Usage limits</h2>
            <div style={{ display: 'grid', gap: 12 }}>
              <div><label className="lbl">Max crawl limit (pages per audit)</label>
                <input className="inp" type="number" min="1" value={limits.crawlLimit}
                  onChange={e => setLimits(l => ({ ...l, crawlLimit: e.target.value }))} /></div>
              <div><label className="lbl">Usage limit per user per day (audits)</label>
                <input className="inp" type="number" min="1" value={limits.usageLimitPerDay}
                  onChange={e => setLimits(l => ({ ...l, usageLimitPerDay: e.target.value }))} /></div>
            </div>
            <button className="btn" style={{ marginTop: 16 }} onClick={saveLimits}>Save limits</button>
          </div>
        </div>
      )}

      {tab === 'activity' && (
        <div className="fade">
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(170px,1fr))', gap: 14, marginBottom: 18 }}>
            {[['Users', db.users.length], ['Clients', db.clients.length], ['Projects', db.projects.length],
              ['Websites', db.websites.length], ['Audits', db.audits.length], ['Reports', db.reports.length]]
              .map(([label, n]) => (
                <div key={label} className="card" style={{ padding: 18, textAlign: 'center' }}>
                  <div style={{ fontSize: 30, fontWeight: 700, color: 'var(--ink)' }}>{n}</div>
                  <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--muted)' }}>{label}</div>
                </div>))}
          </div>
          <div className="card" style={{ padding: 22, marginBottom: 18, overflowX: 'auto' }}>
            <h3 style={{ fontWeight: 600, fontSize: 16, marginBottom: 10 }}>All projects</h3>
            {db.projects.length === 0 ? <Empty title="No projects yet" hint="Projects created by any user will appear here." />
              : <table><thead><tr><th>Project</th><th>Owner</th><th>Website</th><th>Status</th><th>Created</th></tr></thead>
                  <tbody>{db.projects.map(p => (
                    <tr key={p.id}><td style={{ fontWeight: 700 }}>{p.name}</td><td>{ownerName(p.userId)}</td>
                      <td style={{ wordBreak: 'break-all' }}>{p.websiteUrl || '—'}</td>
                      <td><span className="badge b-info">{p.status || 'Active'}</span></td>
                      <td>{p.createdAt ? new Date(p.createdAt).toLocaleDateString() : '—'}</td></tr>))}
                  </tbody></table>}
          </div>
          <div className="card" style={{ padding: 22, overflowX: 'auto' }}>
            <h3 style={{ fontWeight: 600, fontSize: 16, marginBottom: 10 }}>Recent activity</h3>
            {db.activity.length === 0 ? <Empty title="No activity yet" hint="Logins, audits and other actions will be logged here." />
              : <table><thead><tr><th>When</th><th>User</th><th>Action</th></tr></thead>
                  <tbody>{db.activity.slice(0, 50).map(a => (
                    <tr key={a.id}><td style={{ whiteSpace: 'nowrap' }}>{a.createdAt ? new Date(a.createdAt).toLocaleString() : '—'}</td>
                      <td>{ownerName(a.userId)}</td><td>{a.action}</td></tr>))}
                  </tbody></table>}
          </div>
        </div>
      )}

      {tab === 'platform' && (
        <div className="card fade" style={{ padding: 22, maxWidth: 860 }}>
          <h2 style={{ fontWeight: 600, fontSize: 16, marginBottom: 14 }}>Platform settings</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(240px,1fr))', gap: 14 }}>
            {P('platformName', 'Platform name *', 'Local SEO Toolkit')}
            {P('logoUrl', 'Logo URL', 'https://example.com/logo.png')}
            {P('faviconUrl', 'Favicon URL', 'https://example.com/favicon.ico')}
            <div><label className="lbl">Primary colour</label>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                <input type="color" value={platform.primaryColor || '#2563eb'}
                  onChange={e => setPlatform(p => ({ ...p, primaryColor: e.target.value }))}
                  style={{ width: 52, height: 42, border: '1px solid var(--border-strong)', borderRadius: 10, background: 'var(--surface)', cursor: 'pointer' }} />
                <input className="inp" value={platform.primaryColor || ''}
                  onChange={e => setPlatform(p => ({ ...p, primaryColor: e.target.value }))} />
              </div></div>
            {P('homepageTitle', 'Homepage title (SEO)', 'Local SEO Toolkit — Free Local SEO Audit Tools', true)}
            {P('metaDescription', 'Homepage meta description', 'Free local SEO toolkit…', true)}
          </div>
          {platform.logoUrl && <img src={platform.logoUrl} alt="Platform logo preview" style={{ maxHeight: 56, marginTop: 16 }}
            onError={e => { e.currentTarget.style.display = 'none'; }} />}
          <div><button className="btn" style={{ marginTop: 18 }} onClick={savePlatform}>Save platform settings</button></div>
        </div>
      )}

      {tab === 'system' && (
        <div className="fade">
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(330px,1fr))', gap: 18, alignItems: 'start', marginBottom: 18 }}>
            <div className="card" style={{ padding: 22 }}>
              <h3 style={{ fontWeight: 600, fontSize: 16, marginBottom: 12 }}>Database status</h3>
              {isSupabaseConfigured
                ? <span className="badge b-pass" style={{ fontSize: 14, padding: '6px 14px' }}><Check size={15} /> Supabase connected (Cloud Mode)</span>
                : <span className="badge b-warn" style={{ fontSize: 14, padding: '6px 14px' }}>Local Mode — browser localStorage</span>}
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 16 }}>
                {COLLECTIONS.map(c => <span key={c} className="badge b-gray">{c}: {(db[c] || []).length}</span>)}
              </div>
            </div>
            <div className="card" style={{ padding: 22 }}>
              <h3 style={{ fontWeight: 600, fontSize: 16, marginBottom: 6 }}>Audits per day (last 7 days)</h3>
              <BarChart data={last7} />
              <p style={{ fontSize: 13, color: 'var(--muted)', marginTop: 8 }}>
                Total audits: {db.audits.length} · today: {last7[6].value} · daily limit per user: {settings.usageLimitPerDay}
              </p>
            </div>
          </div>
          <div className="card" style={{ padding: 22, overflowX: 'auto' }}>
            <h3 style={{ fontWeight: 600, fontSize: 16, marginBottom: 10 }}>Failed audits &amp; system errors</h3>
            {failedAudits.length === 0 && db.errors.length === 0
              ? <Empty title="No failures recorded" hint="Failed audits and logged system errors will appear here." />
              : <table><thead><tr><th>When</th><th>Type</th><th>Detail</th></tr></thead>
                  <tbody>
                    {failedAudits.map(a => (
                      <tr key={a.id}><td style={{ whiteSpace: 'nowrap' }}>{a.createdAt ? new Date(a.createdAt).toLocaleString() : '—'}</td>
                        <td><span className="badge b-crit">Failed audit</span></td>
                        <td style={{ wordBreak: 'break-word' }}>{a.url || a.report?.url || ''}{a.error ? ` — ${a.error}` : ''} (by {ownerName(a.userId)})</td></tr>))}
                    {db.errors.map(e => (
                      <tr key={e.id}><td style={{ whiteSpace: 'nowrap' }}>{e.createdAt ? new Date(e.createdAt).toLocaleString() : '—'}</td>
                        <td><span className="badge b-warn">Error</span></td>
                        <td style={{ wordBreak: 'break-word' }}>{e.message}</td></tr>))}
                  </tbody></table>}
          </div>
        </div>
      )}
    </Shell>
  );
}
