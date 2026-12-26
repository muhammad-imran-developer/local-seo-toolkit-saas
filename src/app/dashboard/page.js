'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import Shell from '@/components/Shell';
import { Globe, MapPin, Building2, KeyRound, Swords, Braces, Wrench, PenLine, FolderKanban, FileText, CheckCircle2, Star, AlertTriangle, Clock } from 'lucide-react';
import { useAuth, toast, ScoreRing, Empty, Loading, BarChart } from '@/components/ui';
import { list, add, logActivity, getSettings, usageToday } from '@/lib/store';
import { compareAudits } from '@/lib/audit-compare.mjs';

const TOOLS = [
  { key: 'audit', Icon: Globe, title: 'Website SEO Audit', href: '/dashboard/audit', desc: 'Crawl & score a website' },
  { key: 'local-audit', Icon: MapPin, title: 'Local SEO Audit', href: '/dashboard/local-audit', desc: 'NAP, schema & local signals' },
  { key: 'gbp-audit', Icon: Building2, title: 'GBP Audit', href: '/dashboard/gbp-audit', desc: 'Google Business Profile check' },
  { key: 'keywords', Icon: KeyRound, title: 'Keyword Research', href: '/dashboard/keywords', desc: 'Local keyword ideas' },
  { key: 'competitors', Icon: Swords, title: 'Competitors', href: '/dashboard/competitors', desc: 'Compare local rivals' },
  { key: 'schema', Icon: Braces, title: 'Schema Tools', href: '/dashboard/schema', desc: 'JSON-LD generators' },
  { key: 'tools', Icon: Wrench, title: 'SEO Tools', href: '/dashboard/tools', desc: 'Everyday utilities' },
  { key: 'content-tools', Icon: PenLine, title: 'Content Tools', href: '/dashboard/content-tools', desc: 'Posts & copy drafts' },
  { key: 'projects', Icon: FolderKanban, title: 'Clients & Projects', href: '/dashboard/projects', desc: 'Organise your work' },
  { key: 'reports', Icon: FileText, title: 'PDF Reports', href: '/dashboard/reports', desc: 'Client-ready exports' },
];

function auditScore(a) {
  if (!a) return null;
  const s = a.scores?.overall ?? a.score ?? a.result?.score;
  return s == null || isNaN(Number(s)) ? null : Number(s);
}
function criticalCount(a) {
  if (a?.summary?.critical != null) return Number(a.summary.critical) || 0;
  return (a?.issues || []).filter((i) => i.priority === 'critical').length;
}
function auditLabel(a) {
  return a.businessName || a.business?.name || a.url || a.website || 'Audit';
}
function auditHref(a) {
  const base = a.type === 'local' ? '/dashboard/local-audit' : a.type === 'gbp' ? '/dashboard/gbp-audit' : '/dashboard/audit';
  return base + '?id=' + encodeURIComponent(a.id);
}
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

