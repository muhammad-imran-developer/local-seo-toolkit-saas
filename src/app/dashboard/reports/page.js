'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import Shell from '@/components/Shell';
import { useAuth, toast, Empty, Loading, ScoreRing } from '@/components/ui';
import { list, add, remove, logActivity } from '@/lib/store';
import { generateReportPdf } from '@/lib/pdf';
import { downloadIssuesCsv, crawlCoverage } from '@/lib/reporting-exports.mjs';
import { auditScore, auditScores, reportScores } from '@/lib/report-scores.mjs';

const auditUrl = (a) => a?.url || a?.report?.url || a?.websiteUrl || '';
const auditIssues = (a) => (Array.isArray(a?.issues) ? a.issues : Array.isArray(a?.report?.issues) ? a.report.issues : []);

export default function ReportsPage() {
  const user = useAuth();
  const [audits, setAudits] = useState([]);
  const [clients, setClients] = useState([]);
  const [competitors, setCompetitors] = useState([]);
  const [history, setHistory] = useState([]);
  const [auditId, setAuditId] = useState('');
  const [competitorId, setCompetitorId] = useState('');
  const [form, setForm] = useState({ reportTitle: '', companyName: '', logoUrl: '', contact: '', clientName: '', industry: '', location: '' });
  const [busy, setBusy] = useState(false);

  const refresh = () => {
    if (!user) return;
    const a = list('audits', user.id);
    setAudits(a); setClients(list('clients', user.id));
    setCompetitors(list('competitors', user.id)); setHistory(list('reports', user.id));
    if (a.length && !auditId) setAuditId(a[0].id);
  };
  useEffect(refresh, [user]);
  useEffect(() => {
    if (user) setForm(f => ({ ...f,
      companyName: f.companyName || user.reportCompany || user.company || '',
      logoUrl: f.logoUrl || user.reportLogoUrl || '',
      contact: f.contact || user.reportContact || user.email || '' }));
  }, [user]);
  const audit = audits.find(a => a.id === auditId);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  // Cover defaults from the audit's client (Prepared For / Location) when
  // those fields are still empty — the user can overwrite them any time.
  // NOTE: this hook must stay ABOVE the `if (!user)` early return — a hook
  // after a conditional return crashes React ("rendered more hooks than
  // during the previous render") once auth resolves.
  useEffect(() => {
    if (!audit?.clientId) return;
    const client = clients.find(c => c.id === audit.clientId);
    if (!client) return;
    setForm(f => ({ ...f,
      clientName: f.clientName || client.company || client.name || '',
      industry: f.industry || client.industry || '',
      location: f.location || client.city || client.address || '' }));
  }, [auditId, clients]);

  if (!user) return <Loading />;

  const generate = async () => {
    if (!audit) return toast('Select a saved audit first.', 'error');
    setBusy(true);
    try {
      const competitor = competitors.find(c => c.id === competitorId) || null;
      // Attach the latest GBP manual checklist for the same website, if any,
      // so the Master PDF includes the 24-factor section (labelled Manual).
      const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
      const siteHost = hostOf(auditUrl(audit));
      const gbpAudit = audits.find(a => a.type === 'gbp' && a.gbpFactors && siteHost && hostOf(a.url) === siteHost) || null;
      const payload = {
        reportTitle: form.reportTitle.trim() || 'Local SEO Audit Report',
        companyName: form.companyName.trim(), logoUrl: form.logoUrl.trim(),
        contact: form.contact.trim(), clientName: form.clientName.trim(),
        preparedFor: form.clientName.trim(), industry: form.industry.trim(),
        location: form.location.trim(), preparedBy: form.companyName.trim(),
        websiteUrl: auditUrl(audit), audit: audit.report || audit, competitor, gbpAudit,
      };
      await generateReportPdf(payload);
      add('reports', { userId: user.id, auditId: audit.id, websiteUrl: payload.websiteUrl,
        reportTitle: payload.reportTitle, companyName: payload.companyName,
        clientName: payload.clientName, preparedFor: payload.preparedFor,
        industry: payload.industry, location: payload.location, preparedBy: payload.preparedBy,
        score: auditScore(audit), scores: auditScores(audit) });
      logActivity(user.id, `Generated PDF report for ${payload.websiteUrl}`);
      refresh(); toast('PDF report generated and downloaded.');
    } catch (e) { toast(e.message || 'PDF generation failed.', 'error'); }
    setBusy(false);
  };

  return (
    <Shell user={user} title="PDF Reports">
      {audits.length === 0 ? (
        <Empty title="No saved audits to report on"
          hint="Run a website audit first — then come back here to turn it into a white-label PDF report for your client."
          action={<Link href="/dashboard/audit" className="btn">Go to Website SEO Audit</Link>} />
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(330px,1fr))', gap: 18, alignItems: 'start' }}>
          <div className="card fade" style={{ padding: 22 }}>
            <h2 style={{ fontWeight: 600, fontSize: 16, marginBottom: 14 }}>1. Choose an audit</h2>
            <label className="lbl">Saved audit</label>
            <select className="inp" value={auditId} onChange={e => setAuditId(e.target.value)}>
              {audits.map(a => (
                <option key={a.id} value={a.id}>
                  {auditUrl(a) || 'Audit'} — score {auditScore(a) != null ? Math.round(auditScore(a)) : 'n/a'}
                  {a.createdAt ? ` · ${new Date(a.createdAt).toLocaleDateString()}` : ''}
                </option>))}
            </select>
            {audit && (
              <div style={{ display: 'flex', gap: 20, alignItems: 'center', marginTop: 18, flexWrap: 'wrap' }}>
                <ScoreRing score={auditScore(audit)} label="Audit score" size={96} />
                <div style={{ fontSize: 14 }}>
                  <div style={{ fontWeight: 600, wordBreak: 'break-all' }}>{auditUrl(audit)}</div>
                  <div style={{ marginTop: 6, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <span className="badge b-crit">{auditIssues(audit).filter(i => i?.priority === 'critical').length} critical</span>
                    <span className="badge b-warn">{auditIssues(audit).filter(i => i?.priority === 'warning').length} warnings</span>
                    <span className="badge b-pass">{auditIssues(audit).filter(i => i?.priority === 'passed').length} passed</span>
                    <span className="badge b-gray">{auditIssues(audit).filter(i => i?.priority === 'not-tested').length} not tested</span>
                  </div>
                  {audit.createdAt && <div style={{ color: 'var(--muted)', marginTop: 6 }}>Audited {new Date(audit.createdAt).toLocaleString()}</div>}
                </div>
              </div>
            )}
            {competitors.length > 0 && (
              <div style={{ marginTop: 18 }}>
                <label className="lbl">Include competitor analysis (optional)</label>
                <select className="inp" value={competitorId} onChange={e => setCompetitorId(e.target.value)}>
                  <option value="">None</option>
                  {competitors.map(c => (
                    <option key={c.id} value={c.id}>{(c.urls || []).join(' vs ') || c.mainUrl || 'Competitor analysis'}</option>))}
                </select>
              </div>
            )}
          </div>

          <div className="card fade" style={{ padding: 22 }}>
            <h2 style={{ fontWeight: 600, fontSize: 16, marginBottom: 14 }}>2. White-label branding</h2>
            <div style={{ display: 'grid', gap: 12 }}>
              <div><label className="lbl">Report title</label>
                <input className="inp" value={form.reportTitle} placeholder="Local SEO Audit Report"
                  onChange={e => set('reportTitle', e.target.value)} /></div>
              <div><label className="lbl">Your company name</label>
                <input className="inp" value={form.companyName} placeholder="Your agency / business"
                  onChange={e => set('companyName', e.target.value)} /></div>
              <div><label className="lbl">Logo URL</label>
                <input className="inp" value={form.logoUrl} placeholder="https://example.com/logo.png"
                  onChange={e => set('logoUrl', e.target.value)} />
                {form.logoUrl && <img src={form.logoUrl} alt="Report logo preview" style={{ maxHeight: 48, marginTop: 8 }}
                  onError={e => { e.currentTarget.style.display = 'none'; }} />}</div>
              <div><label className="lbl">Contact (email / phone)</label>
                <input className="inp" value={form.contact} placeholder="hello@youragency.com"
                  onChange={e => set('contact', e.target.value)} /></div>
              <div><label className="lbl">Prepared for (client name)</label>
                <input className="inp" value={form.clientName} placeholder="Prepared for… (defaults from the audit's client)"
                  onChange={e => set('clientName', e.target.value)} /></div>
              <div><label className="lbl">Industry (cover page, optional)</label>
                <input className="inp" value={form.industry} placeholder="e.g. Pest control"
                  onChange={e => set('industry', e.target.value)} /></div>
              <div><label className="lbl">Location (cover page, optional)</label>
                <input className="inp" value={form.location} placeholder="e.g. Renton, WA (defaults from the client's city)"
                  onChange={e => set('location', e.target.value)} /></div>
            </div>
            <p style={{ fontSize: 13, color: 'var(--muted)', marginTop: 10 }}>
              Master PDF: cover page, executive-summary top-9, 32-element scorecard, per-element
              analysis/recommendations/guidelines, manual-data sections, 90-day roadmap and conclusion.
            </p>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 18 }}>
              <button className="btn" onClick={generate} disabled={busy || !audit}>
                {busy ? <span className="spin" /> : null}{busy ? 'Building PDF…' : 'Generate & download PDF'}
              </button>
              <button type="button" className="btn-ghost" disabled={!audit}
                onClick={() => { downloadIssuesCsv(audit.report || audit, { website: auditUrl(audit), auditDate: audit.createdAt }); toast('Full issue list CSV downloaded.'); }}>
                Download issues CSV
              </button>
            </div>
            {audit && (() => { const cov = crawlCoverage(audit.report || audit); return cov
              ? <p style={{ fontSize: 13, color: 'var(--muted)', marginTop: 10 }}>{cov.label}. {cov.definition}</p>
              : <p style={{ fontSize: 13, color: 'var(--muted)', marginTop: 10 }}>Crawl coverage: not recorded (older audit).</p>; })()}
            <p style={{ fontSize: 13, color: 'var(--muted)', marginTop: 10 }}>
              Branding defaults can be saved in <Link href="/dashboard/settings" style={{ color: '#2563eb', fontWeight: 700 }}>Settings</Link> so they pre-fill here.
            </p>
          </div>
        </div>
      )}

      <h2 style={{ fontWeight: 600, fontSize: 17, margin: '26px 0 12px' }}>Generated reports</h2>
      {history.length === 0
        ? <Empty title="No reports generated yet" hint="Generated PDF reports will be listed here." />
        : <div className="card" style={{ padding: 8, overflowX: 'auto' }}><table>
            <thead><tr><th>Report</th><th>Website</th><th>Client</th><th>Score</th><th>Generated</th><th></th></tr></thead>
            <tbody>{history.map(r => (
              <tr key={r.id}>
                <td style={{ fontWeight: 700 }}>{r.reportTitle || 'SEO Report'}{r.companyName ? <div style={{ fontSize: 12.5, color: 'var(--muted)', fontWeight: 500 }}>{r.companyName}</div> : null}</td>
                <td style={{ wordBreak: 'break-all' }}>{r.websiteUrl || '—'}</td>
                <td>{r.clientName || '—'}</td>
                <td>{(() => { const sc = reportScores(r, audits); return sc.overall != null ? <>{Math.round(sc.overall)}{sc.local != null ? <div style={{ fontSize: 12, color: 'var(--muted)' }}>Local {Math.round(sc.local)} · Tech {sc.technical != null ? Math.round(sc.technical) : '—'} · On-page {sc.onPage != null ? Math.round(sc.onPage) : '—'} · Content {sc.content != null ? Math.round(sc.content) : '—'}</div> : null}</> : '—'; })()}</td>
                <td>{r.createdAt ? new Date(r.createdAt).toLocaleString() : '—'}</td>
                <td><button className="btn-danger" onClick={() => { remove('reports', r.id); refresh(); toast('Report record deleted.'); }}>Delete</button></td>
              </tr>))}
            </tbody></table></div>}
    </Shell>
  );
}
