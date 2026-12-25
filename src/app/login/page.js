'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { MapPin } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { loginUser, restoreSession, loadPlatformSettings, isSupabaseConfigured, ADMIN_EMAIL } from '@/lib/store';
import { toast, ModeBadge } from '@/components/ui';

export default function LoginPage() {
  const router = useRouter();
  const [platform, setPlatform] = useState('Local SEO Toolkit');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    (async () => {
      const s = await loadPlatformSettings();
      setPlatform(s.platformName || 'Local SEO Toolkit');
      const existing = await restoreSession().catch(() => null);
      if (existing) router.replace(existing.role === 'admin' ? '/dashboard/admin' : '/dashboard');
    })();
  }, [router]);

  async function submit(e) {
    e.preventDefault();
    setError('');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setError('Enter a valid email address.'); return; }
    if (!password) { setError('Enter your password.'); return; }
    setBusy(true);
    try {
      const user = await loginUser(email, password);
      toast('Welcome back, ' + (user?.name || '') + '!');
      router.replace(user?.role === 'admin' ? '/dashboard/admin' : '/dashboard');
    } catch (err) {
      setError(err.message || 'Login failed.');
      toast(err.message || 'Login failed.', 'error');
    } finally { setBusy(false); }
  }

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg)', display: 'grid', placeItems: 'center', padding: 20 }}>
      <div className="fade" style={{ width: '100%', maxWidth: 440 }}>
        <Link href="/" style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#2563eb', textDecoration: 'none', justifyContent: 'center', marginBottom: 22 }}>
          <span style={{ width: 40, height: 40, borderRadius: 11, background: '#2563eb', display: 'grid', placeItems: 'center', color: '#fff' }}><MapPin size={20} /></span>
          <span style={{ fontWeight: 700, fontSize: 19 }}>{platform}</span>
        </Link>

        <form onSubmit={submit} className="card" style={{ padding: 30 }}>
          <h1 style={{ fontSize: 23, fontWeight: 700, color: 'var(--ink)' }}>Log in</h1>
          <p style={{ color: 'var(--muted)', fontSize: 14, margin: '6px 0 18px' }}>Access your audits, clients and reports.</p>
          <div style={{ marginBottom: 18 }}><ModeBadge /></div>

          {error && <div style={{ background: '#fee2e2', color: '#b91c1c', padding: '11px 14px', borderRadius: 10, fontSize: 14, fontWeight: 600, marginBottom: 16 }}>{error}</div>}

          <label className="lbl" htmlFor="email">Email address</label>
          <input id="email" className="inp" type="email" autoComplete="email" placeholder="you@example.com"
            value={email} onChange={(e) => setEmail(e.target.value)} required />

          <label className="lbl" htmlFor="password" style={{ marginTop: 16 }}>Password</label>
          <div style={{ display: 'flex', gap: 8 }}>
            <input id="password" className="inp" type={showPw ? 'text' : 'password'} autoComplete="current-password"
              placeholder="Your password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            <button type="button" className="btn-ghost" style={{ flexShrink: 0, padding: '10px 14px' }} onClick={() => setShowPw(!showPw)}>
              {showPw ? 'Hide' : 'Show'}
            </button>
          </div>

          <div style={{ textAlign: 'right', marginTop: 10 }}>
            <Link href="/forgot-password" style={{ color: '#2563eb', fontSize: 13.5, fontWeight: 600, textDecoration: 'none' }}>Forgot password?</Link>
          </div>

          <button type="submit" className="btn" disabled={busy} style={{ width: '100%', justifyContent: 'center', padding: 13, marginTop: 16, fontSize: 15 }}>
            {busy ? <><span className="spin" /> Logging in…</> : 'Log in'}
          </button>

          <p style={{ textAlign: 'center', fontSize: 14, color: 'var(--muted)', marginTop: 18 }}>
            New here? <Link href="/register" style={{ color: '#2563eb', fontWeight: 700, textDecoration: 'none' }}>Create a free account</Link>
          </p>
        </form>

        {!isSupabaseConfigured && (
          <div className="fade" style={{ background: '#fffbeb', border: '1px solid #fde68a', color: '#92400e', borderRadius: 14, padding: '16px 18px', marginTop: 16, fontSize: 13.5, lineHeight: 1.7 }}>
            <strong>Local Mode — seeded admin account</strong><br />
            Email: <code>{ADMIN_EMAIL}</code><br />
            Password: <code>Admin@12345</code><br />
            <span style={{ color: 'var(--muted)' }}>Accounts &amp; data are stored in this browser only until Supabase is connected. Change the admin password after first login.</span>
            <div style={{ marginTop: 10 }}>
              <button type="button" className="btn-ghost" style={{ padding: '7px 14px', fontSize: 13 }}
                onClick={() => { setEmail(ADMIN_EMAIL); setPassword('Admin@12345'); toast('Admin credentials filled — click Log in.'); }}>
                Fill admin credentials
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
