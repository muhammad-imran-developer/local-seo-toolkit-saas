'use client';
import { useEffect, useState } from 'react';
import Shell from '@/components/Shell';
import { useAuth, toast, Empty, Loading, ScoreRing } from '@/components/ui';
import { list, add, remove, logActivity } from '@/lib/store';

const pretty = (k) => String(k).replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ')
  .replace(/\b\w/g, c => c.toUpperCase());
const cell = (v) => {
  if (v == null || v === '') return '—';
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (Array.isArray(v)) return v.length ? v.map(x => (typeof x === 'object' ? JSON.stringify(x) : x)).join(', ') : '—';
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
};

export default function CompetitorsPage() {
  const user = useAuth();
  const [main, setMain] = useState('');
  const [comps, setComps] = useState(['', '', '']);
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState([]);
  const refresh = () => { if (user) setHistory(list('competitors', user.id)); };
  useEffect(refresh, [user]);
  if (!user) return <Loading />;

  const run = async () => {
    const urls = [main, ...comps].map(u => u.trim()).filter(Boolean);
    if (!main.trim()) return toast('Enter your main website URL.', 'error');
    if (urls.length < 2) return toast('Add at least one competitor URL.', 'error');
    setBusy(true); setData(null);
    try {
      const res = await fetch('/api/competitor', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ urls }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.ok === false) throw new Error(json.error || `Competitor analysis failed (${res.status}).`);
      setData({ urls, comparison: json.comparison, sites: json.sites, missingTopics: json.missingTopics });
      toast('Competitor comparison complete.');
    } catch (e) { toast(e.message, 'error'); }
    setBusy(false);
  };
  const save = () => {
    if (!data) return;
    add('competitors', { userId: user.id, urls: data.urls, mainUrl: data.urls[0],
      comparison: data.comparison, sites: data.sites, missingTopics: missing });
    logActivity(user.id, `Competitor analysis: ${data.urls.join(' vs ')}`);
    refresh(); toast('Analysis saved to your history.');
  };
  const load = (row) => {
    setMain(row.mainUrl || row.urls?.[0] || '');
    setComps([row.urls?.[1] || '', row.urls?.[2] || '', row.urls?.[3] || '']);
    setData({ urls: row.urls || [], comparison: row.comparison, sites: row.sites, missingTopics: row.missingTopics });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Normalise comparison into rows: [{metric, values:[...]}] and site labels.
  const sites = Array.isArray(data?.sites) ? data.sites : [];
  const siteLabels = sites.length
    ? sites.map((s, i) => s.url || s.domain || s.name || data.urls[i] || `Site ${i + 1}`)
    : (data?.urls || []);
  let rows = [];
  const cmp = data?.comparison;
  if (Array.isArray(cmp?.rows)) rows = cmp.rows.map(r => ({ metric: r.metric || r.name || r.label, values: r.values || [] }));
  else if (Array.isArray(cmp)) rows = cmp.map(r => ({ metric: r.metric || r.name || r.label, values: r.values || [] }));
  else if (sites.length) {
    const skip = new Set(['url', 'domain', 'name', 'issues', 'pages', 'headings', 'missingTopics']);
    const keys = [...new Set(sites.flatMap(s => Object.keys(s || {}).filter(k => !skip.has(k))))]
      .filter(k => sites.some(s => ['string', 'number', 'boolean'].includes(typeof s[k])));
    rows = keys.map(k => ({ metric: pretty(k), values: sites.map(s => s[k]) }));
  }
  const missingRaw = data?.missingTopics || cmp?.missingTopics || cmp?.missingKeywords || cmp?.topics ||
    sites.slice(1).flatMap(s => s.missingTopics || []);
  const missing = [...new Set((Array.isArray(missingRaw) ? missingRaw : [])
    .map(t => (typeof t === 'object' ? t.topic || t.keyword || t.name || JSON.stringify(t) : t)).filter(Boolean))];

  return (
    <Shell user={user} title="Competitor Analysis">
      <div className="card fade" style={{ padding: 22, marginBottom: 20 }}>
        <h2 style={{ fontWeight: 600, fontSize: 17, marginBottom: 4 }}>Compare your site with up to 3 competitors</h2>
        <p style={{ color: 'var(--muted)', fontSize: 14, marginBottom: 16 }}>
          Each site is fetched and analysed live (titles, headings, content, schema, links and more).
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(230px,1fr))', gap: 14 }}>
          <div><label className="lbl">Your website *</label>
            <input className="inp" value={main} onChange={e => setMain(e.target.value)} placeholder="https://yourbusiness.com" /></div>
          {comps.map((c, i) => (
            <div key={i}><label className="lbl">Competitor {i + 1}{i === 0 ? ' *' : ''}</label>
              <input className="inp" value={c} placeholder={`https://competitor${i + 1}.com`}
                onChange={e => setComps(p => p.map((x, j) => (j === i ? e.target.value : x)))} /></div>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 16 }}>
          <button className="btn" onClick={run} disabled={busy}>{busy ? <span className="spin" /> : null}
            {busy ? 'Analysing sites…' : 'Run comparison'}</button>
          <button className="btn-ghost" onClick={save} disabled={!data}>Save analysis</button>
        </div>
        {busy && <Loading variant="progress" text="Fetching and comparing each website — this can take a little while…" />}
      </div>

      {!data && !busy && <Empty title="No comparison yet" hint="Enter your URL plus at least one competitor and run the comparison." />}

      {data && (
        <div className="fade">
          {sites.some(s => s && (s.score != null || s.seoScore != null || s.auditScore != null)) && (
            <div className="card" style={{ padding: 20, marginBottom: 16, display: 'flex', gap: 28, flexWrap: 'wrap', justifyContent: 'center' }}>
              {sites.map((s, i) => <ScoreRing key={i} score={s.score ?? s.seoScore ?? s.auditScore}
                label={(i === 0 ? 'You · ' : `Competitor ${i} · `) + String(siteLabels[i]).replace(/^https?:\/\//, '')} />)}
            </div>
          )}
          <div className="card" style={{ padding: 20, marginBottom: 16, overflowX: 'auto' }}>
            <h3 style={{ fontWeight: 600, fontSize: 16, marginBottom: 10 }}>Side-by-side comparison</h3>
            {rows.length === 0
              ? <p style={{ color: 'var(--muted)', fontSize: 14 }}>No comparable metrics were returned. See the raw result below.</p>
              : <table><thead><tr><th>Metric</th>{siteLabels.map((l, i) =>
                  <th key={i} style={{ textTransform: 'none', letterSpacing: 0 }}>
                    {i === 0 ? 'You' : `Competitor ${i}`}<br />
                    <span style={{ fontWeight: 500, color: '#2563eb', wordBreak: 'break-all' }}>{l}</span></th>)}</tr></thead>
                <tbody>{rows.map((r, i) => (
                  <tr key={i}><td style={{ fontWeight: 700 }}>{r.metric}</td>
                    {siteLabels.map((_, j) => <td key={j} style={j === 0 ? { fontWeight: 600 } : {}}>{cell(r.values?.[j])}</td>)}
                  </tr>))}
                </tbody></table>}
          </div>

          <div className="card" style={{ padding: 20, marginBottom: 16 }}>
            <h3 style={{ fontWeight: 600, fontSize: 16, marginBottom: 8 }}>Missing topics / content gaps</h3>
            {missing.length === 0
              ? <p style={{ color: 'var(--muted)', fontSize: 14 }}>No missing topics were detected from the competitor pages analysed.</p>
              : <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {missing.map((t, i) => <span key={i} className="badge b-warn" style={{ fontSize: 13, padding: '5px 12px' }}>{t}</span>)}
                </div>}
          </div>

          <details className="card" style={{ padding: 16, marginBottom: 16 }}>
            <summary style={{ fontWeight: 700, cursor: 'pointer' }}>Raw result (JSON)</summary>
            <pre style={{ fontSize: 12, overflowX: 'auto', marginTop: 12 }}>{JSON.stringify(data, null, 2)}</pre>
          </details>
        </div>
      )}

      <h2 style={{ fontWeight: 600, fontSize: 17, margin: '26px 0 12px' }}>Saved analyses</h2>
      {history.length === 0
        ? <Empty title="No saved competitor analyses" hint="Run a comparison and click “Save analysis” to keep it here." />
        : <div className="card" style={{ padding: 8, overflowX: 'auto' }}><table>
            <thead><tr><th>Your site</th><th>Competitors</th><th>Saved</th><th></th></tr></thead>
            <tbody>{history.map(row => (
              <tr key={row.id}>
                <td style={{ fontWeight: 700, wordBreak: 'break-all' }}>{row.mainUrl || row.urls?.[0] || '—'}</td>
                <td style={{ wordBreak: 'break-all' }}>{(row.urls || []).slice(1).join(', ') || '—'}</td>
                <td>{row.createdAt ? new Date(row.createdAt).toLocaleString() : '—'}</td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  <button className="btn-ghost" style={{ padding: '6px 12px', marginRight: 8 }} onClick={() => load(row)}>Load</button>
                  <button className="btn-danger" onClick={() => { remove('competitors', row.id); refresh(); toast('Analysis deleted.'); }}>Delete</button>
                </td>
              </tr>))}
            </tbody></table></div>}
    </Shell>
  );
}
