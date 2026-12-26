'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import Shell from '@/components/Shell';
import { useAuth, toast, ScoreRing, Empty, Loading, IssueList, ConfirmDialog } from '@/components/ui';
import { list, add, update, remove, logActivity, getSettings, usageToday } from '@/lib/store';

function fmtDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return isNaN(d) ? '—' : d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}
function normalizeUrl(raw) {
  let u = (raw || '').trim();
  if (!u) return '';
  if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
  return u;
}
// Map any check status the API returns onto an honest, clearly-labelled badge.
function checkBadge(check) {
  const s = String(check?.status || '').toLowerCase().replace(/[\s_]+/g, '-');
  if (['pass', 'passed', 'ok', 'good', 'verified'].includes(s)) return { cls: 'b-pass', label: 'Verified · Pass' };
  if (['fail', 'failed', 'critical', 'error', 'missing'].includes(s)) return { cls: 'b-crit', label: 'Verified · Fail' };
  if (['warning', 'warn', 'partial'].includes(s)) return { cls: 'b-warn', label: 'Warning' };
  if (s === 'manual') return { cls: 'b-info', label: 'Manual check' };
  if (['not-tested', 'not_tested', 'unknown', 'skipped', 'na', 'n/a'].includes(s) || !s) return { cls: 'b-gray', label: 'Not tested' };
  return { cls: 'b-gray', label: check.status };
}
function summaryFrom(result) {
  const issues = result?.issues || [];
  const checks = result?.checks || [];
  const count = (list, pred) => list.filter(pred).length;
  return {
    critical: count(issues, (i) => i.priority === 'critical') ||
      count(checks, (c) => ['fail', 'failed', 'critical'].includes(String(c.status).toLowerCase())),
    warning: count(issues, (i) => i.priority === 'warning') ||
      count(checks, (c) => ['warning', 'warn', 'partial', 'manual'].includes(String(c.status).toLowerCase())),
    passed: count(issues, (i) => i.priority === 'passed') ||
      count(checks, (c) => ['pass', 'passed', 'ok'].includes(String(c.status).toLowerCase())),
    pagesCrawled: result?.crawlSummary?.pagesCrawled ?? result?.crawlSummary?.pages ?? undefined,
  };
}

const EMPTY_FORM = {
  name: '', website: '', address: '', city: '', state: '', country: '',
  phone: '', category: '', services: '',
};

