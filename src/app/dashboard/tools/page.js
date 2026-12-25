'use client';
import { useState } from 'react';
import Shell from '@/components/Shell';
import { useAuth, toast, Empty, Loading, ScoreRing } from '@/components/ui';
import { getSettings, logActivity } from '@/lib/store';
import { localFaqGenerator } from '@/lib/content';
import { generateSchema, schemaToString } from '@/lib/schema';

const TOOLS = [
  ['sitemap', 'Sitemap Checker', 'url'], ['robots', 'Robots.txt Checker', 'url'],
  ['broken-links', 'Broken Link Checker', 'url'], ['pagespeed', 'PageSpeed Checker', 'pagespeed'],
  ['mobile', 'Mobile SEO Checker', 'url'], ['meta-title', 'Meta Title Analyzer', 'meta'],
  ['meta-desc', 'Meta Description Analyzer', 'meta'], ['headings', 'Heading Structure Checker', 'url'],
  ['image-alt', 'Image Alt Checker', 'url'], ['internal-links', 'Internal Link Analyzer', 'url'],
  ['location-page', 'Location Page SEO Checker', 'location'], ['faq', 'Local FAQ Generator', 'faq'],
];
const pretty = (k) => String(k).replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
const scalar = (v) => ['string', 'number', 'boolean'].includes(typeof v) || v == null;
const cell = (v) => v == null || v === '' ? '—' : typeof v === 'boolean' ? (v ? 'Yes' : 'No')
  : Array.isArray(v) ? (v.length ? v.map(x => scalar(x) ? x : JSON.stringify(x)).join(', ') : '—')
  : typeof v === 'object' ? JSON.stringify(v) : String(v);

function ResultView({ data, depth = 0 }) {
  if (data == null) return null;
  if (scalar(data)) return <p style={{ fontSize: 15, fontWeight: 600, wordBreak: 'break-word' }}>{cell(data)}</p>;
  if (Array.isArray(data)) {
    if (!data.length) return <p style={{ color: 'var(--muted)', fontSize: 14 }}>None found.</p>;
    if (data.every(scalar)) return (
      <ul style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 14 }}>
        {data.map((x, i) => <li key={i} style={{ wordBreak: 'break-all' }}>• {cell(x)}</li>)}
      </ul>);
    const keys = [...new Set(data.flatMap(x => (x && typeof x === 'object' ? Object.keys(x) : [])))];
    return <div style={{ overflowX: 'auto' }}><table>
      <thead><tr>{keys.map(k => <th key={k}>{pretty(k)}</th>)}</tr></thead>
      <tbody>{data.map((row, i) => <tr key={i}>{keys.map(k =>
        <td key={k} style={{ wordBreak: 'break-word' }}>{cell(row?.[k])}</td>)}</tr>)}</tbody>
    </table></div>;
  }
  const entries = Object.entries(data);
  const scalars = entries.filter(([, v]) => scalar(v));
  const complex = entries.filter(([, v]) => !scalar(v));
  return <div>
    {scalars.length > 0 && (
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(160px,1fr))', gap: 12, marginBottom: complex.length ? 16 : 0 }}>
        {scalars.map(([k, v]) => (
          <div key={k} style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 12, padding: 14 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.04em' }}>{pretty(k)}</div>
            <div style={{ fontSize: 16, fontWeight: 600, color: 'var(--ink)', marginTop: 4, wordBreak: 'break-word' }}>{cell(v)}</div>
          </div>))}
      </div>)}
    {complex.map(([k, v]) => (
      <div key={k} style={{ marginBottom: 16 }}>
        <h4 style={{ fontWeight: 600, fontSize: 15, marginBottom: 8 }}>{pretty(k)}
          {Array.isArray(v) && <span className="badge b-gray" style={{ marginLeft: 8 }}>{v.length}</span>}</h4>
        {depth < 3 ? <ResultView data={v} depth={depth + 1} />
          : <pre style={{ fontSize: 12, overflowX: 'auto' }}>{JSON.stringify(v, null, 2)}</pre>}
      </div>))}
  </div>;
}

