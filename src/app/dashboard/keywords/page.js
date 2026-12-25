'use client';
import { useEffect, useState } from 'react';
import Shell from '@/components/Shell';
import { useAuth, toast, Empty, Loading } from '@/components/ui';
import { list, add, remove, logActivity } from '@/lib/store';
import { generateKeywords, keywordsToCsv } from '@/lib/keywords';

export default function KeywordsPage() {
  const user = useAuth();
  const [form, setForm] = useState({ keyword: '', city: '', country: '', businessType: '' });
  const [result, setResult] = useState(null);
  const [history, setHistory] = useState([]);
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const refresh = () => { if (user) setHistory(list('keywords', user.id)); };
  useEffect(refresh, [user]);

  if (!user) return <Loading />;

  const generate = () => {
    if (!form.keyword.trim()) return toast('Enter a seed keyword first.', 'error');
    setBusy(true);
    try {
      const r = generateKeywords({ ...form, keyword: form.keyword.trim() });
      if (!r || !Array.isArray(r.groups)) throw new Error('Keyword generator returned no groups.');
      setResult(r);
      toast(`Generated ${r.total ?? r.groups.reduce((n, g) => n + (g.keywords?.length || 0), 0)} keyword ideas.`);
    } catch (e) { toast(e.message || 'Keyword generation failed.', 'error'); }
    setBusy(false);
  };
  const save = () => {
    if (!result) return;
    add('keywords', { userId: user.id, ...form, result, total: result.total });
    logActivity(user.id, `Keyword research: ${form.keyword}${form.city ? ' in ' + form.city : ''}`);
    refresh(); toast('Research saved to your history.');
  };
  const exportCsv = () => {
    if (!result) return;
    try {
      const csv = keywordsToCsv(result);
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
      const a = document.createElement('a');
      a.href = url; a.download = `keywords-${form.keyword.trim().replace(/\s+/g, '-').toLowerCase() || 'research'}.csv`;
      a.click(); URL.revokeObjectURL(url); toast('CSV downloaded.');
    } catch (e) { toast(e.message || 'CSV export failed.', 'error'); }
  };
  const load = (row) => {
    setForm({ keyword: row.keyword || '', city: row.city || '', country: row.country || '', businessType: row.businessType || '' });
    setResult(row.result || null); toast('Loaded saved research.');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const del = (row) => { remove('keywords', row.id); refresh(); toast('Saved research deleted.'); };

  return (
    <Shell user={user} title="Keyword Research">
      <div className="card fade" style={{ padding: 22, marginBottom: 20 }}>
        <h2 style={{ fontWeight: 600, fontSize: 17, marginBottom: 4 }}>Local keyword generator</h2>
        <p style={{ color: 'var(--muted)', fontSize: 14, marginBottom: 16 }}>
          Builds intent-grouped local keyword ideas with page mapping. Search volume, difficulty and CPC need a paid
          data provider, so those columns honestly show “Unavailable” instead of invented numbers.
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 14 }}>
          <div><label className="lbl">Seed keyword *</label>
            <input className="inp" value={form.keyword} onChange={e => set('keyword', e.target.value)}
              placeholder="e.g. plumber" onKeyDown={e => e.key === 'Enter' && generate()} /></div>
          <div><label className="lbl">City</label>
            <input className="inp" value={form.city} onChange={e => set('city', e.target.value)} placeholder="e.g. Austin" /></div>
          <div><label className="lbl">Country</label>
            <input className="inp" value={form.country} onChange={e => set('country', e.target.value)} placeholder="e.g. USA" /></div>
          <div><label className="lbl">Business type</label>
            <input className="inp" value={form.businessType} onChange={e => set('businessType', e.target.value)} placeholder="e.g. Plumbing company" /></div>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 16 }}>
          <button className="btn" onClick={generate} disabled={busy}>{busy ? <span className="spin" /> : null} Generate keywords</button>
          <button className="btn-ghost" onClick={exportCsv} disabled={!result}>Export CSV</button>
          <button className="btn-ghost" onClick={save} disabled={!result}>Save research</button>
        </div>
      </div>

      {!result && <Empty title="No keywords generated yet" hint="Enter a seed keyword and city, then generate intent-grouped local keyword ideas." />}

      {result && (
        <div className="fade">
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 16 }}>
            <span className="badge b-info">{result.total ?? result.groups.reduce((n, g) => n + (g.keywords?.length || 0), 0)} keywords</span>
            <span className="badge b-gray">{result.groups.length} intent groups</span>
            <span className="badge b-warn">Volume / difficulty / CPC: Unavailable (no paid data source)</span>
          </div>
          {result.groups.map((g, gi) => (
            <div key={gi} className="card" style={{ padding: 20, marginBottom: 16, overflowX: 'auto' }}>
              <h3 style={{ fontWeight: 600, fontSize: 16, marginBottom: 10 }}>
                {g.name} {g.intent && <span className="badge b-info" style={{ marginLeft: 6 }}>{g.intent}</span>}
                <span className="badge b-gray" style={{ marginLeft: 6 }}>{g.keywords?.length || 0}</span>
              </h3>
              <table>
                <thead><tr><th>Keyword</th><th>Intent</th><th>Page type</th><th>Suggested page</th><th>Volume</th><th>Difficulty</th><th>CPC</th></tr></thead>
                <tbody>
                  {(g.keywords || []).map((k, ki) => (
                    <tr key={ki}>
                      <td style={{ fontWeight: 600 }}>{k.keyword}</td>
                      <td>{k.intent || g.intent || '—'}</td>
                      <td>{k.pageType || '—'}</td>
                      <td style={{ color: '#2563eb' }}>{k.suggestedPage || '—'}</td>
                      <td><span className="badge b-gray">Unavailable</span></td>
                      <td><span className="badge b-gray">Unavailable</span></td>
                      <td><span className="badge b-gray">Unavailable</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>
      )}

      <h2 style={{ fontWeight: 600, fontSize: 17, margin: '26px 0 12px' }}>Saved research</h2>
      {history.length === 0
        ? <Empty title="No saved keyword research" hint="Generate keywords and click “Save research” to keep them here." />
        : <div className="card" style={{ padding: 8, overflowX: 'auto' }}><table>
            <thead><tr><th>Keyword</th><th>City</th><th>Country</th><th>Business type</th><th>Total</th><th>Saved</th><th></th></tr></thead>
            <tbody>{history.map(row => (
              <tr key={row.id}>
                <td style={{ fontWeight: 700 }}>{row.keyword}</td><td>{row.city || '—'}</td><td>{row.country || '—'}</td>
                <td>{row.businessType || '—'}</td><td>{row.total ?? row.result?.total ?? '—'}</td>
                <td>{row.createdAt ? new Date(row.createdAt).toLocaleString() : '—'}</td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  <button className="btn-ghost" style={{ padding: '6px 12px', marginRight: 8 }} onClick={() => load(row)}>Load</button>
                  <button className="btn-danger" onClick={() => del(row)}>Delete</button>
                </td>
              </tr>))}
            </tbody></table></div>}
    </Shell>
  );
}
