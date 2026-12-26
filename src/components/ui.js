'use client';
import { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { Inbox, MapPin, Trash2, X } from 'lucide-react';
import { restoreSession, isSupabaseConfigured } from '@/lib/store';
import { resolveDisplayTitle } from '@/lib/seo/issue-labels.mjs';

export function useAuth(requireAdmin = false) {
  const [user, setUser] = useState(undefined);
  const router = useRouter();
  useEffect(() => { (async () => {
    let u = null;
    try { u = await restoreSession(); } catch { u = null; }
    if (!u) { router.replace('/login'); return; }
    if (requireAdmin && u.role !== 'admin') { router.replace('/dashboard'); return; }
    setUser(u);
  })(); }, []);
  return user;
}
let toastFn = null;
export function toast(msg, type = 'success') { if (toastFn) toastFn(msg, type); }
export function ToastHost() {
  const [items, setItems] = useState([]);
  useEffect(() => {
    const onSyncError = (e) => toast(e.detail, 'error');
    window.addEventListener('lseo-sync-error', onSyncError);
    return () => window.removeEventListener('lseo-sync-error', onSyncError);
  }, []);
  useEffect(() => { toastFn = (msg, type) => {
    const id = Date.now() + Math.random();
    setItems(p => [...p, { id, msg, type }]);
    setTimeout(() => setItems(p => p.filter(i => i.id !== id)), 4200);
  }; }, []);
  return <div style={{position:'fixed',bottom:20,right:20,zIndex:99,display:'flex',flexDirection:'column',gap:8}}>
    {items.map(i => <div key={i.id} className="fade" style={{background:i.type==='error'?'#b91c1c':'#111827',color:'#fff',padding:'12px 18px',borderRadius:12,fontSize:14,fontWeight:600,boxShadow:'0 10px 30px rgba(0,0,0,.25)',maxWidth:380}}>{i.msg}</div>)}
  </div>;
}
export function ScoreRing({ score, label, size = 110 }) {
  const s = score == null ? null : Math.max(0, Math.min(100, Math.round(score)));
  const color = s == null ? 'var(--faint)' : s >= 80 ? '#16a34a' : s >= 55 ? '#d97706' : '#dc2626';
  const r = (size - 14) / 2, c = 2 * Math.PI * r;
  return <div style={{textAlign:'center'}}>
    <svg width={size} height={size}>
      <circle cx={size/2} cy={size/2} r={r} stroke="var(--border)" strokeWidth="10" fill="none"/>
      {s != null && <circle cx={size/2} cy={size/2} r={r} stroke={color} strokeWidth="10" fill="none"
        strokeDasharray={c} strokeDashoffset={c - c * s / 100} strokeLinecap="round"
        transform={`rotate(-90 ${size/2} ${size/2})`}/>}
      <text x="50%" y="52%" textAnchor="middle" fontSize={size/3.4} fontWeight="800" fill="var(--ink)">{s == null ? '—' : s}</text>
    </svg>
    {label && <div style={{fontSize:13,fontWeight:700,color:'var(--ink2)'}}>{label}</div>}
  </div>;
}
export function Empty({ title, hint, action }) {
  return <div className="card fade" style={{padding:40,textAlign:'center'}}>
    <div style={{display:'grid',placeItems:'center',color:'var(--faint)'}}><Inbox size={36} /></div>
    <h3 style={{fontWeight:600,fontSize:17,margin:'8px 0 4px'}}>{title}</h3>
    <p style={{color:'var(--muted)',fontSize:14}}>{hint}</p>{action && <div style={{marginTop:16}}>{action}</div>}
  </div>;
}
export function Loading({ text = 'Loading…', variant = 'brand' }) {
  if (variant === 'progress') {
    return (
      <div role="status" aria-busy="true" style={{ padding: '18px 4px' }}>
        <p style={{ fontSize: 14, fontWeight: 600, color: 'var(--ink2)', marginBottom: 10 }}>{text}</p>
        <div className="progress-track"><div className="progress-bar" /></div>
      </div>
    );
  }
  // Minimal branded loader for reload / auth-restore: logo mark, name,
  // slim indeterminate progress bar, muted status text. No skeleton
  // blocks, no shimmer, no spinner ring.
  return (
    <div role="status" aria-busy="true" aria-label={text}
      style={{ minHeight: '100dvh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14, padding: 24, background: 'var(--bg)', textAlign: 'center' }}>
      <div className="loader-topbar"><div className="loader-topbar-fill" /></div>
      <div style={{ width: 52, height: 52, borderRadius: 14, background: '#2563eb', display: 'grid', placeItems: 'center', color: '#fff', boxShadow: '0 8px 20px rgba(37,99,235,.28)' }}>
        <MapPin size={26} />
      </div>
      <div>
        <p style={{ fontSize: 19, fontWeight: 800, color: 'var(--ink)', letterSpacing: '-0.01em' }}>Local SEO Toolkit</p>
        <p style={{ fontSize: 12.5, color: 'var(--faint)', marginTop: 2 }}>Rank locally. Grow faster.</p>
      </div>
      <div className="progress-track" style={{ width: 190, maxWidth: '70vw', marginTop: 6 }}>
        <div className="progress-bar" />
      </div>
      <p style={{ fontSize: 13.5, color: 'var(--muted)' }}>{text}</p>
    </div>
  );
}
export function ModeBadge() {
  return isSupabaseConfigured
    ? <span className="badge b-pass" title="Accounts and data are stored in Supabase and sync across devices.">Cloud Mode · Supabase connected</span>
    : <span className="badge b-warn" title="Data is stored in this browser only. Add Supabase env vars for cloud storage.">Local Mode · data in this browser</span>;
}
export function IssueList({ issues }) {
  const [filter, setFilter] = useState('all');
  const counts = { critical:0, warning:0, passed:0, 'not-tested':0 };
  (issues||[]).forEach(i => counts[i.priority] = (counts[i.priority]||0)+1);
  const shown = (issues||[]).filter(i => filter==='all' || i.priority===filter);
  return <div>
    <div style={{display:'flex',gap:8,flexWrap:'wrap',marginBottom:14}}>
      {[['all',`All (${(issues||[]).length})`],['critical',`Critical (${counts.critical})`],['warning',`Warnings (${counts.warning})`],['not-tested',`Not tested (${counts['not-tested']})`],['passed',`Passed (${counts.passed})`]].map(([k,l]) =>
        <button key={k} onClick={()=>setFilter(k)} className={filter===k?'btn':'btn-ghost'} style={{padding:'7px 14px'}}>{l}</button>)}
    </div>
    {shown.length===0 && <Empty title="No issues in this category" hint="Nothing to show for this filter."/>}
    <div style={{display:'flex',flexDirection:'column',gap:10}}>
      {shown.map((i,idx) => <div key={idx} className="card" style={{padding:16}}>
        <div style={{display:'flex',gap:10,alignItems:'center',flexWrap:'wrap'}}>
          <span className={'badge '+(i.priority==='critical'?'b-crit':i.priority==='warning'?'b-warn':i.priority==='not-tested'?'b-gray':'b-pass')}>{i.priority==='not-tested'?'NOT TESTED':i.priority.toUpperCase()}</span>
          <strong style={{fontSize:15}}>{resolveDisplayTitle(i)}</strong>
          {i.category && <span className="badge b-info">{i.category}</span>}
          {i.count != null && <span className="badge b-gray">{i.count} affected</span>}
        </div>
        {i.url && <div style={{fontSize:13,color:'#2563eb',wordBreak:'break-all',marginTop:6}}>{i.url}</div>}
        {i.explanation && <p style={{fontSize:14,marginTop:8}}>{i.explanation}</p>}
        {i.why && <p style={{fontSize:13.5,color:'var(--muted)',marginTop:4}}><b>Why it matters:</b> {i.why}</p>}
        {i.solution && <p style={{fontSize:13.5,color:'#166534',marginTop:4}}><b>Fix:</b> {i.solution}</p>}
        {i.example && <p style={{fontSize:12.5,color:'var(--muted)',marginTop:4,wordBreak:'break-all'}}><b>Example:</b> {i.example}</p>}
      </div>)}
    </div>
  </div>;
}
export function BarChart({ data, height = 160 }) {
  if (!data || !data.length) return <Empty title="No audit data yet" hint="Run your first audit to see score history here."/>;
  const max = 100;
  return <div style={{display:'flex',alignItems:'flex-end',gap:8,height,padding:'10px 4px 0'}}>
    {data.map((d,i) => <div key={i} style={{flex:1,textAlign:'center',minWidth:26}}>
      <div style={{fontSize:11,fontWeight:600,color:'var(--ink)'}}>{Math.round(d.value)}</div>
      <div title={d.label} style={{height:Math.max(4,(height-44)*d.value/max),background:'#2563eb',borderRadius:'6px 6px 0 0',margin:'4px auto 0',maxWidth:44}}/>
      <div style={{fontSize:10,color:'var(--muted)',marginTop:5,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{d.label}</div>
    </div>)}
  </div>;
}

// In-app confirmation dialog (native confirm() is unreliable/blocked in
// some browser contexts, which silently cancelled deletes).
// state: { title, message, confirmLabel, onConfirm } | null
export function ConfirmDialog({ state, onClose }) {
  useEffect(() => {
    if (!state) return;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [state, onClose]);
  if (!state) return null;
  return (
    <div role="dialog" aria-modal="true" aria-label={state.title}
      style={{position:'fixed',inset:0,zIndex:100,background:'rgba(17,24,39,.55)',display:'grid',placeItems:'center',padding:16}}
      onClick={onClose}>
      <div className="card fade" style={{maxWidth:420,width:'100%',padding:24}} onClick={(e) => e.stopPropagation()}>
        <div style={{display:'flex',alignItems:'flex-start',gap:12}}>
          <span style={{display:'grid',placeItems:'center',width:40,height:40,borderRadius:10,background:'#fef2f2',color:'#dc2626',flexShrink:0}}><Trash2 size={20} /></span>
          <div style={{flex:1}}>
            <h3 style={{fontWeight:700,fontSize:16,margin:'2px 0 6px'}}>{state.title}</h3>
            <p style={{fontSize:14,color:'var(--muted)',lineHeight:1.5}}>{state.message}</p>
          </div>
          <button className="btn-ghost" style={{padding:'6px 8px'}} onClick={onClose} aria-label="Cancel"><X size={16} /></button>
        </div>
        <div style={{display:'flex',gap:10,justifyContent:'flex-end',marginTop:20}}>
          <button className="btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn-danger" autoFocus
            onClick={() => { const fn = state.onConfirm; onClose(); fn && fn(); }}>
            {state.confirmLabel || 'Delete'}</button>
        </div>
      </div>
    </div>
  );
}
