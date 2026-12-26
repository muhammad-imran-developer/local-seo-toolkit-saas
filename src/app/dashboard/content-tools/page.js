'use client';
import { useState } from 'react';
import Shell from '@/components/Shell';
import { Check } from 'lucide-react';
import { useAuth, toast, Empty, Loading } from '@/components/ui';
import { logActivity } from '@/lib/store';
import * as content from '@/lib/content';

const TABS = [
  ['titles', 'Meta Title Generator', 'generateMetaTitles'],
  ['descriptions', 'Meta Description Generator', 'generateMetaDescriptions'],
  ['business', 'Business Description', 'generateBusinessDescription'],
  ['location', 'Location Page Outline', 'locationPageOutline'],
  ['faqs', 'FAQ Suggestions', 'faqSuggestions'],
  ['checklist', 'Service Page Checklist', 'servicePageChecklist'],
  ['placement', 'Keyword Placement Checker', 'keywordPlacement'],
  ['readability', 'Readability Analyzer', 'readability'],
  ['suggestions', 'Content Suggestions', 'contentSuggestions'],
  ['reviews', 'Review Response Templates', 'reviewResponseTemplates'],
];
const pretty = (k) => String(k).replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase());

async function copyText(text, msg = 'Copied to clipboard.') {
  try { await navigator.clipboard.writeText(String(text)); toast(msg); }
  catch { toast('Copy failed — copy manually.', 'error'); }
}
const itemText = (x) => typeof x === 'string' ? x
  : x?.text || x?.title || x?.description || x?.name || x?.label || x?.suggestion || x?.template ||
    (x?.q ? `${x.q}${x.a ? '\n' + x.a : ''}` : '') ||
    (x?.question ? `${x.question}${x.answer ? '\n' + x.answer : ''}` : '') ||
    (x?.heading ? `${x.heading}${x.points?.length ? '\n' + x.points.map(p => '• ' + p).join('\n') : ''}` : '') ||
    (x?.item ? `${x.item}${x.detail ? ' — ' + x.detail : ''}` : '') ||
    (x?.check ? `${x.check}${x.detail ? ' — ' + x.detail : ''}` : '') || JSON.stringify(x);

// Defensive rendering for whatever shape the content lib returns.
function Output({ data }) {
  if (data == null || data === '') return <Empty title="Nothing generated yet" hint="Fill in the fields and generate." />;
  if (typeof data === 'string') return (
    <div><p style={{ fontSize: 15, lineHeight: 1.65, whiteSpace: 'pre-wrap' }}>{data}</p>
      <button className="btn-ghost" style={{ padding: '6px 14px', marginTop: 12 }} onClick={() => copyText(data)}>Copy</button></div>);
  if (Array.isArray(data)) {
    if (!data.length) return <Empty title="No results" hint="The generator returned an empty list — try different inputs." />;
    return <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {data.map((x, i) => {
        const text = itemText(x);
        const done = typeof x === 'object' && (x.done || x.checked || x.passed);
        return <div key={i} style={{ display: 'flex', gap: 12, alignItems: 'flex-start', background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 12, padding: 14 }}>
          <div style={{ flex: 1, fontSize: 14.5, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
            {done ? <Check size={14} style={{display:'inline',verticalAlign:'-2px'}} /> : null}{text}
            {typeof x === 'object' && x.length != null && <span className="badge b-gray" style={{ marginLeft: 8 }}>{x.length} chars</span>}
            {typeof x === 'string' && <span className="badge b-gray" style={{ marginLeft: 8 }}>{x.length} chars</span>}
          </div>
          <button className="btn-ghost" style={{ padding: '5px 12px', flexShrink: 0 }} onClick={() => copyText(text)}>Copy</button>
        </div>;
      })}
      <button className="btn" style={{ alignSelf: 'flex-start' }}
        onClick={() => copyText(data.map(itemText).join('\n\n'), 'All items copied.')}>Copy all</button>
    </div>;
  }
  if (typeof data === 'object') {
    const entries = Object.entries(data);
    const scalars = entries.filter(([, v]) => ['string', 'number', 'boolean'].includes(typeof v));
    const complex = entries.filter(([, v]) => !['string', 'number', 'boolean'].includes(typeof v) && v != null);
    if (!scalars.length && !complex.length)
      return <pre style={{ fontSize: 12.5, overflowX: 'auto' }}>{JSON.stringify(data, null, 2)}</pre>;
    return <div>
      {scalars.length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(160px,1fr))', gap: 12, marginBottom: 16 }}>
          {scalars.map(([k, v]) => (
            <div key={k} style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 12, padding: 14 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase' }}>{pretty(k)}</div>
              <div style={{ fontSize: 16, fontWeight: 600, color: 'var(--ink)', marginTop: 4, wordBreak: 'break-word' }}>
                {typeof v === 'boolean' ? (v ? 'Yes' : 'No') : String(v)}</div>
            </div>))}
        </div>)}
      {complex.map(([k, v]) => (
        <div key={k} style={{ marginBottom: 16 }}>
          <h4 style={{ fontWeight: 600, fontSize: 15, marginBottom: 8 }}>{pretty(k)}</h4>
          <Output data={v} />
        </div>))}
      <button className="btn-ghost" onClick={() => copyText(JSON.stringify(data, null, 2), 'Result JSON copied.')}>Copy result (JSON)</button>
    </div>;
  }
  return <p style={{ fontSize: 15 }}>{String(data)}</p>;
}