export default function DashboardPage() {
  const user = useAuth();
  const [settings, setSettings] = useState(null);
  const [projects, setProjects] = useState([]);
  const [clients, setClients] = useState([]);
  const [websites, setWebsites] = useState([]);
  const [audits, setAudits] = useState([]);
  const [activity, setActivity] = useState([]);
  const [quickUrl, setQuickUrl] = useState('');
  const [running, setRunning] = useState(false);
  const [quickResult, setQuickResult] = useState(null);
  const [usedToday, setUsedToday] = useState(0);

  function refresh(uid) {
    setSettings(getSettings());
    setProjects(list('projects', uid));
    setClients(list('clients', uid));
    setWebsites(list('websites', uid));
    setAudits(list('audits', uid));
    setActivity(list('activity', uid).slice(0, 8));
    setUsedToday(usageToday(uid));
  }

  useEffect(() => { if (user) refresh(user.id); }, [user]);

  const stats = useMemo(() => {
    const scored = audits.map(auditScore).filter((s) => s != null);
    const avg = scored.length ? Math.round(scored.reduce((a, b) => a + b, 0) / scored.length) : null;
    // Critical issues across the latest audit for each site/business+type.
    const latest = new Map();
    [...audits]
      .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt))
      .forEach((a) => latest.set((a.type || 'website') + '|' + auditLabel(a).toLowerCase(), a));
    const critical = [...latest.values()].reduce((sum, a) => sum + criticalCount(a), 0);
    // Recent improvements: latest vs previous audit of same site+type.
    const bySite = new Map();
    [...audits].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt))
      .forEach((a) => {
        const k = (a.type || 'website') + '|' + auditLabel(a).toLowerCase();
        if (!bySite.has(k)) bySite.set(k, []);
        bySite.get(k).push(a);
      });
    const improvements = [];
    for (const rows of bySite.values()) {
      if (rows.length < 2) continue;
      const prev = rows[rows.length - 2];
      const last = rows[rows.length - 1];
      const cmp = compareAudits(prev, last);
      improvements.push({ audit: last, label: auditLabel(last), delta: cmp.deltas.overall.delta,
        fixed: cmp.counts.fixed, newly: cmp.counts.newlyDetected });
    }
    improvements.sort((a, b) => new Date(b.audit.createdAt) - new Date(a.audit.createdAt));
    const criticalList = [...latest.values()]
      .flatMap((a) => (a.issues || []).filter((i) => i.priority === 'critical')
        .map((i) => ({ audit: a, issue: i })))
      .slice(0, 8);
    return { avg, critical, improvements: improvements.slice(0, 5), criticalList };
  }, [audits]);

  const chartData = useMemo(() => audits
    .filter((a) => auditScore(a) != null)
    .slice(0, 10)
    .reverse()
    .map((a) => {
      let label = auditLabel(a);
      try { label = new URL(normalizeUrl(label)).hostname.replace(/^www\./, ''); } catch {}
      return { label, value: auditScore(a) };
    }), [audits]);

  if (!user) return <Loading text="Loading your dashboard…" />;

  const toolsEnabled = settings?.toolsEnabled || {};
  const usageLimit = settings?.usageLimitPerDay ?? 100;
  const auditEnabled = toolsEnabled.audit !== false;

  async function runQuickAudit(e) {
    e.preventDefault();
    const url = normalizeUrl(quickUrl);
    if (!url) { toast('Enter a website URL first.', 'error'); return; }
    try { new URL(url); } catch { toast('That does not look like a valid URL.', 'error'); return; }
    if (!auditEnabled) { toast('Website SEO Audit is disabled by the administrator.', 'error'); return; }
    if (usageToday(user.id) >= usageLimit) {
      toast('Daily usage limit reached (' + usageLimit + ' audits/day). Try again tomorrow.', 'error');
      return;
    }
    setRunning(true); setQuickResult(null);
    try {
      const limit = Math.min(Math.max(1, settings?.crawlLimit || 10), 10);
      const res = await fetch('/api/audit', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url, limit }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) throw new Error(data?.error || 'Audit failed. Check the URL and try again.');
      const r = data.report;
      const saved = add('audits', {
        userId: user.id, type: 'website', url: r.url || url,
        scores: r.scores, issues: r.issues || [], summary: r.summary || {},
        pages: (r.pages || []).slice(0, 50), brokenLinks: r.brokenLinks || [],
        crawlMeta: r.crawlMeta || null, scoreBreakdown: r.scoreBreakdown || null,
        robots: r.robots, sitemap: r.sitemap, clientId: '', projectId: '', issueStatus: {},
      });
      logActivity(user.id, 'Ran quick website audit for ' + url + ' (score ' + (r.scores?.overall ?? '—') + ')');
      setQuickResult(saved);
      refresh(user.id);
      toast('Quick audit complete — score ' + (r.scores?.overall ?? '—') + '/100.');
    } catch (err) {
      toast(err.message || 'Audit failed.', 'error');
    } finally { setRunning(false); }
  }

  const statCards = [
    { label: 'Total clients', value: clients.length, href: '/dashboard/projects', Icon: Building2 },
    { label: 'Total projects', value: projects.length, href: '/dashboard/projects', Icon: FolderKanban },
    { label: 'Websites', value: websites.length, href: '/dashboard/projects', Icon: Globe },
    { label: 'Completed audits', value: audits.length, href: '/dashboard/audit', Icon: CheckCircle2 },
    { label: 'Average SEO score', value: stats.avg == null ? '—' : stats.avg + '/100', href: '/dashboard/audit', Icon: Star },
    { label: 'Critical issues (latest audits)', value: stats.critical, href: '/dashboard/audit', Icon: AlertTriangle, danger: stats.critical > 0 },
    { label: 'Audits today', value: usedToday + ' / ' + usageLimit, href: '/dashboard/audit', Icon: Clock },
  ];

  return (
    <Shell user={user} title="Dashboard">
      <div className="fade" style={{ marginBottom: 20 }}>
        <h2 style={{ fontSize: 22, fontWeight: 700, color: 'var(--ink)' }}>Welcome back, {user.name}</h2>
        <p style={{ color: 'var(--muted)', fontSize: 14, marginTop: 4 }}>
          {user.role === 'admin' ? 'Platform overview across all accounts.' : 'Your local SEO workspace at a glance.'}
        </p>
      </div>

      {/* Stats */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(170px,1fr))', gap: 14, marginBottom: 20 }}>
        {statCards.map((s) => (
          <Link key={s.label} href={s.href} className="card fade" style={{ padding: 18, textDecoration: 'none', color: 'inherit', display: 'block' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 14, color: 'var(--muted)' }}>{s.label}</span>
              <span style={{ width: 28, height: 28, borderRadius: 8, display: 'grid', placeItems: 'center', fontWeight: 700, fontSize: 13,
                background: s.danger ? '#fee2e2' : 'var(--brand-soft)', color: s.danger ? '#b91c1c' : '#2563eb' }}><s.Icon size={15} /></span>
            </div>
            <div style={{ fontSize: 24, fontWeight: 600, color: s.danger ? '#b91c1c' : 'var(--ink)', marginTop: 8 }}>{s.value}</div>
          </Link>
        ))}
      </div>

      {/* Quick audit */}
      <div className="card fade" style={{ padding: 24, marginBottom: 20 }}>
        <h3 style={{ fontWeight: 700, fontSize: 17, color: 'var(--ink)' }}>Quick Website Audit</h3>
        <p style={{ color: 'var(--muted)', fontSize: 13.5, margin: '5px 0 16px' }}>
          Crawl up to 10 pages and get an instant SEO score. For a deeper crawl (up to 50 pages), client/project linking and issue tracking, use the{' '}
          <Link href="/dashboard/audit" style={{ color: '#2563eb', fontWeight: 700 }}>full Website SEO Audit</Link>.
        </p>
        {!auditEnabled ? (
          <p style={{ fontSize: 14 }}><span className="badge b-gray">Disabled</span>{' '}
            <span style={{ color: 'var(--muted)' }}>The Website SEO Audit tool is currently disabled by the administrator.</span></p>
        ) : (
          <form onSubmit={runQuickAudit} style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <input className="inp" style={{ flex: '1 1 320px', width: 'auto' }} placeholder="https://example.com"
              value={quickUrl} onChange={(e) => setQuickUrl(e.target.value)} disabled={running} />
            <button type="submit" className="btn" disabled={running} style={{ padding: '10px 24px' }}>
              {running ? <><span className="spin" /> Auditing…</> : 'Run quick audit'}
            </button>
          </form>
        )}
        {running && <Loading variant="progress" text="Crawling pages and checking SEO signals — this can take a little while…" />}
        {quickResult && (
          <div className="fade" style={{ display: 'flex', gap: 24, alignItems: 'center', flexWrap: 'wrap', marginTop: 20, background: 'var(--soft)', border: '1px solid var(--border)', borderRadius: 14, padding: 18 }}>
            <ScoreRing score={quickResult.scores?.overall} label="Overall score" size={96} />
            <div style={{ flex: '1 1 260px' }}>
              <div style={{ fontWeight: 600, color: 'var(--ink)', wordBreak: 'break-all' }}>{quickResult.url}</div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
                <span className="badge b-crit">{quickResult.summary?.critical ?? 0} critical</span>
                <span className="badge b-warn">{quickResult.summary?.warning ?? 0} warnings</span>
                <span className="badge b-pass">{quickResult.summary?.passed ?? 0} passed</span>
                <span className="badge b-info">{quickResult.summary?.pagesCrawled ?? (quickResult.pages || []).length} pages crawled</span>
              </div>
              <Link href={auditHref(quickResult)} className="btn" style={{ textDecoration: 'none', marginTop: 14 }}>View full audit →</Link>
            </div>
          </div>
        )}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(320px,1fr))', gap: 16, marginBottom: 20, alignItems: 'start' }}>
        {/* Score history */}
        <div className="card fade" style={{ padding: 22 }}>
          <h3 style={{ fontWeight: 700, fontSize: 16, color: 'var(--ink)', marginBottom: 6 }}>Recent audit scores</h3>
          <p style={{ color: 'var(--muted)', fontSize: 13, marginBottom: 8 }}>Last 10 audits, oldest to newest.</p>
          <BarChart data={chartData} />
        </div>

        {/* Activity */}
        <div className="card fade" style={{ padding: 22 }}>
          <h3 style={{ fontWeight: 700, fontSize: 16, color: 'var(--ink)', marginBottom: 14 }}>Recent activity</h3>
          {activity.length === 0 ? (
            <Empty title="No activity yet" hint="Run an audit or create a project and it will show up here." />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {activity.map((a) => (
                <div key={a.id} style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#2563eb', marginTop: 6, flexShrink: 0 }} />
                  <div>
                    <div style={{ fontSize: 14, color: 'var(--ink)' }}>{a.action}</div>
                    <div style={{ fontSize: 12, color: 'var(--faint)' }}>{fmtDate(a.createdAt)}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Improvements + critical attention */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(320px,1fr))', gap: 16, marginBottom: 20, alignItems: 'start' }}>
        <div className="card fade" style={{ padding: 22 }}>
          <h3 style={{ fontWeight: 700, fontSize: 16, color: 'var(--ink)', marginBottom: 6 }}>Recent improvements</h3>
          <p style={{ color: 'var(--muted)', fontSize: 13, marginBottom: 12 }}>Latest audit vs the previous audit of the same site.</p>
          {stats.improvements.length === 0 ? (
            <Empty title="No comparisons yet" hint="Audit the same website twice and score improvements will show here."
              action={<Link href="/dashboard/audit" className="btn" style={{ textDecoration: 'none' }}>Run an audit</Link>} />
          ) : stats.improvements.map((r) => (
            <div key={r.audit.id} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '10px 0', borderTop: '1px solid var(--border-soft)', flexWrap: 'wrap' }}>
              <div style={{ flex: '1 1 180px', fontWeight: 600, wordBreak: 'break-all' }}>{r.label}</div>
              {r.delta != null && <span className={'badge ' + (r.delta > 0 ? 'b-pass' : r.delta < 0 ? 'b-crit' : 'b-gray')}>{r.delta > 0 ? '+' : ''}{r.delta} score</span>}
              <span className="badge b-pass">{r.fixed} fixed</span>
              {r.newly > 0 && <span className="badge b-crit">{r.newly} new</span>}
            </div>
          ))}
        </div>
        <div className="card fade" style={{ padding: 22 }}>
          <h3 style={{ fontWeight: 700, fontSize: 16, color: 'var(--ink)', marginBottom: 6 }}>Critical issues needing attention</h3>
          <p style={{ color: 'var(--muted)', fontSize: 13, marginBottom: 12 }}>From the latest audit of each site.</p>
          {stats.criticalList.length === 0 ? (
            <Empty title="No critical issues" hint="Latest audits have no critical issues. Keep it that way!" />
          ) : stats.criticalList.map(({ audit, issue }, idx) => (
            <div key={audit.id + idx} style={{ padding: '10px 0', borderTop: '1px solid var(--border-soft)' }}>
              <span className="badge b-crit" style={{ marginRight: 8 }}>CRITICAL</span>
              <strong style={{ fontSize: 14 }}>{issue.name}</strong>
              <div style={{ fontSize: 12.5, color: 'var(--muted)', wordBreak: 'break-all', marginTop: 3 }}>
                {auditLabel(audit)}{issue.count != null ? ` · ${issue.count} affected` : ''} ·{' '}
                <Link href={auditHref(audit)} style={{ color: '#2563eb', fontWeight: 700, textDecoration: 'none' }}>View audit →</Link>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Recent audits */}
      <div className="card fade" style={{ padding: 22, marginBottom: 20, overflowX: 'auto' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 8 }}>
          <h3 style={{ fontWeight: 700, fontSize: 16, color: 'var(--ink)', flex: 1 }}>Recent audits</h3>
          <Link href="/dashboard/audit" className="btn-ghost" style={{ textDecoration: 'none', padding: '8px 16px' }}>New website audit</Link>
        </div>
        {audits.length === 0 ? (
          <Empty title="No audits yet" hint="Run a quick audit above, or open the full Website SEO Audit tool."
            action={<Link href="/dashboard/audit" className="btn" style={{ textDecoration: 'none' }}>Run your first audit</Link>} />
        ) : (
          <table>
            <thead><tr><th>Date</th><th>Type</th><th>Website / Business</th><th>Score</th><th>Critical</th><th></th></tr></thead>
            <tbody>
              {audits.slice(0, 8).map((a) => {
                const score = auditScore(a);
                return (
                  <tr key={a.id}>
                    <td style={{ whiteSpace: 'nowrap', color: 'var(--muted)' }}>{fmtDate(a.createdAt)}</td>
                    <td><span className="badge b-info">{a.type === 'local' ? 'Local' : a.type === 'gbp' ? 'GBP' : 'Website'}</span></td>
                    <td style={{ wordBreak: 'break-all', fontWeight: 600 }}>{auditLabel(a)}</td>
                    <td>{score == null ? '—' : <span className={'badge ' + (score >= 80 ? 'b-pass' : score >= 55 ? 'b-warn' : 'b-crit')}>{Math.round(score)}/100</span>}</td>
                    <td>{criticalCount(a) > 0 ? <span className="badge b-crit">{criticalCount(a)}</span> : <span className="badge b-pass">0</span>}</td>
                    <td><Link href={auditHref(a)} style={{ color: '#2563eb', fontWeight: 700, textDecoration: 'none', whiteSpace: 'nowrap' }}>View →</Link></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Quick tools */}
      <h3 style={{ fontWeight: 700, fontSize: 17, color: 'var(--ink)', marginBottom: 14 }}>Quick tools</h3>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(210px,1fr))', gap: 14 }}>
        {TOOLS.filter((t) => toolsEnabled[t.key] !== false).map((t) => (
          <Link key={t.key} href={t.href} className="card fade" style={{ padding: 18, textDecoration: 'none', color: 'inherit', display: 'block' }}>
            <div style={{ width: 38, height: 38, borderRadius: 10, background: 'var(--brand-soft)', color: '#2563eb', display: 'grid', placeItems: 'center', }}><t.Icon size={18} /></div>
            <div style={{ fontWeight: 600, color: 'var(--ink)', margin: '12px 0 3px' }}>{t.title}</div>
            <div style={{ fontSize: 13, color: 'var(--muted)' }}>{t.desc}</div>
          </Link>
        ))}
      </div>
    </Shell>
  );
}
