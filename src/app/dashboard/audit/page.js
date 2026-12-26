'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import Shell from '@/components/Shell';
import { useAuth, toast, ScoreRing, Empty, Loading, IssueList, ConfirmDialog } from '@/components/ui';
import { list, add, update, remove, logActivity, getSettings, usageToday } from '@/lib/store';
import { compareAudits } from '@/lib/audit-compare.mjs';
import { crawlCoverage, unverifiedLinksOf, verifiedBrokenLinks, downloadIssuesCsv } from '@/lib/reporting-exports.mjs';
import { buildScoreExplanation } from '@/lib/score-explanation.mjs';
import { TrendingUp, ChevronDown } from 'lucide-react';
import { scorecardForAudit } from '@/lib/scorecard.mjs';
import { MasterScorecard, ExecSummary, ManualDataPanel } from '@/components/audit-scorecard';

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
function trimPage(p) {
  if (!p || typeof p !== 'object') return { url: String(p || '') };
  return {
    url: p.url, title: p.title, status: p.status, wordCount: p.wordCount,
    metaDescription: p.metaDescription, h1: p.h1, canonical: p.canonical,
    images: p.images, imagesMissingAlt: p.imagesMissingAlt, issues: p.issues,
  };
}
function statusText(v) {
  if (v == null) return 'Not checked';
  if (typeof v === 'boolean') return v ? 'Found' : 'Not found';
  if (typeof v === 'string') return v;
  if (typeof v === 'object') {
    const parts = [];
    if (v.found != null) parts.push(v.found ? 'Found' : 'Not found');
    if (v.exists != null) parts.push(v.exists ? 'Found' : 'Not found');
    if (v.status != null) parts.push('HTTP ' + v.status);
    if (v.url) parts.push(v.url);
    if (v.sitemaps?.length) parts.push(v.sitemaps.length + ' sitemap(s) declared');
    if (v.urls != null) parts.push(v.urls + ' URLs');
    if (v.urlCount != null) parts.push(v.urlCount + ' URLs');
    if (v.message) parts.push(v.message);
    return parts.length ? parts.join(' · ') : JSON.stringify(v).slice(0, 160);
  }
  return String(v);
}
function statusOk(v) {
  if (v == null) return null;
  if (typeof v === 'boolean') return v;
  if (typeof v === 'object') {
    if (v.found != null) return !!v.found;
    if (v.exists != null) return !!v.exists;
    if (v.status != null) return Number(v.status) >= 200 && Number(v.status) < 400;
  }
  return null;
}
const ISSUE_STATUSES = ['Pending', 'In Progress', 'Fixed'];

