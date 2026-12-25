'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { MapPin } from 'lucide-react';
import { requestPasswordReset, loadPlatformSettings, isSupabaseConfigured } from '@/lib/store';
import { toast, ModeBadge } from '@/components/ui';

export default function ForgotPasswordPage() {
  const [platform, setPlatform] = useState('Local SEO Toolkit');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [localResetLink, setLocalResetLink] = useState('');

  useEffect(() => {
    (async () => { const s = await loadPlatformSettings(); setPlatform(s.platformName || 'Local SEO Toolkit'); })();
  }, []);

  async function submit(e) {
    e.preventDefault();
    setError(''); setMessage(''); setLocalResetLink('');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setError('Enter a valid email address.'); return; }
    setBusy(true);
    try {
      const result = await requestPasswordReset(email);
      if (result && typeof result === 'object' && result.localResetLink) {
        setLocalResetLink(result.localResetLink);
        setMessage('Local Mode: no email is sent. Use the secure reset link below — it expires in 1 hour.');
        toast('Reset link generated.');
      } else {
        setMessage(typeof result === 'string' ? result : 'If an account exists for this email, a reset link has been sent.');
        toast('Password reset requested.');
      }
    } catch (err) {
      setError(err.message || 'Could not request a password reset.');
      toast(err.message || 'Could not request a password reset.', 'error');
    } finally { setBusy(false); }
  }

  async function copyLink() {
    const full = window.location.origin + localResetLink;
    try { await navigator.clipboard.writeText(full); toast('Reset link copied.'); }
    catch { toast('Copy failed — select and copy the link manually.', 'error'); }
  }

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg)', display: 'grid', placeItems: 'center', padding: 20 }}>
      <div className="fade" style={{ width: '100%', maxWidth: 440 }}>
        <Link href="/" style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#2563eb', textDecoration: 'none', justifyContent: 'center', marginBottom: 22 }}>
          <span style={{ width: 40, height: 40, borderRadius: 11, background: '#2563eb', display: 'grid', placeItems: 'center', color: '#fff' }}><MapPin size={20} /></span>
          <span style={{ fontWeight: 700, fontSize: 19 }}>{platform}</span>
        </Link>

        <form onSubmit={submit} className="card" style={{ padding: 30 }}>
          <h1 style={{ fontSize: 23, fontWeight: 700, color: 'var(--ink)' }}>Forgot password</h1>
          <p style={{ color: 'var(--muted)', fontSize: 14, margin: '6px 0 18px', lineHeight: 1.6 }}>
            Enter your account email and we&apos;ll {isSupabaseConfigured ? 'email you a reset link.' : 'generate a reset link for this browser.'}
          </p>
          <div style={{ marginBottom: 18 }}><ModeBadge /></div>

          {error && <div style={{ background: '#fee2e2', color: '#b91c1c', padding: '11px 14px', borderRadius: 10, fontSize: 14, fontWeight: 600, marginBottom: 16 }}>{error}</div>}
          {message && <div style={{ background: '#dcfce7', color: '#166534', padding: '11px 14px', borderRadius: 10, fontSize: 14, fontWeight: 600, marginBottom: 16, lineHeight: 1.55 }}>{message}</div>}

          {localResetLink && (
            <div style={{ background: 'var(--brand-soft)', border: '1px solid #bfdbfe', borderRadius: 12, padding: 16, marginBottom: 18 }}>
              <div style={{ fontWeight: 600, color: 'var(--ink)', fontSize: 14, marginBottom: 8 }}>Your local reset link</div>
              <div style={{ fontSize: 12.5, color: '#1e40af', wordBreak: 'break-all', lineHeight: 1.6 }}>{localResetLink}</div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 14 }}>
                <Link href={localResetLink} className="btn" style={{ textDecoration: 'none', padding: '9px 16px' }}>Reset password now →</Link>
                <button type="button" className="btn-ghost" style={{ padding: '9px 16px' }} onClick={copyLink}>Copy link</button>
              </div>
            </div>
          )}

          <label className="lbl" htmlFor="email">Email address</label>
          <input id="email" className="inp" type="email" autoComplete="email" placeholder="you@example.com"
            value={email} onChange={(e) => setEmail(e.target.value)} required />

          <button type="submit" className="btn" disabled={busy} style={{ width: '100%', justifyContent: 'center', padding: 13, marginTop: 18, fontSize: 15 }}>
            {busy ? <><span className="spin" /> Requesting…</> : (localResetLink ? 'Generate a new reset link' : 'Request reset link')}
          </button>

          <p style={{ textAlign: 'center', fontSize: 14, color: 'var(--muted)', marginTop: 18 }}>
            Remembered it? <Link href="/login" style={{ color: '#2563eb', fontWeight: 700, textDecoration: 'none' }}>Back to log in</Link>
          </p>
        </form>
      </div>
    </div>
  );
}
