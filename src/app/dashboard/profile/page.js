'use client';
import { useEffect, useState } from 'react';
import Shell from '@/components/Shell';
import { useAuth, toast, Loading } from '@/components/ui';
import { updateProfile, changePassword, isSupabaseConfigured, logActivity } from '@/lib/store';

const ROLE_LABEL = { admin: 'Admin', seo: 'SEO Specialist', business: 'Business Owner' };

export default function ProfilePage() {
  const user = useAuth();
  const [form, setForm] = useState({ name: '', company: '', phone: '' });
  const [pw, setPw] = useState({ current: '', next: '', confirm: '' });
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (user) setForm({ name: user.name || '', company: user.company || '', phone: user.phone || '' });
  }, [user]);
  if (!user) return <Loading />;

  const saveProfile = async () => {
    if (!form.name.trim()) return toast('Name cannot be empty.', 'error');
    setBusy(true);
    try {
      await updateProfile({ name: form.name, company: form.company, phone: form.phone });
      toast(isSupabaseConfigured
        ? 'Profile saved to your cloud account. Reload the page to see it in the sidebar.'
        : 'Profile saved. Reload the page to see it in the sidebar.');
    } catch (e) { toast(e.message, 'error'); }
    setBusy(false);
  };
  const savePassword = async () => {
    if (pw.next.length < 8) return toast('New password must be at least 8 characters.', 'error');
    if (pw.next !== pw.confirm) return toast('New password and confirmation do not match.', 'error');
    setBusy(true);
    try {
      await changePassword(user.id, pw.current, pw.next);
      setPw({ current: '', next: '', confirm: '' });
      logActivity(user.id, 'Changed password');
      toast('Password changed successfully.');
    } catch (e) { toast(e.message, 'error'); }
    setBusy(false);
  };
  const F = (key, label, ph, type = 'text') => (
    <div><label className="lbl">{label}</label>
      <input className="inp" type={type} value={form[key]} placeholder={ph}
        onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))} /></div>
  );
  const P = (key, label) => (
    <div><label className="lbl">{label}</label>
      <input className="inp" type="password" autoComplete={key === 'current' ? 'current-password' : 'new-password'}
        value={pw[key]} onChange={e => setPw(p => ({ ...p, [key]: e.target.value }))} /></div>
  );

  return (
    <Shell user={user} title="Profile">
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(330px,1fr))', gap: 18, alignItems: 'start' }}>
        <div className="card fade" style={{ padding: 22 }}>
          <div style={{ display: 'flex', gap: 14, alignItems: 'center', marginBottom: 18 }}>
            <div style={{ width: 56, height: 56, borderRadius: '50%', background: '#2563eb', color: '#fff',
              display: 'grid', placeItems: 'center', fontSize: 24, fontWeight: 700 }}>
              {(user.name || '?').trim().charAt(0).toUpperCase()}
            </div>
            <div>
              <div style={{ fontWeight: 700, fontSize: 18, color: 'var(--ink)' }}>{user.name}</div>
              <div style={{ color: 'var(--muted)', fontSize: 14 }}>{user.email}</div>
              <span className="badge b-info" style={{ marginTop: 5 }}>{ROLE_LABEL[user.role] || user.role}</span>
              <span className={`badge ${user.status === 'suspended' ? 'b-crit' : 'b-pass'}`} style={{ marginLeft: 6 }}>
                {user.status === 'suspended' ? 'Suspended' : 'Active'}</span>
            </div>
          </div>
          <div style={{ display: 'grid', gap: 12 }}>
            {F('name', 'Full name *', 'Your name')}
            {F('company', 'Company', 'Agency / business name')}
            {F('phone', 'Phone', '+1 555 000 1234', 'tel')}
            <div><label className="lbl">Email (cannot be changed here)</label>
              <input className="inp" value={user.email} disabled style={{ background: 'var(--bg)', color: 'var(--muted)' }} /></div>
          </div>
          <button className="btn" style={{ marginTop: 16 }} onClick={saveProfile} disabled={busy}>Save profile</button>
        </div>

        <div style={{ display: 'grid', gap: 18 }}>
          <div className="card fade" style={{ padding: 22 }}>
            <h2 style={{ fontWeight: 600, fontSize: 16, marginBottom: 14 }}>Change password</h2>
            <div style={{ display: 'grid', gap: 12 }}>
              {P('current', 'Current password')}
              {P('next', 'New password (min. 8 characters)')}
              {P('confirm', 'Confirm new password')}
            </div>
            <button className="btn" style={{ marginTop: 16 }} onClick={savePassword} disabled={busy}>
              {busy ? <span className="spin" /> : null}Change password</button>
          </div>

          <div className="card fade" style={{ padding: 22 }}>
            <h2 style={{ fontWeight: 600, fontSize: 16, marginBottom: 12 }}>Account information</h2>
            <table><tbody>
              <tr><td style={{ fontWeight: 700 }}>Role</td><td>{ROLE_LABEL[user.role] || user.role}</td></tr>
              <tr><td style={{ fontWeight: 700 }}>Email</td><td>{user.email}</td></tr>
              <tr><td style={{ fontWeight: 700 }}>Member since</td>
                <td>{user.createdAt ? new Date(user.createdAt).toLocaleDateString() : '—'}</td></tr>
              <tr><td style={{ fontWeight: 700 }}>Storage mode</td>
                <td>{isSupabaseConfigured
                  ? <span className="badge b-pass">Cloud Mode · Supabase</span>
                  : <span className="badge b-warn">Local Mode</span>}</td></tr>
            </tbody></table>
            {!isSupabaseConfigured && (
              <div style={{ background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 12, padding: 14, marginTop: 14, fontSize: 14 }}>
                <strong>Local Mode limitation:</strong> your account and all data live only in this browser
                (localStorage). Clearing browser data or switching device/browser will lose access to this
                account and its data. Connect Supabase (add the NEXT_PUBLIC_SUPABASE_* environment variables)
                for cloud accounts that work across devices.
              </div>
            )}
          </div>
        </div>
      </div>
    </Shell>
  );
}