// "Why is the score low, and what must be added to reach full marks" — per-category
// points breakdown with exact fix actions, biggest loss first.
function ScoreExplanation({ audit }) {
  const exp = buildScoreExplanation(audit);
  const statusBadge = (s) => s === 'passed' ? 'b-pass' : s === 'critical' ? 'b-crit' : s === 'not-tested' ? 'b-gray' : 'b-warn';
  return (
    <div style={{ marginTop: 22 }}>
      <h3 style={{ fontWeight: 700, fontSize: 16, color: 'var(--ink)', display: 'flex', gap: 8, alignItems: 'center' }}>
        <TrendingUp size={18} color="#2563eb" /> Why is this score {exp.overall.score ?? '—'}? How to reach 100
      </h3>
      <p style={{ fontSize: 13.5, color: 'var(--muted)', margin: '6px 0 4px', lineHeight: 1.65 }}>{exp.overall.summary}</p>
      <p style={{ fontSize: 12.5, color: 'var(--faint)', marginBottom: 14 }}>
        {exp.overall.formula}. Projected scores below are estimates from check weights if those fixes are
        fully done — not a ranking guarantee. Not-tested checks are not counted in any score.
      </p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {exp.categories.map((cat) => (
          <details key={cat.key} open={cat.key === 'local'} style={{ border: '1px solid var(--border-soft)', borderRadius: 12, padding: '12px 16px' }}>
            <summary style={{ cursor: 'pointer', fontWeight: 700, fontSize: 14.5, color: 'var(--ink)', display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <ChevronDown size={16} color="#2563eb" />
              {cat.label} {cat.score ?? '—'}/100
              {cat.missing > 0
                ? <span className="badge b-warn">{cat.missing} points missing</span>
                : cat.score != null ? <span className="badge b-pass">Full marks</span> : null}
              {cat.possible != null && (
                <span style={{ fontWeight: 500, fontSize: 12.5, color: 'var(--muted)' }}>
                  {cat.earned}/{cat.possible} check points earned
                </span>
              )}
              {cat.projectedAfterTopFixes != null && cat.projectedAfterTopFixes > cat.score && (
                <span className="badge b-info">Top {cat.topFixes.length} fixes → ~{cat.projectedAfterTopFixes}/100 (estimate)</span>
              )}
            </summary>
            <p style={{ fontSize: 13.5, color: 'var(--ink2)', margin: '10px 0', lineHeight: 1.65 }}>{cat.summary}</p>
            {cat.legacyNote && (
              <p style={{ fontSize: 13, color: '#92400e', background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 10, padding: '10px 12px', lineHeight: 1.6 }}>
                {cat.legacyNote}
              </p>
            )}
            {cat.checks.length > 0 && (
              <div style={{ overflowX: 'auto' }}>
                <table>
                  <thead><tr><th>Check</th><th>Status</th><th>Points</th><th>Score effect</th><th>What to add / fix</th></tr></thead>
                  <tbody>
                    {cat.checks.map((c, i) => (
                      <tr key={i}>
                        <td style={{ fontWeight: 600, minWidth: 200 }}>{c.name}</td>
                        <td style={{ whiteSpace: 'nowrap' }}><span className={'badge ' + statusBadge(c.status)}>{c.status.toUpperCase()}</span></td>
                        <td style={{ whiteSpace: 'nowrap' }}>{c.earned}/{c.possible}</td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          {c.pointsLost > 0
                            ? <span className="badge b-crit">−{c.scorePointsLost} pts</span>
                            : <span className="badge b-pass">0 lost</span>}
                        </td>
                        <td style={{ minWidth: 260, color: c.pointsLost > 0 ? '#166534' : 'var(--muted)', fontSize: 13.5 }}>
                          {c.pointsLost > 0 ? (c.fix || 'Fix this check to recover the points.') : 'Already earning full points — keep it this way.'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {cat.legacyIssues.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8 }}>
                {cat.legacyIssues.map((i, idx) => (
                  <div key={idx} style={{ fontSize: 13.5, lineHeight: 1.6 }}>
                    <span className={'badge ' + statusBadge(i.status)} style={{ marginRight: 8 }}>{i.status.toUpperCase()}</span>
                    <strong>{i.name}</strong>
                    {i.fix && <div style={{ color: '#166534', marginLeft: 4 }}>Fix: {i.fix}</div>}
                  </div>
                ))}
              </div>
            )}
            {cat.notTested.length > 0 && (
              <p style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 10 }}>
                Not counted (not tested): {cat.notTested.map((n) => n.name).join('; ')}
              </p>
            )}
          </details>
        ))}
      </div>
    </div>
  );
}
function issueKey(i) { return (i.name || '') + '|' + (i.url || ''); }

export default function AuditPage() {
  const user = useAuth();
  const [settings, setSettings] = useState(null);
  const [confirmState, setConfirmState] = useState(null);
  const [url, setUrl] = useState('');
  const [limit, setLimit] = useState(10);
  const [targetKeyword, setTargetKeyword] = useState('');
  const [brandName, setBrandName] = useState('');
  const [clientId, setClientId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [clients, setClients] = useState([]);
  const [projects, setProjects] = useState([]);
  const [history, setHistory] = useState([]);
  const [current, setCurrent] = useState(null);
  const [running, setRunning] = useState(false);
  const [compareA, setCompareA] = useState('');
  const [compareB, setCompareB] = useState('');
  const [historySearch, setHistorySearch] = useState('');
  const [scorecardPreview, setScorecardPreview] = useState(null); // {auditId, scorecard} live manual-data preview

  function refresh(uid) {
    const audits = list('audits', uid).filter((a) => !a.type || a.type === 'website');
    setHistory(audits);
    return audits;
  }

  useEffect(() => {
    if (!user) return;
    const s = getSettings();
    setSettings(s);
    setLimit(Math.min(50, Math.max(1, s.crawlLimit || 10)));
    setClients(list('clients', user.id));
    setProjects(list('projects', user.id));
    const audits = refresh(user.id);
    const id = new URLSearchParams(window.location.search).get('id');
    if (id) {
      const found = audits.find((a) => a.id === id);
      if (found) { setCurrent(found); setUrl(found.url || ''); setTargetKeyword(found.auditInputs?.targetKeyword || ''); setBrandName(found.auditInputs?.brandName || ''); }
    }
  }, [user]);

  const trackable = useMemo(
    () => (current?.issues || []).filter((i) => i.priority === 'critical' || i.priority === 'warning'),
    [current]
  );
  const statusCounts = useMemo(() => {
    const map = current?.issueStatus || {};
    const counts = { Pending: 0, 'In Progress': 0, Fixed: 0 };
    trackable.forEach((i) => { counts[map[issueKey(i)] || 'Pending']++; });
    return counts;
  }, [current, trackable]);

  if (!user) return <Loading text="Loading Website SEO Audit…" />;

  const enabled = settings?.toolsEnabled?.audit !== false;
  const usageLimit = settings?.usageLimitPerDay ?? 100;
  const clientName = (id) => clients.find((c) => c.id === id)?.name || '';
  const projectName = (id) => projects.find((p) => p.id === id)?.name || projects.find((p) => p.id === id)?.title || '';

  async function runAudit(e) {
    e.preventDefault();
    const target = normalizeUrl(url);
    if (!target) { toast('Enter a website URL first.', 'error'); return; }
    try { new URL(target); } catch { toast('That does not look like a valid URL.', 'error'); return; }
    if (usageToday(user.id) >= usageLimit) {
      toast('Daily usage limit reached (' + usageLimit + ' audits/day). Try again tomorrow.', 'error');
      return;
    }
    const crawlLimit = Math.min(50, Math.max(1, Number(limit) || 10));
    setRunning(true);
    try {
      const res = await fetch('/api/audit', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: target, limit: crawlLimit, targetKeyword: targetKeyword.trim(), brandName: brandName.trim() }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) throw new Error(data?.error || 'Audit failed. Check the URL and try again.');
      const r = data.report;
      const saved = add('audits', {
        userId: user.id, type: 'website', url: r.url || target,
        scores: r.scores, issues: r.issues || [], summary: r.summary || {},
        pages: (r.pages || []).slice(0, 50).map(trimPage),
        brokenLinks: (r.brokenLinks || []).slice(0, 100),
        crawlMeta: r.crawlMeta || null, scoreBreakdown: r.scoreBreakdown || null,
        scorecard: r.scorecard || null, auditInputs: r.auditInputs || { targetKeyword: targetKeyword.trim(), brandName: brandName.trim() },
        signals: r.signals || null, manualData: r.manualData || null,
        robots: r.robots, sitemap: r.sitemap,
        clientId: clientId || '', projectId: projectId || '', issueStatus: {},
      });
      logActivity(user.id, 'Ran website audit for ' + target + ' (score ' + (r.scores?.overall ?? '—') + ', ' + (r.summary?.pagesCrawled ?? 0) + ' pages)');
      setCurrent(saved);
      setScorecardPreview(null);
      refresh(user.id);
      toast('Audit complete — overall score ' + (r.scores?.overall ?? '—') + '/100.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      toast(err.message || 'Audit failed.', 'error');
    } finally { setRunning(false); }
  }

  function viewAudit(a) {
    setCurrent(a);
    setScorecardPreview(null);
    setUrl(a.url || '');
    setTargetKeyword(a.auditInputs?.targetKeyword || '');
    setBrandName(a.auditInputs?.brandName || '');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function deleteAudit(a) {
    setConfirmState({ title: 'Delete this audit?', message: 'Delete this audit for ' + (a.url || 'this site') + '? This cannot be undone.', confirmLabel: 'Delete audit', onConfirm: () => {
    remove('audits', a.id);
    if (current?.id === a.id) setCurrent(null);
    if (compareA === a.id) setCompareA('');
    if (compareB === a.id) setCompareB('');
    refresh(user.id);
    logActivity(user.id, 'Deleted website audit for ' + (a.url || ''));
    toast('Audit deleted.');
    } });
  }

  function setIssueStatus(issue, status) {
    if (!current?.id) return;
    const issueStatus = { ...(current.issueStatus || {}), [issueKey(issue)]: status };
    const updated = update('audits', current.id, { issueStatus });
    setCurrent(updated || { ...current, issueStatus });
    refresh(user.id);
    toast('Issue marked as ' + status + '.');
  }

  const aA = history.find((a) => a.id === compareA);
  const aB = history.find((a) => a.id === compareB);
  const compareRows = aA && aB ? [
    ['Overall score', aA.scores?.overall, aB.scores?.overall, true],
    ['Technical', aA.scores?.technical, aB.scores?.technical, true],
    ['On-page', aA.scores?.onPage, aB.scores?.onPage, true],
    ['Content', aA.scores?.content, aB.scores?.content, true],
    ['Local', aA.scores?.local, aB.scores?.local, true],
    ['Critical issues', aA.summary?.critical, aB.summary?.critical, false],
    ['Warnings', aA.summary?.warning, aB.summary?.warning, false],
    ['Passed checks', aA.summary?.passed, aB.summary?.passed, true],
    ['Pages crawled', aA.summary?.pagesCrawled, aB.summary?.pagesCrawled, true],
  ] : [];

  const brokenLinks = current ? verifiedBrokenLinks(current) : [];
  const unverifiedLinks = current ? unverifiedLinksOf(current) : [];
  const coverage = current ? crawlCoverage(current) : null;
  const pages = current?.pages || [];
  const scorecard = current
    ? (scorecardPreview?.auditId === current.id ? scorecardPreview.scorecard : scorecardForAudit(current))
    : null;

  return (
    <Shell user={user} title="Website SEO Audit">
      {!enabled && (
        <Empty title="This tool is disabled" hint="The Website SEO Audit tool has been disabled by the administrator in platform settings."
          action={<Link href="/dashboard" className="btn" style={{ textDecoration: 'none' }}>Back to dashboard</Link>} />
      )}

      {enabled && (
        <>
          {/* Run form */}
          <form onSubmit={runAudit} className="card fade" style={{ padding: 24, marginBottom: 20 }}>
            <h2 style={{ fontWeight: 700, fontSize: 18, color: 'var(--ink)' }}>Audit a website</h2>
            <p style={{ color: 'var(--muted)', fontSize: 13.5, margin: '5px 0 18px' }}>
              Crawls real pages and scores technical, on-page, content and local SEO. Audits used today: {usageToday(user.id)} / {usageLimit}.
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 14 }}>
              <div style={{ gridColumn: 'span 2' }}>
                <label className="lbl" htmlFor="url">Website URL</label>
                <input id="url" className="inp" placeholder="https://example.com" value={url}
                  onChange={(e) => setUrl(e.target.value)} disabled={running} required />
              </div>
              <div>
                <label className="lbl" htmlFor="limit">Crawl limit (pages, max 50)</label>
                <input id="limit" className="inp" type="number" min="1" max="50" value={limit}
                  onChange={(e) => setLimit(e.target.value)} disabled={running} />
              </div>
              <div>
                <label className="lbl" htmlFor="targetKeyword">Target keyword (optional)</label>
                <input id="targetKeyword" className="inp" placeholder="e.g. rodent control renton" value={targetKeyword}
                  onChange={(e) => setTargetKeyword(e.target.value)} disabled={running} maxLength={120} />
              </div>
              <div>
                <label className="lbl" htmlFor="brandName">Brand name (optional)</label>
                <input id="brandName" className="inp" placeholder="e.g. Rodent Control Renton" value={brandName}
                  onChange={(e) => setBrandName(e.target.value)} disabled={running} maxLength={120} />
              </div>
              <div>
                <label className="lbl" htmlFor="client">Client (optional)</label>
                <select id="client" className="inp" value={clientId} onChange={(e) => setClientId(e.target.value)} disabled={running}>
                  <option value="">No client</option>
                  {clients.map((c) => <option key={c.id} value={c.id}>{c.name || c.businessName || c.email || c.id}</option>)}
                </select>
              </div>
              <div>
                <label className="lbl" htmlFor="project">Project (optional)</label>
                <select id="project" className="inp" value={projectId} onChange={(e) => setProjectId(e.target.value)} disabled={running}>
                  <option value="">No project</option>
                  {projects.map((p) => <option key={p.id} value={p.id}>{p.name || p.title || p.website || p.id}</option>)}
                </select>
              </div>
            </div>
            {clients.length === 0 && projects.length === 0 && (
              <p style={{ fontSize: 13, color: 'var(--muted)', marginTop: 12 }}>
                Tip: add clients and projects in <Link href="/dashboard/projects" style={{ color: '#2563eb', fontWeight: 700 }}>Clients &amp; Projects</Link> to attach audits to them.
              </p>
            )}
            <button type="submit" className="btn" disabled={running} style={{ marginTop: 18, padding: '12px 28px', fontSize: 15 }}>
              {running ? <><span className="spin" /> Crawling &amp; auditing…</> : 'Run audit'}
            </button>
            {running && <Loading variant="progress" text={'Crawling up to ' + Math.min(50, Math.max(1, Number(limit) || 10)) + ' pages — larger sites take longer…'} />}
          </form>

          {/* Results */}
          {current && (
            <div className="fade">
              <div className="card" style={{ padding: 24, marginBottom: 16 }}>
                <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-start' }}>
                  <div style={{ flex: '1 1 300px' }}>
                    <h2 style={{ fontWeight: 700, fontSize: 18, color: 'var(--ink)', wordBreak: 'break-all' }}>{current.url}</h2>
                    <p style={{ color: 'var(--muted)', fontSize: 13, marginTop: 4 }}>
                      Audited {fmtDate(current.createdAt)}
                      {current.clientId && clientName(current.clientId) ? ' · Client: ' + clientName(current.clientId) : ''}
                      {current.projectId && projectName(current.projectId) ? ' · Project: ' + projectName(current.projectId) : ''}
                    </p>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
                      <span className="badge b-crit">{current.summary?.critical ?? 0} critical</span>
                      <span className="badge b-warn">{current.summary?.warning ?? 0} warnings</span>
                      <span className="badge b-pass">{current.summary?.passed ?? 0} passed</span>
                      <span className="badge b-info">{current.summary?.pagesCrawled ?? pages.length} pages crawled</span>
                      <span className="badge b-gray">{brokenLinks.length} broken links</span>
                      {(current.summary?.notTested ?? 0) > 0 && <span className="badge b-gray">{current.summary.notTested} not tested</span>}
                      {current.crawlMeta?.partial && <span className="badge b-warn" title={(current.crawlMeta.partialReasons || []).join('; ')}>Partial crawl</span>}
                      {coverage
                        ? <span className="badge b-info" title={coverage.definition}>{coverage.label}</span>
                        : <span className="badge b-gray">Crawl coverage: not recorded (older audit)</span>}
                      {unverifiedLinks.length > 0 && <span className="badge b-gray">{unverifiedLinks.length} not tested link(s)</span>}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button type="button" className="btn-ghost" onClick={() => { downloadIssuesCsv(current); toast('Full issue list CSV downloaded.'); }}>
                      Download issues CSV
                    </button>
                    <Link href="/dashboard/reports" className="btn-ghost" style={{ textDecoration: 'none' }}>Create PDF report</Link>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', justifyContent: 'space-around', marginTop: 24 }}>
                  <ScoreRing score={current.scores?.overall} label="Overall" size={124} />
                  <ScoreRing score={current.scores?.technical} label="Technical" />
                  <ScoreRing score={current.scores?.onPage} label="On-Page" />
                  <ScoreRing score={current.scores?.content} label="Content" />
                  <ScoreRing score={current.scores?.local} label="Local" />
                </div>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 20 }}>
                  <span className="badge b-info" style={{ fontSize: 14, padding: '8px 14px' }}>
                    Local SEO score: {current.scores?.local ?? '—'}/100
                  </span>
                  <span className={'badge ' + ((current.summary?.critical ?? 0) > 0 ? 'b-crit' : 'b-pass')} style={{ fontSize: 14, padding: '8px 14px' }}>
                    {(current.summary?.critical ?? 0) > 0
                      ? `${current.summary.critical} critical issue(s) need attention`
                      : 'No critical issues'}
                  </span>
                  <span className="badge b-gray" style={{ fontSize: 14, padding: '8px 14px' }}>
                    Crawl limit: {current.crawlMeta?.crawlLimit ?? 'not recorded (older audit)'}
                    {' · '}Pages crawled: {current.summary?.pagesCrawled ?? pages.length}
                  </span>
                </div>
                {coverage && (
                  <p style={{ fontSize: 13, color: 'var(--muted)', marginTop: 10, lineHeight: 1.6 }}>
                    <strong style={{ color: 'var(--ink)' }}>{coverage.label}</strong>
                    {coverage.queued > 0 ? ` — ${coverage.queued} queued URL(s) were not crawled.` : ' — complete crawl of discovered URLs.'}
                    {' '}{coverage.definition}
                    {coverage.robotsBlocked > 0 ? ` ${coverage.robotsBlocked} URL(s) were blocked by robots.txt and excluded.` : ''}
                  </p>
                )}
                {current.scoreBreakdown?.formula && (
                  <details style={{ marginTop: 18, fontSize: 13, color: 'var(--muted)' }}>
                    <summary style={{ cursor: 'pointer', fontWeight: 600 }}>How is this score calculated?</summary>
                    <p style={{ marginTop: 8, lineHeight: 1.6 }}>{current.scoreBreakdown.formula}</p>
                    {current.scoreBreakdown.buckets && (
                      <p style={{ marginTop: 4 }}>
                        Points earned/possible — Technical {current.scoreBreakdown.buckets.technical?.earned}/{current.scoreBreakdown.buckets.technical?.possible}
                        {' · '}On-Page {current.scoreBreakdown.buckets.onPage?.earned}/{current.scoreBreakdown.buckets.onPage?.possible}
                        {' · '}Content {current.scoreBreakdown.buckets.content?.earned}/{current.scoreBreakdown.buckets.content?.possible}
                        {' · '}Local {current.scoreBreakdown.buckets.local?.earned}/{current.scoreBreakdown.buckets.local?.possible}
                      </p>
                    )}
                  </details>
                )}
                <ScoreExplanation audit={current} />
                {scorecard && <ExecSummary audit={current} scorecard={scorecard} />}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(260px,1fr))', gap: 14, marginTop: 22 }}>
                  {[['robots.txt', current.robots], ['XML sitemap', current.sitemap]].map(([label, v]) => {
                    const ok = statusOk(v);
                    return (
                      <div key={label} style={{ background: 'var(--soft)', border: '1px solid var(--border)', borderRadius: 12, padding: 16 }}>
                        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                          <strong style={{ color: 'var(--ink)' }}>{label}</strong>
                          <span className={'badge ' + (ok === true ? 'b-pass' : ok === false ? 'b-crit' : 'b-gray')}>
                            {ok === true ? 'OK' : ok === false ? 'Problem' : 'Not checked'}
                          </span>
                        </div>
                        <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 8, wordBreak: 'break-all', lineHeight: 1.6 }}>{statusText(v)}</div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {scorecard && <MasterScorecard audit={current} scorecard={scorecard} />}
              <ManualDataPanel key={current.id} audit={current}
                onPreview={(sc) => setScorecardPreview({ auditId: current.id, scorecard: sc })}
                onSaved={(saved) => { setCurrent(saved); refresh(user.id); }} />

              {/* Issue tracking */}
              {trackable.length > 0 && (
                <div className="card" style={{ padding: 24, marginBottom: 16 }}>
                  <h3 style={{ fontWeight: 700, fontSize: 16, color: 'var(--ink)' }}>Fix tracking</h3>
                  <p style={{ color: 'var(--muted)', fontSize: 13.5, margin: '5px 0 14px' }}>
                    Mark each critical/warning issue as you work on it — status is saved on this audit.
                  </p>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
                    <span className="badge b-gray">{statusCounts.Pending} pending</span>
                    <span className="badge b-warn">{statusCounts['In Progress']} in progress</span>
                    <span className="badge b-pass">{statusCounts.Fixed} fixed</span>
                    <span className="badge b-info">{trackable.length ? Math.round(statusCounts.Fixed / trackable.length * 100) : 0}% fixed</span>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {trackable.map((issue, idx) => {
                      const status = (current.issueStatus || {})[issueKey(issue)] || 'Pending';
                      return (
                        <div key={idx} style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', border: '1px solid var(--border-soft)', borderRadius: 12, padding: '12px 14px' }}>
                          <span className={'badge ' + (issue.priority === 'critical' ? 'b-crit' : 'b-warn')}>{issue.priority.toUpperCase()}</span>
                          <div style={{ flex: '1 1 260px' }}>
                            <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--ink)' }}>{issue.name}</div>
                            {issue.url && <div style={{ fontSize: 12.5, color: '#2563eb', wordBreak: 'break-all' }}>{issue.url}</div>}
                          </div>
                          <select className="inp" style={{ width: 'auto', minWidth: 150 }} value={status}
                            onChange={(e) => setIssueStatus(issue, e.target.value)} aria-label={'Status for ' + issue.name}>
                            {ISSUE_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                          </select>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Issues */}
              <div className="card" style={{ padding: 24, marginBottom: 16 }}>
                <h3 style={{ fontWeight: 700, fontSize: 16, color: 'var(--ink)', marginBottom: 16 }}>Issues &amp; checks</h3>
                <IssueList issues={current.issues || []} />
              </div>

              {/* Pages */}
              <div className="card" style={{ padding: 24, marginBottom: 16, overflowX: 'auto' }}>
                <h3 style={{ fontWeight: 700, fontSize: 16, color: 'var(--ink)', marginBottom: 8 }}>Crawled pages ({pages.length})</h3>
                {pages.length === 0 ? (
                  <Empty title="No page data stored" hint="This audit has no stored page list." />
                ) : (
                  <table>
                    <thead><tr><th>URL</th><th>Title</th><th>Status</th><th>Words</th><th>Issues</th></tr></thead>
                    <tbody>
                      {pages.map((p, idx) => {
                        const hints = Array.isArray(p.issues) ? p.issues : p.issues ? [p.issues] : [];
                        const matched = (current.issues || []).filter((i) => i.url && i.url === p.url && i.priority !== 'passed').length;
                        return (
                          <tr key={idx}>
                            <td style={{ wordBreak: 'break-all', color: '#2563eb', maxWidth: 340 }}>{p.url || '—'}</td>
                            <td style={{ maxWidth: 300 }}>{p.title || <span className="badge b-crit">Missing title</span>}</td>
                            <td>{p.status != null
                              ? <span className={'badge ' + (Number(p.status) >= 200 && Number(p.status) < 300 ? 'b-pass' : Number(p.status) < 400 ? 'b-warn' : 'b-crit')}>{p.status}</span>
                              : '—'}</td>
                            <td>{p.wordCount != null ? p.wordCount : '—'}</td>
                            <td style={{ maxWidth: 260 }}>
                              {hints.length ? hints.map((h, i) => <span key={i} className="badge b-warn" style={{ margin: '0 4px 4px 0' }}>{typeof h === 'string' ? h : h.name || 'Issue'}</span>)
                                : matched ? <span className="badge b-warn">{matched} issue{matched > 1 ? 's' : ''}</span>
                                : <span className="badge b-pass">None flagged</span>}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>

              {/* Broken links */}
              <div className="card" style={{ padding: 24, marginBottom: 20, overflowX: 'auto' }}>
                <h3 style={{ fontWeight: 700, fontSize: 16, color: 'var(--ink)', marginBottom: 8 }}>Broken links ({brokenLinks.length})</h3>
                {brokenLinks.length === 0 ? (
                  <p style={{ fontSize: 14 }}><span className="badge b-pass">None found</span>{' '}
                    <span style={{ color: 'var(--muted)' }}>No broken links were detected on the crawled pages.</span></p>
                ) : (
                  <table>
                    <thead><tr><th>Broken URL</th><th>Found on</th><th>Status</th></tr></thead>
                    <tbody>
                      {brokenLinks.map((b, idx) => {
                        const obj = b && typeof b === 'object' ? b : { url: b };
                        return (
                          <tr key={idx}>
                            <td style={{ wordBreak: 'break-all', color: '#b91c1c', maxWidth: 380 }}>{obj.url || obj.href || '—'}</td>
                            <td style={{ wordBreak: 'break-all', maxWidth: 320 }}>{obj.fromPage || obj.from || obj.source || obj.page || '—'}{obj.unverified ? ' (unverified: no response)' : ''}</td>
                            <td>{obj.status != null ? <span className="badge b-crit">{obj.status}</span> : '—'}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
              {/* Not Tested links — complete list with exact reasons */}
              <div className="card" style={{ padding: 24, marginBottom: 20, overflowX: 'auto' }}>
                <h3 style={{ fontWeight: 700, fontSize: 16, color: 'var(--ink)', marginBottom: 8 }}>
                  Not Tested links — complete list ({unverifiedLinks.length})
                </h3>
                <p style={{ color: 'var(--muted)', fontSize: 13.5, marginBottom: 14 }}>
                  These links could not be verified, so they are <strong>not counted as broken</strong> and not passed.
                  The exact reason for each link is shown below; the CSV export includes every row.
                </p>
                {unverifiedLinks.length === 0 ? (
                  <p style={{ fontSize: 14 }}>
                    {current.crawlMeta
                      ? <><span className="badge b-pass">None</span>{' '}<span style={{ color: 'var(--muted)' }}>Every discovered link checked in this audit responded.</span></>
                      : <span style={{ color: 'var(--muted)' }}>Not recorded for this older audit.</span>}
                  </p>
                ) : (
                  <table>
                    <thead><tr><th>URL</th><th>Found on</th><th>Type</th><th>Reason</th><th>Detail</th></tr></thead>
                    <tbody>
                      {unverifiedLinks.map((l, idx) => (
                        <tr key={idx}>
                          <td style={{ wordBreak: 'break-all', color: '#2563eb', maxWidth: 340 }}>{l.url}</td>
                          <td style={{ wordBreak: 'break-all', maxWidth: 280 }}>{l.fromPage || '—'}</td>
                          <td><span className="badge b-gray">{l.type}</span></td>
                          <td><span className="badge b-warn">{l.reason}</span>{l.status ? <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>HTTP {l.status}</div> : null}</td>
                          <td style={{ maxWidth: 300, fontSize: 13, color: 'var(--muted)' }}>{l.detail || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {/* Compare */}
          {history.length >= 2 && (
            <div className="card fade" style={{ padding: 24, marginBottom: 16 }}>
              <h3 style={{ fontWeight: 700, fontSize: 16, color: 'var(--ink)' }}>Compare two audits</h3>
              <p style={{ color: 'var(--muted)', fontSize: 13.5, margin: '5px 0 16px' }}>Pick an older audit (A) and a newer one (B) to see score and issue changes.</p>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(260px,1fr))', gap: 14 }}>
                {[['Audit A (before)', compareA, setCompareA], ['Audit B (after)', compareB, setCompareB]].map(([label, value, setter]) => (
                  <div key={label}>
                    <label className="lbl">{label}</label>
                    <select className="inp" value={value} onChange={(e) => setter(e.target.value)}>
                      <option value="">Select an audit…</option>
                      {history.filter((a) => !historySearch.trim() || [a.url, clientName(a.clientId), projectName(a.projectId)].join(' ').toLowerCase().includes(historySearch.trim().toLowerCase())).map((a) => (
                        <option key={a.id} value={a.id}>
                          {(a.url || 'Audit')} — {fmtDate(a.createdAt)} — score {a.scores?.overall ?? '—'}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
              {aA && aB && aA.id !== aB.id && (
                <div style={{ overflowX: 'auto', marginTop: 18 }}>
                  <table>
                    <thead><tr><th>Metric</th><th>A · {fmtDate(aA.createdAt)}</th><th>B · {fmtDate(aB.createdAt)}</th><th>Change</th></tr></thead>
                    <tbody>
                      {compareRows.map(([label, va, vb, higherBetter]) => {
                        const delta = va != null && vb != null ? Number(vb) - Number(va) : null;
                        const good = delta == null || delta === 0 ? null : higherBetter ? delta > 0 : delta < 0;
                        return (
                          <tr key={label}>
                            <td style={{ fontWeight: 700 }}>{label}</td>
                            <td>{va ?? '—'}</td>
                            <td>{vb ?? '—'}</td>
                            <td>{delta == null ? '—' : (
                              <span className={'badge ' + (good === null ? 'b-gray' : good ? 'b-pass' : 'b-crit')}>
                                {delta > 0 ? '+' : ''}{delta}
                              </span>
                            )}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              {aA && aB && aA.id !== aB.id && (() => {
                const cmp = compareAudits(aA, aB);
                const groups = [
                  ['Fixed since A', cmp.fixed, 'b-pass', 'No issues were confirmed fixed. A check only counts as fixed when it was actually tested in both audits.'],
                  ['Newly detected in B', cmp.newlyDetected, 'b-crit', 'No newly detected issues.'],
                  ['Still remaining', cmp.remaining, 'b-warn', 'No issues remain from audit A.'],
                  ['Not comparable (not tested in one audit)', cmp.excludedNotTested, 'b-gray', 'Every check was tested in both audits.'],
                ];
                return (
                  <div style={{ marginTop: 20 }}>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
                      <span className="badge b-pass">{cmp.counts.fixed} fixed</span>
                      <span className="badge b-crit">{cmp.counts.newlyDetected} new</span>
                      <span className="badge b-warn">{cmp.counts.remaining} remaining</span>
                      <span className="badge b-gray">{cmp.counts.excludedNotTested} not comparable</span>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(260px,1fr))', gap: 14 }}>
                      {groups.map(([title, rows, badge, emptyText]) => (
                        <div key={title} style={{ border: '1px solid var(--border-soft)', borderRadius: 12, padding: 14 }}>
                          <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 10 }}>{title} <span className={'badge ' + badge}>{rows.length}</span></div>
                          {rows.length === 0
                            ? <p style={{ fontSize: 13, color: 'var(--muted)' }}>{emptyText}</p>
                            : rows.slice(0, 30).map((i, idx) => (
                              <div key={idx} style={{ fontSize: 13.5, padding: '6px 0', borderTop: idx ? '1px solid var(--border-soft)' : 'none' }}>
                                <span className={'badge ' + (i.priority === 'critical' ? 'b-crit' : i.priority === 'not-tested' ? 'b-gray' : 'b-warn')} style={{ marginRight: 6 }}>{i.priority.toUpperCase()}</span>
                                <strong>{i.name}</strong>
                                {i.count != null && <span style={{ color: 'var(--muted)' }}> · {i.count} affected</span>}
                                {i.url && <div style={{ color: '#2563eb', wordBreak: 'break-all', fontSize: 12.5 }}>{i.url}</div>}
                              </div>))}
                          {rows.length > 30 && <p style={{ fontSize: 12.5, color: 'var(--muted)' }}>…and {rows.length - 30} more</p>}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}
              {aA && aB && aA.id === aB.id && (
                <p style={{ fontSize: 13.5, color: '#92400e', marginTop: 14 }}>Select two different audits to compare.</p>
              )}
            </div>
          )}

          {/* History */}
          <div className="card fade" style={{ padding: 24, overflowX: 'auto' }}>
            <h3 style={{ fontWeight: 700, fontSize: 16, color: 'var(--ink)', marginBottom: 8 }}>Audit history ({history.length})</h3>
            {history.length > 0 && (
              <input className="inp" style={{ marginBottom: 14 }} placeholder="Search history by website, client or project…"
                value={historySearch} onChange={(e) => setHistorySearch(e.target.value)} aria-label="Search audit history" />
            )}
            {history.length === 0 ? (
              <Empty title="No website audits yet" hint="Run your first audit above — results are saved here automatically." />
            ) : (
              <table>
                <thead><tr><th>Date</th><th>Website</th><th>Client / Project</th><th>Score</th><th>Critical</th><th>Pages</th><th></th></tr></thead>
                <tbody>
                  {history.filter((a) => !historySearch.trim() || [a.url, clientName(a.clientId), projectName(a.projectId)].join(' ').toLowerCase().includes(historySearch.trim().toLowerCase())).map((a) => (
                    <tr key={a.id} style={current?.id === a.id ? { background: 'var(--brand-soft)' } : undefined}>
                      <td style={{ whiteSpace: 'nowrap', color: 'var(--muted)' }}>{fmtDate(a.createdAt)}</td>
                      <td style={{ wordBreak: 'break-all', fontWeight: 600, maxWidth: 320 }}>{a.url || '—'}</td>
                      <td>{[clientName(a.clientId), projectName(a.projectId)].filter(Boolean).join(' · ') || '—'}</td>
                      <td>{a.scores?.overall != null
                        ? <span className={'badge ' + (a.scores.overall >= 80 ? 'b-pass' : a.scores.overall >= 55 ? 'b-warn' : 'b-crit')}>{a.scores.overall}/100</span>
                        : '—'}</td>
                      <td>{(a.summary?.critical ?? 0) > 0 ? <span className="badge b-crit">{a.summary.critical}</span> : <span className="badge b-pass">0</span>}</td>
                      <td>{a.summary?.pagesCrawled ?? (a.pages || []).length}</td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <button className="btn-ghost" style={{ padding: '6px 14px', marginRight: 8 }} onClick={() => viewAudit(a)}>View</button>
                        <button className="btn-danger" style={{ padding: '7px 14px' }} onClick={() => deleteAudit(a)}>Delete</button>
                      </td>
                    </tr>
                  ))}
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