export default function ContentToolsPage() {
  const user = useAuth();
  const [tab, setTab] = useState('titles');
  const [form, setForm] = useState({ keyword: '', business: '', city: '', service: '', url: '',
    title: '', metaDescription: '', text: '', rating: '5', reviewer: '', tone: 'friendly' });
  const [outputs, setOutputs] = useState({});
  if (!user) return <Loading />;
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const active = TABS.find(t => t[0] === tab);

  const run = () => {
    const fn = content[active[2]];
    if (typeof fn !== 'function') return toast(`${active[1]} could not run. Please try again.`, 'error');
    const arg = { ...form, businessName: form.business, content: form.text,
      keyword: form.keyword || form.service, category: form.service,
      businessType: form.service, services: form.service ? [form.service] : [] };
    try {
      let out;
      if (tab === 'checklist') out = fn(form.service || form.keyword);
      else if (tab === 'readability') out = fn(form.text);
      else { try { out = fn(arg); } catch { out = fn(form.keyword || form.service, form.city, form.business, form.text); } }
      if (out == null || out === '' || (Array.isArray(out) && !out.length))
        throw new Error('Generator returned nothing — check your inputs and try again.');
      setOutputs(o => ({ ...o, [tab]: out }));
      logActivity(user.id, `Content tool: ${active[1]}`);
      toast(`${active[1]} generated.`);
    } catch (e) { toast(e.message, 'error'); }
  };

  const F = (key, label, ph, area) => (
    <div key={key} style={area ? { gridColumn: '1 / -1' } : {}}>
      <label className="lbl">{label}</label>
      {area
        ? <textarea className="inp" rows={7} value={form[key]} placeholder={ph} onChange={e => set(key, e.target.value)} />
        : <input className="inp" value={form[key]} placeholder={ph} onChange={e => set(key, e.target.value)} />}
    </div>
  );
  const fieldsFor = () => {
    switch (tab) {
      case 'titles': case 'descriptions':
        return [F('keyword', 'Target keyword *', 'e.g. plumber austin'), F('business', 'Business name', 'e.g. Austin Pro Plumbing'), F('city', 'City', 'e.g. Austin'), F('service', 'Service', 'e.g. emergency plumbing')];
      case 'business':
        return [F('business', 'Business name *', 'e.g. Austin Pro Plumbing'), F('service', 'Main service *', 'e.g. plumbing'), F('city', 'City', 'e.g. Austin'), F('keyword', 'Keywords to include', 'e.g. licensed plumber, 24/7')];
      case 'location':
        return [F('service', 'Service *', 'e.g. plumbing'), F('city', 'City *', 'e.g. Austin'), F('business', 'Business name', 'e.g. Austin Pro Plumbing'), F('keyword', 'Target keyword', 'e.g. plumber austin')];
      case 'faqs':
        return [F('service', 'Service *', 'e.g. plumbing'), F('city', 'City', 'e.g. Austin'), F('business', 'Business name', 'e.g. Austin Pro Plumbing')];
      case 'checklist':
        return [F('service', 'Service *', 'e.g. plumbing'), F('city', 'City', 'e.g. Austin'), F('keyword', 'Target keyword', 'e.g. plumber austin'), F('url', 'Page URL (optional)', 'https://example.com/plumbing')];
      case 'placement':
        return [F('keyword', 'Target keyword *', 'e.g. plumber austin'), F('title', 'Page title', 'Best Plumber in Austin…'),
          F('metaDescription', 'Meta description', 'Looking for a plumber in Austin?…'),
          F('text', 'Page content *', 'Paste the page copy here…', true)];
      case 'readability':
        return [F('text', 'Text to analyse *', 'Paste your content here…', true)];
      case 'suggestions':
        return [F('keyword', 'Target keyword *', 'e.g. plumber austin'), F('service', 'Service', 'e.g. plumbing'),
          F('city', 'City', 'e.g. Austin'), F('text', 'Existing content (optional)', 'Paste current copy for gap suggestions…', true)];
      case 'reviews':
        return [F('business', 'Business name *', 'e.g. Austin Pro Plumbing'), F('reviewer', 'Reviewer name', 'e.g. Sarah'),
          <div key="rating"><label className="lbl">Star rating</label>
            <select className="inp" value={form.rating} onChange={e => set('rating', e.target.value)}>
              {[5, 4, 3, 2, 1].map(n => <option key={n} value={n}>{n} star{n > 1 ? 's' : ''}</option>)}</select></div>,
          F('service', 'Service mentioned', 'e.g. water heater repair')];
      default: return [];
    }
  };

  return (
    <Shell user={user} title="Content Tools">
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 18 }}>
        {TABS.map(([k, label]) => (
          <button key={k} className={tab === k ? 'btn' : 'btn-ghost'} style={{ padding: '8px 14px' }}
            onClick={() => setTab(k)}>{label}</button>
        ))}
      </div>
      <div className="card fade" style={{ padding: 22, marginBottom: 18 }}>
        <h2 style={{ fontWeight: 600, fontSize: 17, marginBottom: 14 }}>{active[1]}</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(220px,1fr))', gap: 14 }}>{fieldsFor()}</div>
        <button className="btn" style={{ marginTop: 16 }} onClick={run}>Generate</button>
      </div>
      <div className="card fade" style={{ padding: 22 }}>
        <h3 style={{ fontWeight: 600, fontSize: 16, marginBottom: 14 }}>Result</h3>
        <Output data={outputs[tab]} />
      </div>
    </Shell>
  );
}
