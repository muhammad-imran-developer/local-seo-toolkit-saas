'use client';
import { useEffect, useState } from 'react';
import Shell from '@/components/Shell';
import { Check, X } from 'lucide-react';
import { useAuth, toast, Empty, Loading } from '@/components/ui';
import { list, add, remove, logActivity } from '@/lib/store';
import { generateSchema, validateSchema, schemaToString } from '@/lib/schema';

const TYPES = ['LocalBusiness', 'Organization', 'Service', 'FAQPage', 'BreadcrumbList', 'WebSite'];
const FIELDS = {
  LocalBusiness: ['name', 'url', 'phone', 'email', 'address', 'city', 'state', 'zip', 'country', 'lat', 'lng', 'priceRange', 'openingHours', 'description', 'areaServed', 'sameAs'],
  Organization: ['name', 'url', 'phone', 'email', 'address', 'city', 'state', 'zip', 'country', 'description', 'sameAs'],
  Service: ['name', 'url', 'description', 'serviceType', 'areaServed', 'phone', 'sameAs'],
  FAQPage: ['name', 'url', 'faqs'],
  BreadcrumbList: ['breadcrumbs'],
  WebSite: ['name', 'url', 'description', 'searchUrl', 'sameAs'],
};
const LABELS = { name: 'Business / site name', url: 'Website URL', phone: 'Phone', email: 'Email',
  address: 'Street address', city: 'City', state: 'State / region', zip: 'ZIP / postal code', country: 'Country',
  lat: 'Latitude', lng: 'Longitude', priceRange: 'Price range (e.g. $$)', openingHours: 'Opening hours (one per line, e.g. Mo-Fr 09:00-17:00)',
  description: 'Description', serviceType: 'Service type', areaServed: 'Area served', sameAs: 'Social / profile URLs (one per line)',
  faqs: 'FAQs — one per line as: Question | Answer', breadcrumbs: 'Breadcrumbs — one per line as: Name | URL',
  searchUrl: 'Search URL template (with {search_term_string})' };
const TEXTAREAS = ['description', 'openingHours', 'sameAs', 'faqs', 'breadcrumbs'];

async function copyText(text, msg) {
  try { await navigator.clipboard.writeText(text); toast(msg); }
  catch { toast('Copy failed — select the text and copy manually.', 'error'); }
}