async function postJson(path, body) {
  const res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.ok === false) throw new Error(json.error || `Request failed (${res.status}).`);
  return json;
}
const findField = (obj, names) => {
  if (!obj || typeof obj !== 'object') return '';
  for (const n of names) if (typeof obj[n] === 'string' && obj[n]) return obj[n];
  for (const v of Object.values(obj)) { const f = findField(v, names); if (f) return f; }
  return '';
};

export default function ToolsPage() {
  const user = useAuth();
  const [tool, setTool] = useState('sitemap');
  const [url, setUrl] = useState('');
  const [city, setCity] = useState('');
  const [keyword, setKeyword] = useState('');
  const [strategy, setStrategy] = useState('mobile');
  const [metaText, setMetaText] = useState('');
  const [metaKeyword, setMetaKeyword] = useState('');
  const [faqForm, setFaqForm] = useState({ service: '', city: '', business: '' });
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  if (!user) return <Loading />;

  const settings = getSettings();
  const enabled = settings.toolsEnabled?.tools !== false;
  const kind = TOOLS.find(t => t[0] === tool)[2];
  const switchTool = (t) => { setTool(t); setResult(null); };

  const run = async () => {
    setBusy(true); setResult(null);
    try {
      if (kind === 'faq') {
        if (!faqForm.service.trim()) throw new Error('Enter a service, e.g. plumbing.');
        const generated = localFaqGenerator({ service: faqForm.service, city: faqForm.city,
          business: faqForm.business, businessName: faqForm.business });
        const list = Array.isArray(generated) ? generated : generated?.faqs || [];
        if (!list.length) throw new Error('FAQ generator returned no questions.');
        let schema = '';
        try {
          const obj = generated?.schema || generateSchema('FAQPage', { faqs: list.map(f => ({
            question: f.question || f.q || '', answer: f.answer || f.a || '' })) });
          schema = schemaToString ? schemaToString(obj) : JSON.stringify(obj, null, 2);
        } catch { schema = ''; }
        setResult({ faqs: list, schema });
        logActivity(user.id, `Local FAQ generator: ${faqForm.service}`);
      } else if (kind === 'meta') {
        const isTitle = tool === 'meta-title';
        let text = metaText.trim();
        if (!text && url.trim()) {
          const json = await postJson('/api/tools', { tool: 'meta', url: url.trim() });
          text = findField(json.result, isTitle ? ['title', 'metaTitle', 'pageTitle'] : ['description', 'metaDescription', 'desc']);
          if (!text) throw new Error(`No ${isTitle ? 'title' : 'meta description'} found on that page.`);
        }
        if (!text) throw new Error('Paste the text or enter a URL to fetch it from.');
        const [min, max] = isTitle ? [30, 60] : [120, 160];
        const kw = metaKeyword.trim().toLowerCase();
        setResult({ meta: {
          text, characters: text.length, words: text.split(/\s+/).filter(Boolean).length,
          idealRange: `${min}–${max} characters`,
          lengthVerdict: text.length < min ? 'Too short' : text.length > max ? 'Too long — may be truncated in search results' : 'Good length',
          keyword: metaKeyword.trim() || 'Not specified',
          keywordPresent: kw ? text.toLowerCase().includes(kw) : 'Not checked',
          keywordPosition: kw && text.toLowerCase().includes(kw) ? `Starts at character ${text.toLowerCase().indexOf(kw) + 1}` : '—',
        } });
        logActivity(user.id, `${isTitle ? 'Meta title' : 'Meta description'} analyzer`);
      } else if (kind === 'pagespeed') {
        if (!url.trim()) throw new Error('Enter a URL to test.');
        const json = await postJson('/api/pagespeed', { url: url.trim(), strategy });
        setResult({ pagespeed: json.result });
        logActivity(user.id, `PageSpeed check (${strategy}): ${url.trim()}`);
      } else {
        if (!url.trim()) throw new Error('Enter a URL to check.');
        if (kind === 'location' && (!city.trim() || !keyword.trim())) throw new Error('Location page checker needs a city and a keyword.');
        const json = await postJson('/api/tools', { tool, url: url.trim(), city: city.trim(), keyword: keyword.trim() });
        setResult({ generic: json.result });
        logActivity(user.id, `${TOOLS.find(t => t[0] === tool)[1]}: ${url.trim()}`);
      }
      toast('Check complete.');
    } catch (e) { toast(e.message, 'error'); }
    setBusy(false);
  };

  const copy = async (text, msg) => {
    try { await navigator.clipboard.writeText(text); toast(msg); }
    catch { toast('Copy failed — copy manually.', 'error'); }
  };
  const ps = result?.pagespeed;
  const psScores = ps?.scores && typeof ps.scores === 'object' ? Object.entries(ps.scores) : [];

  return (
    <Shell user={user} title="SEO Tools">
      {!enabled ? (
        <Empty title="SEO Tools are disabled" hint="The platform administrator has turned this tool off in Admin → Tools & Limits." />
      ) : (<>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 18 }}>
          {TOOLS.map(([k, label]) => (
            <button key={k} className={tool === k ? 'btn' : 'btn-ghost'} style={{ padding: '8px 14px' }}
              onClick={() => switchTool(k)}>{label}</button>
          ))}
        </div>

        <div className="card fade" style={{ padding: 22, marginBottom: 20 }}>
          <h2 style={{ fontWeight: 600, fontSize: 17, marginBottom: 14 }}>{TOOLS.find(t => t[0] === tool)[1]}</h2>
          {(kind === 'url' || kind === 'pagespeed' || kind === 'location') && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(220px,1fr))', gap: 14 }}>
              <div><label className="lbl">Website / page URL *</label>
                <input className="inp" value={url} onChange={e => setUrl(e.target.value)} placeholder="https://example.com"
                  onKeyDown={e => e.key === 'Enter' && run()} /></div>
              {kind === 'pagespeed' && <div><label className="lbl">Strategy</label>
                <select className="inp" value={strategy} onChange={e => setStrategy(e.target.value)}>
                  <option value="mobile">Mobile</option><option value="desktop">Desktop</option></select></div>}
              {kind === 'location' && <>
                <div><label className="lbl">City *</label>
                  <input className="inp" value={city} onChange={e => setCity(e.target.value)} placeholder="e.g. Austin" /></div>
                <div><label className="lbl">Target keyword *</label>
                  <input className="inp" value={keyword} onChange={e => setKeyword(e.target.value)} placeholder="e.g. plumber" /></div>
              </>}
            </div>
          )}
          {kind === 'meta' && (
            <div style={{ display: 'grid', gap: 14 }}>
              <div><label className="lbl">{tool === 'meta-title' ? 'Title text' : 'Meta description text'} (paste, or use a URL below)</label>
                <textarea className="inp" rows={3} value={metaText} onChange={e => setMetaText(e.target.value)}
                  placeholder={tool === 'meta-title' ? 'Best Plumber in Austin | Same-Day Service' : 'Looking for a trusted plumber in Austin? …'} />
                <div style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 5 }}>
                  {metaText.length} characters · ideal {tool === 'meta-title' ? '30–60' : '120–160'}</div></div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(220px,1fr))', gap: 14 }}>
                <div><label className="lbl">…or fetch from URL</label>
                  <input className="inp" value={url} onChange={e => setUrl(e.target.value)} placeholder="https://example.com" /></div>
                <div><label className="lbl">Target keyword (optional)</label>
                  <input className="inp" value={metaKeyword} onChange={e => setMetaKeyword(e.target.value)} placeholder="e.g. plumber austin" /></div>
              </div>
            </div>
          )}
          {kind === 'faq' && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(220px,1fr))', gap: 14 }}>
              <div><label className="lbl">Service *</label>
                <input className="inp" value={faqForm.service} placeholder="e.g. plumbing"
                  onChange={e => setFaqForm(f => ({ ...f, service: e.target.value }))} /></div>
              <div><label className="lbl">City</label>
                <input className="inp" value={faqForm.city} placeholder="e.g. Austin"
                  onChange={e => setFaqForm(f => ({ ...f, city: e.target.value }))} /></div>
              <div><label className="lbl">Business name</label>
                <input className="inp" value={faqForm.business} placeholder="e.g. Austin Pro Plumbing"
                  onChange={e => setFaqForm(f => ({ ...f, business: e.target.value }))} /></div>
            </div>
          )}
          <button className="btn" style={{ marginTop: 16 }} onClick={run} disabled={busy}>
            {busy ? <span className="spin" /> : null}{busy ? 'Running…' : 'Run check'}</button>
          {busy && <Loading variant="progress" text="Running the check — fetching live data…" />}
        </div>

        {!result && !busy && <Empty title="No results yet" hint="Pick a tool above, enter your details and run the check. Results are fetched live." />}

        {result?.generic !== undefined && (
          <div className="card fade" style={{ padding: 22 }}>
            <ResultView data={result.generic} />
            <details style={{ marginTop: 16 }}>
              <summary style={{ fontWeight: 700, cursor: 'pointer' }}>Raw result (JSON)</summary>
              <pre style={{ fontSize: 12, overflowX: 'auto', marginTop: 10 }}>{JSON.stringify(result.generic, null, 2)}</pre>
            </details>
          </div>
        )}
        {result?.meta && (
          <div className="card fade" style={{ padding: 22 }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
              <span className={`badge ${result.meta.lengthVerdict === 'Good length' ? 'b-pass' : 'b-warn'}`}>{result.meta.lengthVerdict}</span>
              {result.meta.keywordPresent === true && <span className="badge b-pass">Keyword present</span>}
              {result.meta.keywordPresent === false && <span className="badge b-crit">Keyword missing</span>}
            </div>
            <ResultView data={result.meta} />
          </div>
        )}
        {ps && (
          <div className="fade">
            {psScores.length > 0 && (
              <div className="card" style={{ padding: 20, marginBottom: 16, display: 'flex', gap: 26, flexWrap: 'wrap', justifyContent: 'center' }}>
                {psScores.map(([k, v]) => <ScoreRing key={k} score={typeof v === 'number' ? v : v?.score} label={pretty(k)} />)}
              </div>)}
            <div className="card" style={{ padding: 22 }}>
              {ps.metrics && <><h3 style={{ fontWeight: 600, fontSize: 16, marginBottom: 12 }}>Core metrics</h3>
                <ResultView data={ps.metrics} /></>}
              {ps.opportunities && <div style={{ marginTop: 18 }}>
                <h3 style={{ fontWeight: 600, fontSize: 16, marginBottom: 12 }}>Opportunities</h3>
                <ResultView data={ps.opportunities} /></div>}
              {!ps.metrics && !ps.opportunities && <ResultView data={ps} />}
              <details style={{ marginTop: 16 }}>
                <summary style={{ fontWeight: 700, cursor: 'pointer' }}>Raw result (JSON)</summary>
                <pre style={{ fontSize: 12, overflowX: 'auto', marginTop: 10 }}>{JSON.stringify(ps, null, 2)}</pre>
              </details>
            </div>
          </div>
        )}
        {result?.faqs && (
          <div className="card fade" style={{ padding: 22 }}>
            <h3 style={{ fontWeight: 600, fontSize: 16, marginBottom: 12 }}>Generated FAQs</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {result.faqs.map((f, i) => {
                const q = typeof f === 'object' ? f.question || f.q || '' : String(f);
                const a = typeof f === 'object' ? f.answer || f.a || '' : '';
                return <div key={i} style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 12, padding: 14 }}>
                  <div style={{ fontWeight: 600 }}>{q}</div>
                  {a && <p style={{ fontSize: 14, marginTop: 5 }}>{a}</p>}
                  <button className="btn-ghost" style={{ padding: '5px 12px', marginTop: 8 }}
                    onClick={() => copy(a ? `${q}\n${a}` : q, 'FAQ copied.')}>Copy</button>
                </div>;
              })}
            </div>
            {result.schema && <>
              <h3 style={{ fontWeight: 600, fontSize: 16, margin: '20px 0 10px' }}>FAQ schema (JSON-LD)</h3>
              <pre style={{ background: '#111827', color: '#dbeafe', padding: 16, borderRadius: 12, fontSize: 12.5, overflowX: 'auto' }}>{result.schema}</pre>
              <button className="btn" style={{ marginTop: 12 }}
                onClick={() => copy(`<script type="application/ld+json">\n${result.schema}\n</script>`, 'FAQ schema copied.')}>
                Copy FAQ schema</button>
            </>}
          </div>
        )}
      </>)}
    </Shell>
  );
}
