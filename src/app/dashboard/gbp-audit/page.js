'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import Shell from '@/components/Shell';
import { useAuth, toast, ScoreRing, Empty, Loading, ConfirmDialog } from '@/components/ui';
import { list, add, remove, logActivity, getSettings, usageToday } from '@/lib/store';
import { gbpChecklistScore } from '@/lib/content';
import { GBP_FACTORS, GBP_METRICS, GBP_MANUAL_LABEL, normalizeGbpFactors, gbpFactorScore, validateGbpMetrics, gbpMetricsList } from '@/lib/gbp-factors';
import { MapPin, Search, ExternalLink } from 'lucide-react';

function fmtDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return isNaN(d) ? '—' : d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}
function splitList(v) {
  if (Array.isArray(v)) return v;
  return String(v || '').split(/[,\n]/).map((s) => s.trim()).filter(Boolean);
}
function checkBadge(check) {
  const s = String(check?.status || '').toLowerCase().replace(/[\s_]+/g, '-');
  if (['pass', 'passed', 'ok', 'good'].includes(s)) return { cls: 'b-pass', label: 'Pass' };
  if (['fail', 'failed', 'critical', 'missing'].includes(s)) return { cls: 'b-crit', label: 'Fail' };
  if (['warning', 'warn', 'partial'].includes(s)) return { cls: 'b-warn', label: 'Needs work' };
  if (s === 'manual') return { cls: 'b-info', label: 'Manual check' };
  if (['not-tested', 'unknown', 'skipped', 'na', 'n/a'].includes(s) || !s) return { cls: 'b-gray', label: 'Not tested' };
  return { cls: 'b-gray', label: check.status };
}

const EMPTY_FORM = {
  name: '', primaryCategory: '', additionalCategories: '', description: '',
  hours: '', services: '', products: '', website: '', phone: '', address: '',
  photosCount: '', reviewsCount: '', avgRating: '', respondsToReviews: 'unknown',
  attributes: '', postsFrequency: 'never', qa: 'unknown',
};