export default function SchemaPage() {
  const user = useAuth();
  const [tab, setTab] = useState('generate');
  const [type, setType] = useState('LocalBusiness');
  const [form, setForm] = useState({});
  const [output, setOutput] = useState('');
  const [obj, setObj] = useState(null);
  const [paste, setPaste] = useState('');
  const [validation, setValidation] = useState(null);
  const [history, setHistory] = useState([]);
  const refresh = () => { if (user) setHistory(list('schemas', user.id)); };
  useEffect(refresh, [user]);
  if (!user) return <Loading />;
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const buildData = () => {
    const d = { ...form };
    if (form.faqs) d.faqs = form.faqs.split('\n').map(l => l.trim()).filter(Boolean).map(l => {
      const [q, ...rest] = l.split('|'); return { question: (q || '').trim(), answer: rest.join('|').trim() };
    }).filter(f => f.question && f.answer);
    if (form.breadcrumbs) d.breadcrumbs = form.breadcrumbs.split('\n').map(l => l.trim()).filter(Boolean).map(l => {
      const [n, ...rest] = l.split('|'); return { name: (n || '').trim(), url: rest.join('|').trim() };
    }).filter(b => b.name);
    if (form.sameAs) d.sameAs = form.sameAs.split(/[\n,]/).map(s => s.trim()).filter(Boolean);
    if (form.openingHours) d.openingHours = form.openingHours.split('\n').map(s => s.trim()).filter(Boolean);
    return d;
  };
  const generate = () => {
    try {
      const schema = generateSchema(type, buildData());
      if (!schema || typeof schema !== 'object') throw new Error('Generator returned no schema object.');
      setObj(schema);
      setOutput(schemaToString ? schemaToString(schema) : JSON.stringify(schema, null, 2));
      toast(`${type} schema generated.`);
    } catch (e) { toast(e.message || 'Schema generation failed.', 'error'); }
  };
  const download = () => {
    if (!output) return;
    const url = URL.createObjectURL(new Blob([output], { type: 'application/ld+json' }));
    const a = document.createElement('a'); a.href = url;
    a.download = `${type.toLowerCase()}-schema.json`; a.click(); URL.revokeObjectURL(url);
    toast('Schema .json downloaded.');
  };
  const save = () => {
    if (!obj) return;
    add('schemas', { userId: user.id, type, name: form.name || type, data: form, schema: obj });
    logActivity(user.id, `Generated ${type} schema`);
    refresh(); toast('Schema saved to your history.');
  };
  const validate = () => {
    if (!paste.trim()) return toast('Paste JSON-LD to validate first.', 'error');
    try { setValidation(validateSchema(paste)); }
    catch (e) { setValidation({ valid: false, errors: [e.message], warnings: [], missingRecommended: [] }); }
  };
  const load = (row) => {
    setType(row.type || 'LocalBusiness'); setForm(row.data || {}); setObj(row.schema || null);
    setOutput(row.schema ? JSON.stringify(row.schema, null, 2) : ''); setTab('generate');
    window.scrollTo({ top: 0, behavior: 'smooth' }); toast('Saved schema loaded.');
  };

  const listBlock = (title, items, cls) => items && items.length > 0 && (
    <div style={{ marginTop: 12 }}><h4 style={{ fontWeight: 600, fontSize: 14, marginBottom: 6 }}>{title}</h4>
      <ul style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {items.map((x, i) => <li key={i}><span className={`badge ${cls}`}>{typeof x === 'object' ? JSON.stringify(x) : String(x)}</span></li>)}
      </ul></div>
  );

  return (
    <Shell user={user} title="Schema Tools">
      <div style={{ display: 'flex', gap: 8, marginBottom: 18, flexWrap: 'wrap' }}>
        {[['generate', 'Schema Generator'], ['validate', 'Schema Validator']].map(([k, l]) =>
          <button key={k} className={tab === k ? 'btn' : 'btn-ghost'} onClick={() => setTab(k)}>{l}</button>)}
      </div>

      {tab === 'generate' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(320px,1fr))', gap: 18, alignItems: 'start' }}>
          <div className="card fade" style={{ padding: 22 }}>
            <label className="lbl">Schema type</label>
            <select className="inp" value={type} onChange={e => { setType(e.target.value); setOutput(''); setObj(null); }}>
              {TYPES.map(t => <option key={t} value={t}>{t}</option>)}
            </select>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))', gap: 12, marginTop: 14 }}>
              {FIELDS[type].map(f => (
                <div key={f} style={TEXTAREAS.includes(f) ? { gridColumn: '1 / -1' } : {}}>
                  <label className="lbl">{LABELS[f] || f}</label>
                  {TEXTAREAS.includes(f)
                    ? <textarea className="inp" rows={f === 'faqs' || f === 'breadcrumbs' ? 5 : 3}
                        value={form[f] || ''} onChange={e => set(f, e.target.value)} />
                    : <input className="inp" value={form[f] || ''} onChange={e => set(f, e.target.value)} />}
                </div>
              ))}
            </div>
            <button className="btn" style={{ marginTop: 16 }} onClick={generate}>Generate JSON-LD</button>
          </div>

          <div className="card fade" style={{ padding: 22 }}>
            <h3 style={{ fontWeight: 600, fontSize: 16, marginBottom: 10 }}>Generated JSON-LD</h3>
            {!output
              ? <Empty title="Nothing generated yet" hint="Fill in the fields and click “Generate JSON-LD”." />
              : <>
                  <pre style={{ background: '#111827', color: '#dbeafe', padding: 16, borderRadius: 12, fontSize: 12.5, overflowX: 'auto', maxHeight: 460 }}>{output}</pre>
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 14 }}>
                    <button className="btn" onClick={() => copyText(output, 'JSON-LD copied.')}>Copy JSON-LD</button>
                    <button className="btn-ghost" onClick={() => copyText(`<script type="application/ld+json">\n${output}\n</script>`, 'Script tag copied — paste it in your page head.')}>Copy with &lt;script&gt; tag</button>
                    <button className="btn-ghost" onClick={download}>Download .json</button>
                    <button className="btn-ghost" onClick={save}>Save schema</button>
                  </div>
                </>}
          </div>
        </div>
      )}

      {tab === 'validate' && (
        <div className="card fade" style={{ padding: 22 }}>
          <h3 style={{ fontWeight: 600, fontSize: 16, marginBottom: 6 }}>Validate existing schema</h3>
          <p style={{ color: 'var(--muted)', fontSize: 14, marginBottom: 12 }}>Paste JSON-LD (with or without the script tag) to check structure and recommended fields.</p>
          <textarea className="inp" rows={12} value={paste} onChange={e => setPaste(e.target.value)}
            placeholder='{"@context":"https://schema.org","@type":"LocalBusiness","name":"…"}' style={{ fontFamily: 'monospace', fontSize: 13 }} />
          <button className="btn" style={{ marginTop: 14 }} onClick={validate}>Validate schema</button>
          {validation && (
            <div className="fade" style={{ marginTop: 18 }}>
              <span className={`badge ${validation.valid ? 'b-pass' : 'b-crit'}`} style={{ fontSize: 14, padding: '6px 14px' }}>
                {validation.valid ? <><Check size={15} style={{display:'inline',verticalAlign:'-2px'}} /> Valid schema</> : <><X size={15} style={{display:'inline',verticalAlign:'-2px'}} /> Invalid schema</>}
              </span>
              {validation.type && <span className="badge b-info" style={{ marginLeft: 8 }}>Type: {validation.type}</span>}
              {listBlock('Errors', validation.errors, 'b-crit')}
              {listBlock('Warnings', validation.warnings, 'b-warn')}
              {listBlock('Missing recommended fields', validation.missingRecommended, 'b-gray')}
              {validation.valid && !(validation.warnings?.length) && !(validation.missingRecommended?.length) &&
                <p style={{ marginTop: 12, color: '#166534', fontWeight: 600 }}>No errors, warnings or missing recommended fields.</p>}
            </div>
          )}
        </div>
      )}

      <h2 style={{ fontWeight: 600, fontSize: 17, margin: '26px 0 12px' }}>Saved schemas</h2>
      {history.length === 0
        ? <Empty title="No saved schemas" hint="Generate a schema and click “Save schema” to keep it here." />
        : <div className="card" style={{ padding: 8, overflowX: 'auto' }}><table>
            <thead><tr><th>Name</th><th>Type</th><th>Saved</th><th></th></tr></thead>
            <tbody>{history.map(row => (
              <tr key={row.id}><td style={{ fontWeight: 700 }}>{row.name || '—'}</td>
                <td><span className="badge b-info">{row.type}</span></td>
                <td>{row.createdAt ? new Date(row.createdAt).toLocaleString() : '—'}</td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  <button className="btn-ghost" style={{ padding: '6px 12px', marginRight: 8 }} onClick={() => load(row)}>Load</button>
                  <button className="btn-danger" onClick={() => { remove('schemas', row.id); refresh(); toast('Schema deleted.'); }}>Delete</button>
                </td></tr>))}
            </tbody></table></div>}
    </Shell>
  );
}