export default function LocalAuditPage() {
  const user = useAuth();
  const [settings, setSettings] = useState(null);
  const [confirmState, setConfirmState] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [profiles, setProfiles] = useState([]);
  const [history, setHistory] = useState([]);
  const [current, setCurrent] = useState(null);
  const [running, setRunning] = useState(false);

  function refresh(uid) {
    const audits = list('audits', uid).filter((a) => a.type === 'local');
    setHistory(audits);
    // Tracker rows (Phase 4) share this collection — not business profiles.
    setProfiles(list('businessProfiles', uid).filter((p) => !String(p.type || '').endsWith('-tracker')));
    return audits;
  }

  useEffect(() => {
    if (!user) return;
    setSettings(getSettings());
    const audits = refresh(user.id);
    const id = new URLSearchParams(window.location.search).get('id');
    if (id) {
      const found = audits.find((a) => a.id === id);
      if (found) { setCurrent(found); if (found.business) setForm({ ...EMPTY_FORM, ...found.business }); }
    }
  }, [user]);

  if (!user) return <Loading text="Loading Local SEO Audit…" />;

  const enabled = settings?.toolsEnabled?.['local-audit'] !== false;
  const usageLimit = settings?.usageLimitPerDay ?? 100;
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  function loadProfile(id) {
    const p = profiles.find((x) => x.id === id);
    if (!p) return;
    setForm({
      name: p.name || '', website: p.website || p.url || '', address: p.address || '',
      city: p.city || '', state: p.state || '', country: p.country || '',
      phone: p.phone || '', category: p.category || '',
      services: Array.isArray(p.services) ? p.services.join(', ') : p.services || '',
    });
    toast('Business profile loaded into the form.');
  }

  async function runAudit(e) {
    e.preventDefault();
    const business = {
      name: form.name.trim(), website: normalizeUrl(form.website),
      address: form.address.trim(), city: form.city.trim(), state: form.state.trim(),
      country: form.country.trim(), phone: form.phone.trim(), category: form.category.trim(),
      services: form.services.split(/[,\n]/).map((s) => s.trim()).filter(Boolean),
    };
    if (!business.name) { toast('Enter the business name.', 'error'); return; }
    if (!business.website) { toast('Enter the business website.', 'error'); return; }
    try { new URL(business.website); } catch { toast('That website does not look like a valid URL.', 'error'); return; }
    if (!business.city) { toast('Enter the city — local checks need a location.', 'error'); return; }
    if (usageToday(user.id) >= usageLimit) {
      toast('Daily usage limit reached (' + usageLimit + ' audits/day). Try again tomorrow.', 'error');
      return;
    }
    setRunning(true);
    try {
      const res = await fetch('/api/tools', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tool: 'local-audit', url: business.website, business }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) throw new Error(data?.error || 'Local audit failed. Check the website and try again.');
      const result = data.result || {};
      const score = result.score ?? result.scores?.local ?? result.scores?.overall ?? null;
      const saved = add('audits', {
        userId: user.id, type: 'local', url: business.website, businessName: business.name,
        business, score, scores: { overall: score, local: score },
        checks: result.checks || [], issues: result.issues || [],
        crawlSummary: result.crawlSummary || null, summary: summaryFrom(result),
      });
      // Keep one business profile per business+website, updated on each audit.
      const existing = list('businessProfiles', user.id).find(
        (p) => (p.name || '').toLowerCase() === business.name.toLowerCase() &&
          normalizeUrl(p.website || p.url || '') === business.website
      );
      const profileData = { ...business, services: business.services.join(', '), lastScore: score, lastAuditAt: saved.createdAt };
      if (existing) update('businessProfiles', existing.id, profileData);
      else add('businessProfiles', { userId: user.id, ...profileData });
      logActivity(user.id, 'Ran local SEO audit for ' + business.name + ' (score ' + (score ?? '—') + ')');
      setCurrent(saved);
      refresh(user.id);
      toast('Local audit complete — score ' + (score ?? '—') + '/100. Business profile saved.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      toast(err.message || 'Local audit failed.', 'error');
    } finally { setRunning(false); }
  }

  function viewAudit(a) {
    setCurrent(a);
    if (a.business) setForm({ ...EMPTY_FORM, ...a.business, services: Array.isArray(a.business.services) ? a.business.services.join(', ') : a.business.services || '' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function deleteAudit(a) {
    setConfirmState({ title: 'Delete this audit?', message: 'Delete this local audit for ' + (a.businessName || a.url || 'this business') + '?' + ' This cannot be undone.', confirmLabel: 'Delete audit', onConfirm: () => {
    remove('audits', a.id);
    if (current?.id === a.id) setCurrent(null);
    refresh(user.id);
    logActivity(user.id, 'Deleted local audit for ' + (a.businessName || a.url || ''));
    toast('Audit deleted.');
    } });
  }

  const checks = current?.checks || [];
  const crawl = current?.crawlSummary;

  return (
    <Shell user={user} title="Local SEO Audit">
      {!enabled && (
        <Empty title="This tool is disabled" hint="The Local SEO Audit tool has been disabled by the administrator in platform settings."
          action={<Link href="/dashboard" className="btn" style={{ textDecoration: 'none' }}>Back to dashboard</Link>} />
      )}

      {enabled && (
        <>
          <form onSubmit={runAudit} className="card fade" style={{ padding: 24, marginBottom: 20 }}>
            <h2 style={{ fontWeight: 700, fontSize: 18, color: 'var(--ink)' }}>Audit a local business</h2>
            <p style={{ color: 'var(--muted)', fontSize: 13.5, margin: '5px 0 18px', lineHeight: 1.6 }}>
              We crawl the website and verify local signals we can actually check (NAP, schema, location pages).
              Anything that needs a human or a Google account is labelled <strong>Manual check</strong> or <strong>Not tested</strong> — never guessed.
              Audits used today: {usageToday(user.id)} / {usageLimit}.
            </p>

            {profiles.length > 0 && (
              <div style={{ marginBottom: 16, maxWidth: 420 }}>
                <label className="lbl" htmlFor="profile">Load a saved business profile</label>
                <select id="profile" className="inp" defaultValue="" onChange={(e) => loadProfile(e.target.value)}>
                  <option value="">Select a saved business…</option>
                  {profiles.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}{p.city ? ' — ' + p.city : ''}{p.lastScore != null ? ' (last score ' + p.lastScore + ')' : ''}</option>
                  ))}
                </select>
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(220px,1fr))', gap: 14 }}>
              <div>
                <label className="lbl" htmlFor="name">Business name *</label>
                <input id="name" className="inp" placeholder="e.g. Bright Smile Dental" value={form.name} onChange={set('name')} disabled={running} required />
              </div>
              <div>
                <label className="lbl" htmlFor="website">Website *</label>
                <input id="website" className="inp" placeholder="https://example.com" value={form.website} onChange={set('website')} disabled={running} required />
              </div>
              <div>
                <label className="lbl" htmlFor="category">Primary category</label>
                <input id="category" className="inp" placeholder="e.g. Dentist" value={form.category} onChange={set('category')} disabled={running} />
              </div>
              <div>
                <label className="lbl" htmlFor="phone">Phone</label>
                <input id="phone" className="inp" placeholder="e.g. (555) 123-4567" value={form.phone} onChange={set('phone')} disabled={running} />
              </div>
              <div style={{ gridColumn: 'span 2' }}>
                <label className="lbl" htmlFor="address">Street address</label>
                <input id="address" className="inp" placeholder="Street address as shown on Google" value={form.address} onChange={set('address')} disabled={running} />
              </div>
              <div>
                <label className="lbl" htmlFor="city">City *</label>
                <input id="city" className="inp" placeholder="City" value={form.city} onChange={set('city')} disabled={running} required />
              </div>
              <div>
                <label className="lbl" htmlFor="state">State / Province</label>
                <input id="state" className="inp" placeholder="State" value={form.state} onChange={set('state')} disabled={running} />
              </div>
              <div>
                <label className="lbl" htmlFor="country">Country</label>
                <input id="country" className="inp" placeholder="Country" value={form.country} onChange={set('country')} disabled={running} />
              </div>
              <div style={{ gridColumn: 'span 2' }}>
                <label className="lbl" htmlFor="services">Services (comma separated)</label>
                <input id="services" className="inp" placeholder="e.g. Teeth whitening, Implants, Braces" value={form.services} onChange={set('services')} disabled={running} />
              </div>
            </div>

            <button type="submit" className="btn" disabled={running} style={{ marginTop: 18, padding: '12px 28px', fontSize: 15 }}>
              {running ? <><span className="spin" /> Running local audit…</> : 'Run local audit'}
            </button>
            {running && <Loading variant="progress" text="Crawling the website and verifying local SEO signals…" />}
          </form>

          {current && (
            <div className="fade">
              <div className="card" style={{ padding: 24, marginBottom: 16 }}>
                <div style={{ display: 'flex', gap: 26, flexWrap: 'wrap', alignItems: 'center' }}>
                  <ScoreRing score={current.score ?? current.scores?.local} label="Local SEO score" size={124} />
                  <div style={{ flex: '1 1 300px' }}>
                    <h2 style={{ fontWeight: 700, fontSize: 18, color: 'var(--ink)' }}>{current.businessName || current.business?.name || current.url}</h2>
                    <p style={{ color: 'var(--muted)', fontSize: 13, marginTop: 4, wordBreak: 'break-all' }}>
                      {current.url} · Audited {fmtDate(current.createdAt)}
                      {current.business?.city ? ' · ' + [current.business.city, current.business.state, current.business.country].filter(Boolean).join(', ') : ''}
                    </p>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
                      <span className="badge b-crit">{current.summary?.critical ?? 0} critical</span>
                      <span className="badge b-warn">{current.summary?.warning ?? 0} warnings</span>
                      <span className="badge b-pass">{current.summary?.passed ?? 0} passed</span>
                      {current.summary?.pagesCrawled != null && <span className="badge b-info">{current.summary.pagesCrawled} pages crawled</span>}
                    </div>
                    <div style={{ marginTop: 14, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <Link href="/dashboard/gbp-audit" className="btn-ghost" style={{ textDecoration: 'none' }}>Also run a GBP audit</Link>
                      <Link href="/dashboard/reports" className="btn-ghost" style={{ textDecoration: 'none' }}>Create PDF report</Link>
                    </div>
                  </div>
                </div>
                {crawl && typeof crawl === 'object' && Object.keys(crawl).length > 0 && (
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 20 }}>
                    {Object.entries(crawl).filter(([, v]) => ['string', 'number', 'boolean'].includes(typeof v)).map(([k, v]) => (
                      <span key={k} className="badge b-gray">{k.replace(/([A-Z])/g, ' $1')}: {String(v)}</span>
                    ))}
                  </div>
                )}
              </div>

              <div className="card" style={{ padding: 24, marginBottom: 16, overflowX: 'auto' }}>
                <h3 style={{ fontWeight: 700, fontSize: 16, color: 'var(--ink)' }}>Local checks</h3>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '12px 0 16px' }}>
                  <span className="badge b-pass">Verified · Pass</span>
                  <span className="badge b-crit">Verified · Fail</span>
                  <span className="badge b-warn">Warning</span>
                  <span className="badge b-info">Manual check — verify yourself</span>
                  <span className="badge b-gray">Not tested — no data source</span>
                </div>
                {checks.length === 0 ? (
                  <Empty title="No check details returned" hint="The audit returned a score without individual checks. See issues below." />
                ) : (
                  <table>
                    <thead><tr><th>Check</th><th>Status</th><th>Detail</th><th>Recommendation</th></tr></thead>
                    <tbody>
                      {checks.map((c, idx) => {
                        const badge = checkBadge(c);
                        return (
                          <tr key={idx}>
                            <td style={{ fontWeight: 700, minWidth: 180 }}>{c.name || c.title || 'Check'}</td>
                            <td style={{ whiteSpace: 'nowrap' }}><span className={'badge ' + badge.cls}>{badge.label}</span></td>
                            <td style={{ color: 'var(--ink2)', minWidth: 220 }}>{c.detail || c.explanation || c.description || '—'}</td>
                            <td style={{ color: '#166534', minWidth: 220 }}>{c.recommendation || c.solution || c.fix || '—'}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>

              {(current.issues || []).length > 0 && (
                <div className="card" style={{ padding: 24, marginBottom: 20 }}>
                  <h3 style={{ fontWeight: 700, fontSize: 16, color: 'var(--ink)', marginBottom: 16 }}>Issues &amp; fixes</h3>
                  <IssueList issues={current.issues} />
                </div>
              )}
            </div>
          )}

          <div className="card fade" style={{ padding: 24, overflowX: 'auto' }}>
            <h3 style={{ fontWeight: 700, fontSize: 16, color: 'var(--ink)', marginBottom: 8 }}>Local audit history</h3>
            {history.length === 0 ? (
              <Empty title="No local audits yet" hint="Run your first local audit above — the business profile is saved for reuse." />
            ) : (
              <table>
                <thead><tr><th>Date</th><th>Business</th><th>City</th><th>Website</th><th>Score</th><th>Critical</th><th></th></tr></thead>
                <tbody>
                  {history.map((a) => {
                    const score = a.score ?? a.scores?.local;
                    return (
                      <tr key={a.id} style={current?.id === a.id ? { background: 'var(--brand-soft)' } : undefined}>
                        <td style={{ whiteSpace: 'nowrap', color: 'var(--muted)' }}>{fmtDate(a.createdAt)}</td>
                        <td style={{ fontWeight: 700 }}>{a.businessName || a.business?.name || '—'}</td>
                        <td>{a.business?.city || '—'}</td>
                        <td style={{ wordBreak: 'break-all', maxWidth: 280 }}>{a.url || '—'}</td>
                        <td>{score != null
                          ? <span className={'badge ' + (score >= 80 ? 'b-pass' : score >= 55 ? 'b-warn' : 'b-crit')}>{Math.round(score)}/100</span>
                          : '—'}</td>
                        <td>{(a.summary?.critical ?? 0) > 0 ? <span className="badge b-crit">{a.summary.critical}</span> : <span className="badge b-pass">0</span>}</td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          <button className="btn-ghost" style={{ padding: '6px 14px', marginRight: 8 }} onClick={() => viewAudit(a)}>View</button>
                          <button className="btn-danger" style={{ padding: '7px 14px' }} onClick={() => deleteAudit(a)}>Delete</button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}
      <ConfirmDialog state={confirmState} onClose={() => setConfirmState(null)} />
    </Shell>
  );
}