export default function GbpAuditPage() {
  const user = useAuth();
  const [settings, setSettings] = useState(null);
  const [confirmState, setConfirmState] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [history, setHistory] = useState([]);
  const [current, setCurrent] = useState(null);
  const [running, setRunning] = useState(false);
  // GBP Presence Check (evidence from the website link)
  const [presenceForm, setPresenceForm] = useState({ url: '', businessName: '', city: '' });
  const [presence, setPresence] = useState(null);
  const [presenceRunning, setPresenceRunning] = useState(false);
  const [presenceHistory, setPresenceHistory] = useState([]);
  // Phase 3: 24 GMB factors + 11 metrics (manual entry only)
  const [factors, setFactors] = useState(() => normalizeGbpFactors([]));
  const [metrics, setMetrics] = useState({});
  const setFactor = (id, patch) => setFactors((fs) => fs.map((f) => (f.id === id ? { ...f, ...patch } : f)));
  const liveFactorScore = gbpFactorScore(factors);

  function refresh(uid) {
    const all = list('audits', uid).filter((a) => a.type === 'gbp');
    const audits = all.filter((a) => a.subtype !== 'presence');
    setHistory(audits);
    setPresenceHistory(all.filter((a) => a.subtype === 'presence'));
    return audits;
  }

  async function runPresence(e) {
    e.preventDefault();
    const target = presenceForm.url.trim();
    if (!target) { toast('Please enter the website link.', 'error'); return; }
    setPresenceRunning(true);
    try {
      const res = await fetch('/api/gbp-presence', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: target,
          businessName: presenceForm.businessName.trim(),
          city: presenceForm.city.trim(),
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) throw new Error(data?.error || 'GBP presence check failed.');
      const result = data.result;
      setPresence(result);
      // Detected values fill empty inputs (editable) for manual verify.
      setPresenceForm((f) => ({
        ...f,
        businessName: f.businessName || result.detected?.businessName || '',
        city: f.city || result.detected?.city || '',
      }));
      const saved = add('audits', {
        userId: user.id, type: 'gbp', subtype: 'presence', url: result.websiteUrl || target,
        businessName: presenceForm.businessName.trim() || result.detected?.businessName || '',
        score: null, scores: {}, issues: [], summary: {}, presence: result,
      });
      logActivity(user.id, 'Ran GBP presence check for ' + target + ' (' + result.verdict.level + ' evidence)');
      refresh(user.id);
      toast('GBP presence check complete — ' + result.verdict.title);
      void saved;
    } catch (err) {
      toast(err.message || 'GBP presence check failed.', 'error');
    } finally { setPresenceRunning(false); }
  }

  function deletePresence(a) {
    setConfirmState({
      title: 'Delete this check?',
      message: 'Delete this GBP presence check for ' + (a.url || 'this site') + '? This cannot be undone.',
      confirmLabel: 'Delete check',
      onConfirm: () => {
        remove('audits', a.id);
        refresh(user.id);
        toast('Presence check deleted.');
      },
    });
  }

  useEffect(() => {
    if (!user) return;
    setSettings(getSettings());
    const audits = refresh(user.id);
    const id = new URLSearchParams(window.location.search).get('id');
    if (id) {
      const found = audits.find((a) => a.id === id);
      if (found) { setCurrent(found); if (found.form) setForm({ ...EMPTY_FORM, ...found.form }); setFactors(normalizeGbpFactors(found.gbpFactors)); setMetrics(found.gbpMetrics || {}); }
    }
  }, [user]);

  if (!user) return <Loading text="Loading GBP Audit…" />;

  const enabled = settings?.toolsEnabled?.['gbp-audit'] !== false;
  const usageLimit = settings?.usageLimitPerDay ?? 100;
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  function runAudit(e) {
    e.preventDefault();
    if (!form.name.trim()) { toast('Enter the business name as it appears on Google.', 'error'); return; }
    if (!form.primaryCategory.trim()) { toast('Enter the primary GBP category.', 'error'); return; }
    const rating = form.avgRating === '' ? null : Number(form.avgRating);
    if (rating != null && (isNaN(rating) || rating < 0 || rating > 5)) { toast('Average rating must be between 0 and 5.', 'error'); return; }
    const metricCheck = validateGbpMetrics(metrics);
    if (metricCheck.errors.length) { toast(metricCheck.errors[0], 'error'); return; }
    const factorScore = gbpFactorScore(factors);
    if (!factorScore.checked) { toast('Mark at least one of the 24 GMB factors YES or NO (Not Checked factors are excluded from the score).', 'error'); return; }
    if (usageToday(user.id) >= usageLimit) {
      toast('Daily usage limit reached (' + usageLimit + ' audits/day). Try again tomorrow.', 'error');
      return;
    }

    const input = {
      name: form.name.trim(), businessName: form.name.trim(),
      primaryCategory: form.primaryCategory.trim(), category: form.primaryCategory.trim(),
      additionalCategories: splitList(form.additionalCategories),
      description: form.description.trim(),
      hours: form.hours.trim(), openingHours: form.hours.trim(),
      services: splitList(form.services), products: splitList(form.products),
      website: form.website.trim(), phone: form.phone.trim(), address: form.address.trim(),
      photosCount: Number(form.photosCount) || 0, photoCount: Number(form.photosCount) || 0,
      reviewsCount: Number(form.reviewsCount) || 0, reviewCount: Number(form.reviewsCount) || 0,
      avgRating: rating, rating,
      respondsToReviews: form.respondsToReviews,
      attributes: splitList(form.attributes),
      postsFrequency: form.postsFrequency, postFrequency: form.postsFrequency,
      qa: form.qa, hasQA: form.qa === 'yes', hasQa: form.qa === 'yes',
    };

    setRunning(true);
    try {
      const result = gbpChecklistScore(input) || {};
      // Phase 3: primary score is the manual 24-factor checklist score.
      const score = factorScore.score;
      const checks = result.checks || [];
      const issues = checks
        .filter((c) => ['fail', 'failed', 'critical', 'warning', 'warn', 'partial'].includes(String(c.status).toLowerCase()))
        .map((c) => ({
          name: c.name || c.title || 'GBP check', checkId: c.checkId,
          explanation: c.detail || c.explanation || '',
          solution: c.recommendation || c.solution || '',
          priority: ['fail', 'failed', 'critical'].includes(String(c.status).toLowerCase()) ? 'critical' : 'warning',
          category: 'Google Business Profile',
        }));
      const factorIssues = factors.filter((f) => f.status === 'no').map((f) => ({
        name: f.label, checkId: 'gbp-factor-' + f.id,
        explanation: f.notes || 'Marked NO in the manual GMB factor checklist.',
        solution: 'Add or fix "' + f.label + '" on the Google Business Profile, then re-check.',
        priority: 'warning', category: 'Google Business Profile',
      }));
      const allIssues = [...issues, ...factorIssues];
      const summary = {
        critical: issues.filter((i) => i.priority === 'critical').length,
        warning: allIssues.filter((i) => i.priority === 'warning').length,
        passed: checks.filter((c) => ['pass', 'passed', 'ok'].includes(String(c.status).toLowerCase())).length,
        factorsYes: factorScore.yes, factorsNo: factorScore.no, factorsNotChecked: factorScore.notChecked,
      };
      const evidenceSource = presence || presenceHistory[0]?.presence || null;
      const saved = add('audits', {
        userId: user.id, type: 'gbp', url: input.website, businessName: input.name,
        business: input, form: { ...form }, score, scores: { overall: score, local: score },
        checks, issues: allIssues, summary,
        gbpFactors: normalizeGbpFactors(factors), gbpMetrics: metricCheck.cleaned,
        gbpScore: factorScore, scoreLabel: 'Manual checklist score',
        presenceEvidence: evidenceSource ? {
          verdict: evidenceSource.verdict, websiteUrl: evidenceSource.websiteUrl || '',
          evidence: (evidenceSource.evidence || []).filter((e) => e.found),
        } : null,
      });
      logActivity(user.id, 'Ran GBP audit for ' + input.name + ' (score ' + (score ?? '—') + ')');
      setCurrent(saved);
      refresh(user.id);
      toast('GBP audit complete — manual checklist score ' + (score ?? '—') + '/100 (' + factorScore.yes + ' YES / ' + factorScore.no + ' NO, ' + factorScore.notChecked + ' not checked).');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      toast(err.message || 'GBP scoring failed. Check the form values and try again.', 'error');
    } finally { setRunning(false); }
  }

  function viewAudit(a) {
    setCurrent(a);
    if (a.form) setForm({ ...EMPTY_FORM, ...a.form });
    setFactors(normalizeGbpFactors(a.gbpFactors));
    setMetrics(a.gbpMetrics || {});
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function deleteAudit(a) {
    setConfirmState({ title: 'Delete this audit?', message: 'Delete this GBP audit for ' + (a.businessName || 'this business') + '?' + ' This cannot be undone.', confirmLabel: 'Delete audit', onConfirm: () => {
    remove('audits', a.id);
    if (current?.id === a.id) setCurrent(null);
    refresh(user.id);
    logActivity(user.id, 'Deleted GBP audit for ' + (a.businessName || ''));
    toast('Audit deleted.');
    } });
  }

  const checks = current?.checks || [];
  const descLen = form.description.length;

  return (
    <Shell user={user} title="GBP Audit">
      {!enabled && (
        <Empty title="This tool is disabled" hint="The GBP Audit tool has been disabled by the administrator in platform settings."
          action={<Link href="/dashboard" className="btn" style={{ textDecoration: 'none' }}>Back to dashboard</Link>} />
      )}

      {enabled && (
        <>
          {/* GBP Presence Check — evidence from the website link */}
          <form onSubmit={runPresence} className="card fade" style={{ padding: 24, marginBottom: 20 }}>
            <h2 style={{ fontWeight: 700, fontSize: 18, color: 'var(--ink)', display: 'flex', gap: 8, alignItems: 'center' }}>
              <MapPin size={20} color="#2563eb" /> GBP Presence Check — from the website link
            </h2>
            <p style={{ color: 'var(--muted)', fontSize: 13.5, margin: '5px 0 14px', lineHeight: 1.65 }}>
              Enter the website link — we check the website for Google Business Profile evidence:
              Google Maps / review links, Place ID, g.page link and LocalBusiness schema.
            </p>
            <div style={{ background: '#fffbeb', border: '1px solid #fde68a', color: '#92400e', borderRadius: 12, padding: '12px 16px', fontSize: 13, lineHeight: 1.65, marginBottom: 16 }}>
              <strong>Honest limit:</strong> Without the Google Places API, no tool can confirm 100% from a website
              whether a Google Business Profile exists or not. This check gives a verdict based on the evidence on the website —
              &quot;no evidence found&quot; means the website does not link to a profile; a profile may still exist.
              Use the manual verification links below to confirm on Google.
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(220px,1fr))', gap: 14 }}>
              <div style={{ gridColumn: 'span 2' }}>
                <label className="lbl" htmlFor="presenceUrl">Website link *</label>
                <input id="presenceUrl" className="inp" placeholder="https://example.com"
                  value={presenceForm.url} disabled={presenceRunning} required
                  onChange={(e) => setPresenceForm((f) => ({ ...f, url: e.target.value }))} />
              </div>
              <div>
                <label className="lbl" htmlFor="presenceName">Business name (optional)</label>
                <input id="presenceName" className="inp" placeholder="Auto-detect from website"
                  value={presenceForm.businessName} disabled={presenceRunning}
                  onChange={(e) => setPresenceForm((f) => ({ ...f, businessName: e.target.value }))} />
              </div>
              <div>
                <label className="lbl" htmlFor="presenceCity">City (optional)</label>
                <input id="presenceCity" className="inp" placeholder="Auto-detect from schema"
                  value={presenceForm.city} disabled={presenceRunning}
                  onChange={(e) => setPresenceForm((f) => ({ ...f, city: e.target.value }))} />
              </div>
            </div>
            <button type="submit" className="btn" disabled={presenceRunning} style={{ marginTop: 16, padding: '12px 28px', fontSize: 15 }}>
              {presenceRunning
                ? <><span className="spin" /> Checking website for GBP evidence…</>
                : <><Search size={16} /> Check GBP evidence</>}
            </button>
            {presenceRunning && <Loading variant="progress" text="Checking the homepage and contact/about pages…" />}

            {presence && (
              <div style={{ marginTop: 20 }}>
                <div style={{
                  borderRadius: 12, padding: '14px 18px', lineHeight: 1.65, fontSize: 14,
                  background: presence.verdict.level === 'strong' ? '#f0fdf4' : presence.verdict.level === 'some' ? '#fffbeb' : '#fef2f2',
                  border: '1px solid ' + (presence.verdict.level === 'strong' ? '#bbf7d0' : presence.verdict.level === 'some' ? '#fde68a' : '#fecaca'),
                  color: presence.verdict.level === 'strong' ? '#166534' : presence.verdict.level === 'some' ? '#92400e' : '#991b1b',
                }}>
                  <strong style={{ fontSize: 15.5 }}>{presence.verdict.title}</strong>
                  <div style={{ marginTop: 6 }}>{presence.verdict.explanation}</div>
                  <div style={{ marginTop: 8, fontSize: 13 }}>
                    Pages checked: {(presence.pagesChecked || []).join(' · ')}
                    {presence.detected?.businessName ? ` · Detected business: ${presence.detected.businessName}` : ''}
                    {presence.detected?.city ? ` · City: ${presence.detected.city}` : ''}
                    {presence.detected?.phone ? ` · Phone: ${presence.detected.phone}` : ''}
                  </div>
                </div>

                <div style={{ overflowX: 'auto', marginTop: 16 }}>
                  <table>
                    <thead><tr><th>Evidence</th><th>Found?</th><th>Value / link found</th><th>What it means</th></tr></thead>
                    <tbody>
                      {presence.evidence.map((e) => (
                        <tr key={e.id}>
                          <td style={{ fontWeight: 600, minWidth: 200 }}>{e.label}</td>
                          <td style={{ whiteSpace: 'nowrap' }}>
                            <span className={'badge ' + (e.found ? (e.strength === 'strong' ? 'b-pass' : 'b-warn') : 'b-gray')}>
                              {e.found ? (e.strength === 'strong' ? 'Found — strong' : 'Found') : 'Not found'}
                            </span>
                          </td>
                          <td style={{ wordBreak: 'break-all', maxWidth: 340, fontSize: 13 }}>
                            {e.found && e.value
                              ? (/^https?:\/\//.test(e.value)
                                ? <a href={e.value} target="_blank" rel="noreferrer" style={{ color: '#2563eb' }}>{e.value}</a>
                                : e.value)
                              : '—'}
                            {e.found && e.pageUrl && <div style={{ color: 'var(--muted)', fontSize: 12 }}>on {e.pageUrl}</div>}
                          </td>
                          <td style={{ minWidth: 240, fontSize: 13, color: 'var(--muted)' }}>{e.detail}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {(presenceForm.businessName || presence.detected?.businessName) && (
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 16, alignItems: 'center' }}>
                    <strong style={{ fontSize: 13.5 }}>Manual verify on Google:</strong>
                    <a className="btn-ghost" style={{ textDecoration: 'none', display: 'inline-flex', gap: 6, alignItems: 'center' }}
                      target="_blank" rel="noreferrer"
                      href={'https://www.google.com/maps/search/' + encodeURIComponent([presenceForm.businessName || presence.detected.businessName, presenceForm.city || presence.detected.city].filter(Boolean).join(' '))}>
                      <ExternalLink size={14} /> Search on Google Maps
                    </a>
                    <a className="btn-ghost" style={{ textDecoration: 'none', display: 'inline-flex', gap: 6, alignItems: 'center' }}
                      target="_blank" rel="noreferrer"
                      href={'https://www.google.com/search?q=' + encodeURIComponent([presenceForm.businessName || presence.detected.businessName, presenceForm.city || presence.detected.city].filter(Boolean).join(' ') + ' google business profile')}>
                      <ExternalLink size={14} /> Search on Google
                    </a>
                    <span style={{ fontSize: 12.5, color: 'var(--muted)' }}>
                      If the business listing appears there, the Google Business Profile exists — that is the final confirmation.
                    </span>
                  </div>
                )}
              </div>
            )}

            {presenceHistory.length > 0 && (
              <div style={{ marginTop: 20, overflowX: 'auto' }}>
                <h3 style={{ fontWeight: 700, fontSize: 15, color: 'var(--ink)', marginBottom: 8 }}>
                  GBP presence check history ({presenceHistory.length})
                </h3>
                <table>
                  <thead><tr><th>Date</th><th>Website</th><th>Business</th><th>Verdict</th><th></th></tr></thead>
                  <tbody>
                    {presenceHistory.map((a) => (
                      <tr key={a.id}>
                        <td style={{ whiteSpace: 'nowrap', color: 'var(--muted)' }}>{fmtDate(a.createdAt)}</td>
                        <td style={{ wordBreak: 'break-all', maxWidth: 300 }}>{a.url || '—'}</td>
                        <td>{a.businessName || '—'}</td>
                        <td>
                          <span className={'badge ' + (a.presence?.verdict?.level === 'strong' ? 'b-pass' : a.presence?.verdict?.level === 'some' ? 'b-warn' : 'b-gray')}>
                            {a.presence?.verdict?.title || '—'}
                          </span>
                        </td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          <button type="button" className="btn-ghost" style={{ padding: '6px 14px', marginRight: 8 }}
                            onClick={() => { setPresence(a.presence); setPresenceForm({ url: a.url || '', businessName: a.businessName || '', city: a.presence?.inputCity || a.presence?.detected?.city || '' }); }}>
                            View
                          </button>
                          <button type="button" className="btn-danger" style={{ padding: '7px 14px' }}
                            onClick={() => deletePresence(a)}>Delete</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </form>

          <div className="fade" style={{ background: 'var(--brand-soft)', border: '1px solid #bfdbfe', color: '#1e40af', borderRadius: 14, padding: '14px 18px', fontSize: 13.5, lineHeight: 1.65, marginBottom: 20 }}>
            <strong>Manual data — no Google scraping.</strong> Copy the details from the Google Business Profile into this form
            and we score them against GBP best practice. The form is ready for a future GBP API connection, which would fill it automatically.
          </div>

          <form onSubmit={runAudit} className="card fade" style={{ padding: 24, marginBottom: 20 }}>
            <h2 style={{ fontWeight: 700, fontSize: 18, color: 'var(--ink)' }}>Google Business Profile details</h2>
            <p style={{ color: 'var(--muted)', fontSize: 13.5, margin: '5px 0 18px' }}>
              Fill in what the profile currently shows. Leave a field blank if the profile doesn&apos;t have it — that&apos;s exactly what the audit checks.
              Audits used today: {usageToday(user.id)} / {usageLimit}.
            </p>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(220px,1fr))', gap: 14 }}>
              <div>
                <label className="lbl" htmlFor="name">Business name *</label>
                <input id="name" className="inp" placeholder="Name exactly as on Google" value={form.name} onChange={set('name')} required />
              </div>
              <div>
                <label className="lbl" htmlFor="primaryCategory">Primary category *</label>
                <input id="primaryCategory" className="inp" placeholder="e.g. Dentist" value={form.primaryCategory} onChange={set('primaryCategory')} required />
              </div>
              <div>
                <label className="lbl" htmlFor="additionalCategories">Additional categories</label>
                <input id="additionalCategories" className="inp" placeholder="e.g. Cosmetic dentist, Dental clinic" value={form.additionalCategories} onChange={set('additionalCategories')} />
              </div>
              <div>
                <label className="lbl" htmlFor="website">Website</label>
                <input id="website" className="inp" placeholder="https://example.com" value={form.website} onChange={set('website')} />
              </div>
              <div>
                <label className="lbl" htmlFor="phone">Phone</label>
                <input id="phone" className="inp" placeholder="Phone shown on profile" value={form.phone} onChange={set('phone')} />
              </div>
              <div>
                <label className="lbl" htmlFor="address">Address</label>
                <input id="address" className="inp" placeholder="Address shown on profile" value={form.address} onChange={set('address')} />
              </div>
              <div>
                <label className="lbl" htmlFor="hours">Opening hours</label>
                <input id="hours" className="inp" placeholder="e.g. Mon–Sat 9:00–18:00, Sun closed" value={form.hours} onChange={set('hours')} />
              </div>
              <div>
                <label className="lbl" htmlFor="services">Services</label>
                <input id="services" className="inp" placeholder="Comma separated, e.g. Cleaning, Whitening" value={form.services} onChange={set('services')} />
              </div>
              <div>
                <label className="lbl" htmlFor="products">Products</label>
                <input id="products" className="inp" placeholder="Comma separated products" value={form.products} onChange={set('products')} />
              </div>
              <div>
                <label className="lbl" htmlFor="attributes">Attributes</label>
                <input id="attributes" className="inp" placeholder="e.g. Wheelchair accessible, Free parking" value={form.attributes} onChange={set('attributes')} />
              </div>
              <div>
                <label className="lbl" htmlFor="photosCount">Photos count</label>
                <input id="photosCount" className="inp" type="number" min="0" placeholder="0" value={form.photosCount} onChange={set('photosCount')} />
              </div>
              <div>
                <label className="lbl" htmlFor="reviewsCount">Reviews count</label>
                <input id="reviewsCount" className="inp" type="number" min="0" placeholder="0" value={form.reviewsCount} onChange={set('reviewsCount')} />
              </div>
              <div>
                <label className="lbl" htmlFor="avgRating">Average rating (0–5)</label>
                <input id="avgRating" className="inp" type="number" min="0" max="5" step="0.1" placeholder="e.g. 4.6" value={form.avgRating} onChange={set('avgRating')} />
              </div>
              <div>
                <label className="lbl" htmlFor="respondsToReviews">Responds to reviews?</label>
                <select id="respondsToReviews" className="inp" value={form.respondsToReviews} onChange={set('respondsToReviews')}>
                  <option value="yes">Yes — responds to most reviews</option>
                  <option value="sometimes">Sometimes</option>
                  <option value="no">No — never responds</option>
                  <option value="unknown">Not sure</option>
                </select>
              </div>
              <div>
                <label className="lbl" htmlFor="postsFrequency">Google Posts frequency</label>
                <select id="postsFrequency" className="inp" value={form.postsFrequency} onChange={set('postsFrequency')}>
                  <option value="weekly">Weekly or more</option>
                  <option value="monthly">Monthly</option>
                  <option value="rarely">Rarely</option>
                  <option value="never">Never posted</option>
                </select>
              </div>
              <div>
                <label className="lbl" htmlFor="qa">Q&amp;A section</label>
                <select id="qa" className="inp" value={form.qa} onChange={set('qa')}>
                  <option value="yes">Has questions answered by the business</option>
                  <option value="some">Has questions, not answered by business</option>
                  <option value="no">No Q&amp;A</option>
                  <option value="unknown">Not sure</option>
                </select>
              </div>
            </div>

            <div style={{ marginTop: 14 }}>
              <label className="lbl" htmlFor="description">
                Business description{' '}
                <span style={{ color: descLen > 750 ? '#b91c1c' : 'var(--faint)', fontWeight: 600 }}>
                  ({descLen}/750 characters{descLen > 750 ? ' — over Google\'s limit' : ''})
                </span>
              </label>
              <textarea id="description" className="inp" rows={4} placeholder="Paste the profile description here…"
                value={form.description} onChange={set('description')} style={{ resize: 'vertical' }} />
            </div>


            {/* Phase 3: 24 GMB factors + 11 metrics — manual entry */}
            <h3 style={{ fontWeight: 700, fontSize: 16, color: 'var(--ink)', margin: '26px 0 4px' }}>
              GMB factors checklist (24)
            </h3>
            <p style={{ color: 'var(--muted)', fontSize: 13, marginBottom: 6 }}>
              <strong>{GBP_MANUAL_LABEL}.</strong> Check the live profile yourself and mark each factor.
              Score = YES ÷ (YES + NO); Not Checked factors are excluded.
              {' '}Current: <strong>{liveFactorScore.yes} YES · {liveFactorScore.no} NO · {liveFactorScore.notChecked} Not Checked
              {liveFactorScore.score != null ? ' · manual checklist score ' + liveFactorScore.score + '/100' : ''}</strong>
            </p>
            {(presence || presenceHistory[0]?.presence) && (
              <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', color: '#166534', borderRadius: 12, padding: '10px 14px', fontSize: 13, lineHeight: 1.6, marginBottom: 12 }}>
                <strong>Verified evidence (separate from manual entry):</strong>{' '}
                {(presence || presenceHistory[0].presence).verdict?.title} — website evidence found:{' '}
                {((presence || presenceHistory[0].presence).evidence || []).filter((e) => e.found).map((e) => e.label).join(', ') || 'none'}.
                This does not auto-mark any factor YES.
              </div>
            )}
            <div style={{ overflowX: 'auto' }}>
              <table>
                <thead><tr><th>Factor</th><th>Status</th><th>Notes</th></tr></thead>
                <tbody>
                  {factors.map((f) => (
                    <tr key={f.id}>
                      <td style={{ fontWeight: 600, minWidth: 200 }}>{f.label}</td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        {[['yes', 'YES'], ['no', 'NO'], ['not-checked', 'Not Checked']].map(([v, l]) => (
                          <button key={v} type="button" onClick={() => setFactor(f.id, { status: v })}
                            className={f.status === v ? 'btn' : 'btn-ghost'}
                            style={{ padding: '5px 12px', marginRight: 6, fontSize: 12.5 }}>{l}</button>
                        ))}
                      </td>
                      <td style={{ minWidth: 220 }}>
                        <input className="inp" placeholder="Notes (optional)" value={f.notes}
                          onChange={(e) => setFactor(f.id, { notes: e.target.value })} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <h3 style={{ fontWeight: 700, fontSize: 16, color: 'var(--ink)', margin: '26px 0 4px' }}>
              Other important aspects (11 metrics)
            </h3>
            <p style={{ color: 'var(--muted)', fontSize: 13, marginBottom: 12 }}>
              <strong>{GBP_MANUAL_LABEL}.</strong> Leave blank if not checked — blanks are saved as not entered, never as 0.
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 14 }}>
              {GBP_METRICS.map((m) => (
                <div key={m.id}>
                  <label className="lbl" htmlFor={'metric-' + m.id}>{m.label}</label>
                  <input id={'metric-' + m.id} className="inp"
                    type={m.type === 'date' ? 'date' : 'number'}
                    min={m.type === 'date' ? undefined : 0}
                    max={m.type === 'percent' ? 100 : undefined}
                    step={m.type === 'percent' ? '0.1' : '1'}
                    value={metrics[m.id] ?? ''}
                    onChange={(e) => setMetrics((x) => ({ ...x, [m.id]: e.target.value }))} />
                </div>
              ))}
            </div>

            <button type="submit" className="btn" disabled={running} style={{ marginTop: 18, padding: '12px 28px', fontSize: 15 }}>
              {running ? <><span className="spin" /> Scoring profile…</> : 'Save GBP audit'}
            </button>
          </form>

          {current && (
            <div className="fade">
              <div className="card" style={{ padding: 24, marginBottom: 16 }}>
                <div style={{ display: 'flex', gap: 26, flexWrap: 'wrap', alignItems: 'center' }}>
                  <ScoreRing score={current.score ?? current.scores?.overall} label={current.gbpFactors ? "Manual checklist score" : "GBP score"} size={124} />
                  <div style={{ flex: '1 1 300px' }}>
                    <h2 style={{ fontWeight: 700, fontSize: 18, color: 'var(--ink)' }}>{current.businessName}</h2>
                    <p style={{ color: 'var(--muted)', fontSize: 13, marginTop: 4 }}>
                      {current.business?.primaryCategory ? current.business.primaryCategory + ' · ' : ''}
                      Audited {fmtDate(current.createdAt)} · {GBP_MANUAL_LABEL}
                      {current.gbpScore ? ' · ' + current.gbpScore.yes + ' YES / ' + current.gbpScore.no + ' NO / ' + current.gbpScore.notChecked + ' Not Checked (excluded)' : ' · legacy audit (pre-24-factor checklist)'}
                    </p>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
                      <span className="badge b-crit">{current.summary?.critical ?? 0} critical</span>
                      <span className="badge b-warn">{current.summary?.warning ?? 0} needs work</span>
                      <span className="badge b-pass">{current.summary?.passed ?? 0} passed</span>
                    </div>
                    <div style={{ marginTop: 14, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <Link href="/dashboard/local-audit" className="btn-ghost" style={{ textDecoration: 'none' }}>Also run a local audit</Link>
                      <Link href="/dashboard/reports" className="btn-ghost" style={{ textDecoration: 'none' }}>Create PDF report</Link>
                    </div>
                  </div>
                </div>
              </div>


              {current.presenceEvidence && (
                <div className="card" style={{ padding: 24, marginBottom: 16, background: '#f0fdf4', border: '1px solid #bbf7d0' }}>
                  <h3 style={{ fontWeight: 700, fontSize: 16, color: '#166534', marginBottom: 6 }}>Verified evidence from website (GBP Presence Check)</h3>
                  <p style={{ fontSize: 13.5, color: '#166534', lineHeight: 1.65 }}>
                    {current.presenceEvidence.verdict?.title}
                    {current.presenceEvidence.websiteUrl ? ' · ' + current.presenceEvidence.websiteUrl : ''}
                    <br />Evidence found: {(current.presenceEvidence.evidence || []).map((e) => e.label).join(', ') || 'none'}.
                    Shown separately — the factor checklist below is manual entry and is not verified from Google.
                  </p>
                </div>
              )}

              {current.gbpFactors && (
                <div className="card" style={{ padding: 24, marginBottom: 16, overflowX: 'auto' }}>
                  <h3 style={{ fontWeight: 700, fontSize: 16, color: 'var(--ink)', marginBottom: 4 }}>GMB factors (24) — {GBP_MANUAL_LABEL}</h3>
                  <p style={{ color: 'var(--muted)', fontSize: 13, marginBottom: 10 }}>
                    Manual checklist score {current.score ?? '—'}/100 = YES ÷ (YES + NO); Not Checked excluded.
                  </p>
                  <table>
                    <thead><tr><th>Factor</th><th>Status</th><th>Notes</th></tr></thead>
                    <tbody>
                      {normalizeGbpFactors(current.gbpFactors).map((f) => (
                        <tr key={f.id}>
                          <td style={{ fontWeight: 600 }}>{f.label}</td>
                          <td><span className={'badge ' + (f.status === 'yes' ? 'b-pass' : f.status === 'no' ? 'b-crit' : 'b-gray')}>
                            {f.status === 'yes' ? 'YES' : f.status === 'no' ? 'NO' : 'Not Checked'}</span></td>
                          <td style={{ color: 'var(--muted)' }}>{f.notes || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <h4 style={{ fontWeight: 700, fontSize: 15, color: 'var(--ink)', margin: '20px 0 8px' }}>Other important aspects (11 metrics) — {GBP_MANUAL_LABEL}</h4>
                  <table>
                    <thead><tr><th>Metric</th><th>Value</th></tr></thead>
                    <tbody>
                      {gbpMetricsList(current.gbpMetrics || {}).map((m) => (
                        <tr key={m.id}><td style={{ fontWeight: 600 }}>{m.label}</td>
                          <td>{m.value == null ? <span className="badge b-gray">Not entered</span> : String(m.value) + (m.type === 'percent' ? '%' : '')}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="card" style={{ padding: 24, marginBottom: 20, overflowX: 'auto' }}>
                <h3 style={{ fontWeight: 700, fontSize: 16, color: 'var(--ink)', marginBottom: 8 }}>Profile-details checks</h3>
                {checks.length === 0 ? (
                  <Empty title="No checklist details returned" hint="The scorer returned a score without individual checks." />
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
            </div>
          )}

          <div className="card fade" style={{ padding: 24, overflowX: 'auto' }}>
            <h3 style={{ fontWeight: 700, fontSize: 16, color: 'var(--ink)', marginBottom: 8 }}>GBP audit history</h3>
            {history.length === 0 ? (
              <Empty title="No GBP audits yet" hint="Score your first Google Business Profile above — results are saved here." />
            ) : (
              <table>
                <thead><tr><th>Date</th><th>Business</th><th>Primary category</th><th>Score</th><th>Factors YES/NO</th><th>Critical</th><th></th></tr></thead>
                <tbody>
                  {history.map((a) => {
                    const score = a.score ?? a.scores?.overall;
                    return (
                      <tr key={a.id} style={current?.id === a.id ? { background: 'var(--brand-soft)' } : undefined}>
                        <td style={{ whiteSpace: 'nowrap', color: 'var(--muted)' }}>{fmtDate(a.createdAt)}</td>
                        <td style={{ fontWeight: 700 }}>{a.businessName || '—'}</td>
                        <td>{a.business?.primaryCategory || '—'}</td>
                        <td>{score != null
                          ? <span className={'badge ' + (score >= 80 ? 'b-pass' : score >= 55 ? 'b-warn' : 'b-crit')}>{Math.round(score)}/100</span>
                          : '—'}</td>
                        <td>{a.gbpScore ? a.gbpScore.yes + ' / ' + a.gbpScore.no + ' (' + a.gbpScore.notChecked + ' NC)' : '—'}</td>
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
