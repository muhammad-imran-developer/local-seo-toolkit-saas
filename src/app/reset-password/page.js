'use client';
import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { MapPin } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { resetPassword, loadPlatformSettings, isSupabaseConfigured } from '@/lib/store';
import { toast, ModeBadge, Loading } from '@/components/ui';

function ResetPasswordForm() {
  const router = useRouter();
  const params = useSearchParams();
  const token = params.get('token') || '';
  const [platform, setPlatform] = useState('Local SEO Toolkit');
  const [email, setEmail] = useState(params.get('email') || '');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  useEffect(() => { loadPlatformSettings().then(s => setPlatform(s.platformName || 'Local SEO Toolkit')); }, []);

  async function submit(e) {
    e.preventDefault();
    setError('');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setError('Enter the email address for this account.'); return; }
    if (password.length < 8) { setError('New password must be at least 8 characters.'); return; }
    if (password !== confirm) { setError('Passwords do not match.'); return; }
    setBusy(true);
    try {
      await resetPassword(email, token, password);
      setDone(true);
      toast('Password reset successfully. Please log in.');
      setTimeout(() => router.replace('/login'), 1200);
    } catch (err) {
      setError(err.message || 'Could not reset your password.');
      toast(err.message || 'Could not reset your password.', 'error');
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
          <h1 style={{ fontSize: 23, fontWeight: 700, color: 'var(--ink)' }}>Set a new password</h1>
          <p style={{ color: 'var(--muted)', fontSize: 14, margin: '6px 0 18px' }}>Choose a new password for your account.</p>
          <div style={{ marginBottom: 18 }}><ModeBadge /></div>

          {error && <div style={{ background: '#fee2e2', color: '#b91c1c', padding: '11px 14px', borderRadius: 10, fontSize: 14, fontWeight: 600, marginBottom: 16 }}>{error}</div>}
          {done && <div style={{ background: '#dcfce7', color: '#166534', padding: '11px 14px', borderRadius: 10, fontSize: 14, fontWeight: 600, marginBottom: 16 }}>Password updated — redirecting to log in…</div>}
          {!token && !isSupabaseConfigured && !done && (
            <div style={{ background: '#fef3c7', color: '#92400e', padding: '11px 14px', borderRadius: 10, fontSize: 14, fontWeight: 600, marginBottom: 16, lineHeight: 1.55 }}>
              No reset token found in this link. Request a fresh link from the{' '}
              <Link href="/forgot-password" style={{ color: '#92400e', textDecoration: 'underline' }}>forgot password page</Link>.
            </div>
          )}

          <label className="lbl" htmlFor="email">Email address</label>
          <input id="email" className="inp" type="email" autoComplete="email" placeholder="you@example.com"
            value={email} onChange={(e) => setEmail(e.target.value)} required />

          <label className="lbl" htmlFor="password" style={{ marginTop: 16 }}>New password</label>
          <input id="password" className="inp" type={showPw ? 'text' : 'password'} autoComplete="new-password"
            placeholder="Min. 8 characters" value={password} onChange={(e) => setPassword(e.target.value)} required />

          <label className="lbl" htmlFor="confirm" style={{ marginTop: 16 }}>Confirm new password</label>
          <input id="confirm" className="inp" type={showPw ? 'text' : 'password'} autoComplete="new-password"
            placeholder="Repeat new password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />

          <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13.5, color: 'var(--ink2)', marginTop: 12 }}>
            <input type="checkbox" checked={showPw} onChange={(e) => setShowPw(e.target.checked)} /> Show passwords
          </label>

          <button type="submit" className="btn" disabled={busy || done} style={{ width: '100%', justifyContent: 'center', padding: 13, marginTop: 18, fontSize: 15 }}>
            {busy ? <><span className="spin" /> Updating password…</> : 'Reset password'}
          </button>

          <p style={{ textAlign: 'center', fontSize: 14, color: 'var(--muted)', marginTop: 18 }}>
            <Link href="/login" style={{ color: '#2563eb', fontWeight: 700, textDecoration: 'none' }}>Back to log in</Link>
            {' · '}
            <Link href="/forgot-password" style={{ color: '#2563eb', fontWeight: 700, textDecoration: 'none' }}>Request a new link</Link>
          </p>
        </form>
      </div>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}><Loading text="Loading reset form…" /></div>}>
      <ResetPasswordForm />
    </Suspense>
  );
}
