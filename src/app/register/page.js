'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { MapPin, Briefcase, Store } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { registerUser, restoreSession, loadPlatformSettings, isSupabaseConfigured, ADMIN_EMAIL } from '@/lib/store';
import { toast, ModeBadge } from '@/components/ui';

const ROLES = [
  { value: 'seo', Icon: Briefcase, title: 'SEO Specialist', desc: 'Agency or freelancer managing client websites and reports.' },
  { value: 'business', Icon: Store, title: 'Business Owner', desc: 'Local business owner improving your own Google visibility.' },
];

export default function RegisterPage() {
  const router = useRouter();
  const [platform, setPlatform] = useState('Local SEO Toolkit');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [role, setRole] = useState('seo');
  const [company, setCompany] = useState('');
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
    if (name.trim().length < 2) { setError('Enter your full name.'); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setError('Enter a valid email address.'); return; }
    if (password.length < 8) { setError('Password must be at least 8 characters.'); return; }
    if (password !== confirm) { setError('Passwords do not match.'); return; }
    setBusy(true);
    try {
      const user = await registerUser({ name: name.trim(), email, password, role, company: company.trim() });
      toast('Account created — welcome, ' + (user?.name || name.trim()) + '!');
      router.replace('/dashboard');
    } catch (err) {
      // Supabase email-confirmation path: account exists but no session yet.
      if (/confirm your email/i.test(err.message || '')) {
        toast(err.message);
        router.replace('/login');
        return;
      }
      setError(err.message || 'Registration failed.');
      toast(err.message || 'Registration failed.', 'error');
    } finally { setBusy(false); }
  }

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg)', display: 'grid', placeItems: 'center', padding: 20 }}>
      <div className="fade" style={{ width: '100%', maxWidth: 520 }}>
        <Link href="/" style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#2563eb', textDecoration: 'none', justifyContent: 'center', marginBottom: 22 }}>
          <span style={{ width: 40, height: 40, borderRadius: 11, background: '#2563eb', display: 'grid', placeItems: 'center', color: '#fff' }}><MapPin size={20} /></span>
          <span style={{ fontWeight: 700, fontSize: 19 }}>{platform}</span>
        </Link>

        <form onSubmit={submit} className="card" style={{ padding: 30 }}>
          <h1 style={{ fontSize: 23, fontWeight: 700, color: 'var(--ink)' }}>Create your free account</h1>
          <p style={{ color: 'var(--muted)', fontSize: 14, margin: '6px 0 18px' }}>Run local SEO audits, track fixes and export PDF reports.</p>
          <div style={{ marginBottom: 18 }}><ModeBadge /></div>

          {error && <div style={{ background: '#fee2e2', color: '#b91c1c', padding: '11px 14px', borderRadius: 10, fontSize: 14, fontWeight: 600, marginBottom: 16 }}>{error}</div>}

          <span className="lbl">I am a…</span>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(190px,1fr))', gap: 10, marginBottom: 18 }}>
            {ROLES.map((r) => (
              <button key={r.value} type="button" onClick={() => setRole(r.value)} aria-pressed={role === r.value}
                style={{ textAlign: 'left', padding: 14, borderRadius: 12, background: role === r.value ? 'var(--brand-soft)' : '#fff',
                  border: '2px solid ' + (role === r.value ? '#2563eb' : 'var(--border-strong)') }}>
                <div style={{ fontSize: 19, color: '#2563eb', fontWeight: 700 }}><r.Icon size={20} /></div>
                <div style={{ fontWeight: 600, color: 'var(--ink)', margin: '6px 0 3px' }}>{r.title}</div>
                <div style={{ fontSize: 12.5, color: 'var(--muted)', lineHeight: 1.5 }}>{r.desc}</div>
              </button>
            ))}
          </div>

          <label className="lbl" htmlFor="name">Full name</label>
          <input id="name" className="inp" autoComplete="name" placeholder="Your name"
            value={name} onChange={(e) => setName(e.target.value)} required />

          <label className="lbl" htmlFor="email" style={{ marginTop: 16 }}>Email address</label>
          <input id="email" className="inp" type="email" autoComplete="email" placeholder="you@example.com"
            value={email} onChange={(e) => setEmail(e.target.value)} required />

          <label className="lbl" htmlFor="company" style={{ marginTop: 16 }}>
            {role === 'seo' ? 'Agency / company name' : 'Business name'} <span style={{ color: 'var(--faint)', fontWeight: 500 }}>(optional)</span>
          </label>
          <input id="company" className="inp" autoComplete="organization" placeholder={role === 'seo' ? 'Your agency' : 'Your business'}
            value={company} onChange={(e) => setCompany(e.target.value)} />

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(190px,1fr))', gap: 12, marginTop: 16 }}>
            <div>
              <label className="lbl" htmlFor="password">Password</label>
              <input id="password" className="inp" type={showPw ? 'text' : 'password'} autoComplete="new-password"
                placeholder="Min. 8 characters" value={password} onChange={(e) => setPassword(e.target.value)} required />
            </div>
            <div>
              <label className="lbl" htmlFor="confirm">Confirm password</label>
              <input id="confirm" className="inp" type={showPw ? 'text' : 'password'} autoComplete="new-password"
                placeholder="Repeat password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
            </div>
          </div>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13.5, color: 'var(--ink2)', marginTop: 12 }}>
            <input type="checkbox" checked={showPw} onChange={(e) => setShowPw(e.target.checked)} /> Show passwords
          </label>

          <button type="submit" className="btn" disabled={busy} style={{ width: '100%', justifyContent: 'center', padding: 13, marginTop: 18, fontSize: 15 }}>
            {busy ? <><span className="spin" /> Creating account…</> : 'Create free account'}
          </button>

          <p style={{ textAlign: 'center', fontSize: 14, color: 'var(--muted)', marginTop: 18 }}>
            Already have an account? <Link href="/login" style={{ color: '#2563eb', fontWeight: 700, textDecoration: 'none' }}>Log in</Link>
          </p>
        </form>

        {!isSupabaseConfigured && (
          <div className="fade" style={{ background: '#fffbeb', border: '1px solid #fde68a', color: '#92400e', borderRadius: 14, padding: '16px 18px', marginTop: 16, fontSize: 13.5, lineHeight: 1.7 }}>
            <strong>Local Mode — seeded admin account</strong><br />
            Email: <code>{ADMIN_EMAIL}</code> · Password: <code>Admin@12345</code><br />
            <span style={{ color: 'var(--muted)' }}>Accounts &amp; data are stored in this browser only until Supabase is connected.</span>
          </div>
        )}
      </div>
    </div>
  );
}
