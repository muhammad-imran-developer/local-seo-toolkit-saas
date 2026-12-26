'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import Shell from '@/components/Shell';
import { BookMarked, Link2, Plus, Search, Trash2, Pencil, ExternalLink, AlertTriangle, Info } from 'lucide-react';
import { useAuth, toast, Empty, Loading, ConfirmDialog } from '@/components/ui';
import { list, add, update, uid, logActivity } from '@/lib/store';
import {
  TRACKER_STATUSES, NAP_STATES, OFFPAGE_CATEGORIES,
  CITATIONS_TRACKER_TYPE, OFFPAGE_TRACKER_TYPE,
  validateTrackerEntry, newCitationEntry, newOffpageEntry,
  addEntry, updateEntry, removeEntry, hasSite,
  trackerProgress, offpageSummary, findTrackerRow,
} from '@/lib/trackers.mjs';
import citationsData from '@/lib/data/citations.json';
import offpageData from '@/lib/data/offpage.json';

const PAGE_SIZE = 50;
const statusBadge = (s) => s === 'Live' ? 'b-pass' : s === 'Submitted' ? 'b-info'
  : s === 'Rejected' ? 'b-crit' : s === 'Needs Attention' ? 'b-warn' : 'b-gray';

function ReachBadge({ site }) {
  if (site.reachability === 'unreachable') {
    return <span className="badge b-crit" title={site.reachabilityNote || ''}>
      <AlertTriangle size={12} style={{ marginRight: 4 }} />Unverified/dead — not recommended</span>;
  }
  if (site.reachability === 'reachable') return <span className="badge b-pass" title={site.reachabilityNote || ''}>Reachable</span>;
  return <span className="badge b-warn" title={site.reachabilityNote || ''}>Reachability unverified</span>;
}

export default function CitationsPage() {
  const user = useAuth();
  const [tab, setTab] = useState('citations');
  const [clients, setClients] = useState([]);
  const [projects, setProjects] = useState([]);
  const [rows, setRows] = useState([]);
  const [clientId, setClientId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [confirmState, setConfirmState] = useState(null);
  // directory filters
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [valueFilter, setValueFilter] = useState('');
  const [daMin, setDaMin] = useState('');
  const [reachFilter, setReachFilter] = useState('');
  const [showCount, setShowCount] = useState(PAGE_SIZE);
  const [categoryFilter, setCategoryFilter] = useState('');
  // entry editing
  const [editId, setEditId] = useState('');
  const [editForm, setEditForm] = useState({});
  const [customForm, setCustomForm] = useState({ siteName: '', targetUrl: '', category: OFFPAGE_CATEGORIES[0], da: '', anchorText: '', status: 'Not Started', submissionDate: '', liveUrl: '', notes: '' });

  const refresh = () => {
    if (!user) return;
    setClients(list('clients', user.id));
    setProjects(list('projects', user.id));
    setRows(list('businessProfiles', user.id));
  };
  useEffect(refresh, [user]);
  useEffect(() => {
    if (!user) return;
    const q = new URLSearchParams(window.location.search);
    if (q.get('tab') === 'offpage') setTab('offpage');
    if (q.get('client')) setClientId(q.get('client'));
    if (q.get('project')) setProjectId(q.get('project'));
  }, [user]);

  const clientProjects = useMemo(
    () => projects.filter((p) => !clientId || p.clientId === clientId), [projects, clientId]);
  const trackerType = tab === 'citations' ? CITATIONS_TRACKER_TYPE : OFFPAGE_TRACKER_TYPE;
  const row = findTrackerRow(rows, trackerType, clientId, projectId);
  const entries = row?.entries || [];
  const progress = trackerProgress(entries);
  const summary = useMemo(() => offpageSummary(tab === 'offpage' ? entries : []), [tab, entries]);

  const directory = useMemo(() => citationsData.sites.filter((s) => {
    if (search && !`${s.name} ${s.domain} ${s.notes}`.toLowerCase().includes(search.toLowerCase())) return false;
    if (typeFilter && s.type !== typeFilter) return false;
    if (valueFilter && s.value !== valueFilter) return false;
    if (daMin !== '' && (s.da == null || s.da < Number(daMin))) return false;
    if (reachFilter && s.reachability !== reachFilter) return false;
    return true;
  }), [search, typeFilter, valueFilter, daMin, reachFilter]);
  const types = useMemo(() => [...new Set(citationsData.sites.map((s) => s.type))], []);
  const values = ['Very High', 'High', 'Medium', 'Low'];

  if (!user) return <Loading text="Loading Citations & Off-Page…" />;

  const clientName = clients.find((c) => c.id === clientId)?.name || '';
  const projectName = projects.find((p) => p.id === projectId)?.name || '';

  function persist(nextEntries, actionLabel) {
    if (!clientId) { toast('Select a client first.', 'error'); return false; }
    const name = `${tab === 'citations' ? 'Citations' : 'Off-page'} tracker — ${clientName}${projectName ? ' · ' + projectName : ''}`;
    if (row) update('businessProfiles', row.id, { entries: nextEntries, name });
    else add('businessProfiles', { userId: user.id, type: trackerType, name, clientId, projectId, entries: nextEntries });
    if (actionLabel) logActivity(user.id, actionLabel);
    refresh();
    return true;
  }

  function addCitation(site) {
    if (hasSite(entries, site.id)) { toast('Already in this client tracker.', 'error'); return; }
    if (persist(addEntry(entries, newCitationEntry(site, uid())), `Added citation ${site.name} for ${clientName}`)) {
      toast(`${site.name} added to tracker.`);
    }
  }
  function addOffpage(seed, category) {
    if (hasSite(entries, seed.id)) { toast('Already in this client tracker.', 'error'); return; }
    if (persist(addEntry(entries, newOffpageEntry(seed, category, uid())), `Added off-page target ${seed.name} for ${clientName}`)) {
      toast(`${seed.name} added to tracker.`);
    }
  }
  function addCustom() {
    const { errors, entry } = validateTrackerEntry({ ...customForm, id: uid(), siteId: '', domain: '', reachability: 'unverified' }, 'offpage');
    if (errors.length) { toast(errors[0], 'error'); return; }
    if (persist(addEntry(entries, { ...entry, addedAt: new Date().toISOString() }), `Added custom off-page opportunity ${entry.siteName} for ${clientName}`)) {
      toast('Custom opportunity added.');
      setCustomForm({ siteName: '', targetUrl: '', category: OFFPAGE_CATEGORIES[0], da: '', anchorText: '', status: 'Not Started', submissionDate: '', liveUrl: '', notes: '' });
    }
  }
  function startEdit(e) { setEditId(e.id); setEditForm({ ...e }); }
  function saveEdit() {
    const { errors, entry } = validateTrackerEntry(editForm, tab === 'citations' ? 'citations' : 'offpage');
    if (errors.length) { toast(errors[0], 'error'); return; }
    if (persist(updateEntry(entries, editId, entry))) { toast('Entry updated.'); setEditId(''); }
  }
  function deleteEntry(e) {
    setConfirmState({
      title: `Remove "${e.siteName}" from tracker?`,
      message: 'This removes the tracking entry for this client. The directory listing itself is not deleted.',
      confirmLabel: 'Remove entry',
      onConfirm: () => { persist(removeEntry(entries, e.id)); toast('Entry removed.'); },
    });
  }

  const field = (form, setForm, key, label, ph, type = 'text') => (
    <div><label className="lbl">{label}</label>
      <input className="inp" type={type} value={form[key] ?? ''} placeholder={ph}
        onChange={(ev) => setForm((f) => ({ ...f, [key]: ev.target.value }))} /></div>
  );
  const selectField = (form, setForm, key, label, options) => (
    <div><label className="lbl">{label}</label>
      <select className="inp" value={form[key] ?? options[0]}
        onChange={(ev) => setForm((f) => ({ ...f, [key]: ev.target.value }))}>
        {options.map((o) => <option key={o}>{o}</option>)}
      </select></div>
  );

  const entryEditor = (e) => (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))', gap: 12, marginTop: 12 }}>
      {selectField(editForm, setEditForm, 'status', 'Status', TRACKER_STATUSES)}
      {field(editForm, setEditForm, 'submissionDate', 'Submission date', '', 'date')}
      {field(editForm, setEditForm, 'liveUrl', 'Live URL', 'https://…')}
      {tab === 'citations'
        ? selectField(editForm, setEditForm, 'napConsistency', 'NAP consistency', NAP_STATES)
        : <>
            {selectField(editForm, setEditForm, 'category', 'Category', OFFPAGE_CATEGORIES)}
            {field(editForm, setEditForm, 'targetUrl', 'Target URL / site', 'https://…')}
            {field(editForm, setEditForm, 'anchorText', 'Anchor text', 'e.g. Austin plumber')}
            {field(editForm, setEditForm, 'da', 'DA (manual, unverified)', '0–100', 'number')}
          </>}
      {field(editForm, setEditForm, 'notes', 'Notes', 'Anything to remember')}
      <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
        <button className="btn" onClick={saveEdit}>Save</button>
        <button className="btn-ghost" onClick={() => setEditId('')}>Cancel</button>
      </div>
    </div>
  );

  const entriesList = (
    <div className="card fade" style={{ padding: 22, marginBottom: 18 }}>
      <h2 style={{ fontWeight: 600, fontSize: 16, marginBottom: 6 }}>
        {tab === 'citations' ? 'Citation tracker' : 'Off-page tracker'}
        {clientName ? ` — ${clientName}${projectName ? ' · ' + projectName : ''}` : ''}
      </h2>
      {!clientId
        ? <p style={{ color: 'var(--muted)', fontSize: 14 }}>Select a client above to see and manage their tracker.</p>
        : entries.length === 0
          ? <Empty title="No entries yet" hint={tab === 'citations' ? 'Add sites from the directory below.' : 'Add opportunities from the list below, or add a custom one.'} />
          : entries.map((e) => (
            <div key={e.id} style={{ padding: '12px 0', borderTop: '1px solid var(--border-soft)' }}>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <div style={{ flex: 1, minWidth: 220 }}>
                  <div style={{ fontWeight: 600 }}>{e.siteName}{' '}
                    <span className={`badge ${statusBadge(e.status)}`}>{e.status}</span>{' '}
                    {e.reachability === 'unreachable' && <ReachBadge site={e} />}
                  </div>
                  <div style={{ fontSize: 13, color: 'var(--muted)' }}>
                    {tab === 'citations'
                      ? [e.type, e.da != null ? `DA ${e.da} (as listed, unverified)` : 'DA not listed', e.value, `NAP: ${e.napConsistency || 'Not checked'}`].filter(Boolean).join(' · ')
                      : [e.category, e.da != null ? `DA ${e.da} (manual, unverified)` : 'DA not set', e.anchorText && `Anchor: ${e.anchorText}`].filter(Boolean).join(' · ')}
                    {e.submissionDate ? ` · Submitted ${e.submissionDate}` : ''}
                  </div>
                  {e.liveUrl && <div style={{ fontSize: 13 }}><a href={e.liveUrl} target="_blank" rel="noreferrer" style={{ color: '#2563eb' }}>Live listing <ExternalLink size={12} style={{ display: 'inline', verticalAlign: '-1px' }} /></a></div>}
                  {e.notes && <div style={{ fontSize: 13, color: 'var(--muted)' }}>{e.notes}</div>}
                </div>
                <button className="btn-ghost" style={{ padding: '6px 12px' }} onClick={() => startEdit(e)}><Pencil size={14} style={{ display: 'inline', verticalAlign: '-2px' }} /> Edit</button>
                <button className="btn-danger" onClick={() => deleteEntry(e)}><Trash2 size={14} style={{ display: 'inline', verticalAlign: '-2px' }} /> Delete</button>
              </div>
              {editId === e.id && entryEditor(e)}
            </div>
          ))}
    </div>
  );

  const progressCards = clientId && (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 14, marginBottom: 18 }}>
      {[
        ['Tracked', progress.total], ['Live', progress.live],
        ['Submitted', progress.submitted], ['Live %', `${progress.livePct}%`],
        ['Needs Attention', progress.byStatus['Needs Attention']],
      ].map(([label, v]) => (
        <div key={label} className="card fade" style={{ padding: 16, textAlign: 'center' }}>
          <div style={{ fontSize: 24, fontWeight: 800 }}>{v}</div>
          <div style={{ fontSize: 13, color: 'var(--muted)' }}>{label}</div>
        </div>
      ))}
    </div>
  );

  const citationsTab = (
    <>
      {entriesList}
      <div className="card fade" style={{ padding: 22 }}>
        <h2 style={{ fontWeight: 600, fontSize: 16, marginBottom: 4 }}>Citation directory ({directory.length} of {citationsData.sites.length})</h2>
        <p style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 14 }}>
          DA as listed in source sheet — unverified. Reachability checked {citationsData.meta.reachability.checkedAt} (DNS + HEAD):
          {' '}{citationsData.meta.reachability.reachable} reachable, {citationsData.meta.reachability.unreachable} unreachable,
          {' '}{citationsData.meta.reachability.unverified} unverified. Unreachable sites are flagged, never silently removed.
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(170px,1fr))', gap: 12, marginBottom: 14 }}>
          <div><label className="lbl"><Search size={14} style={{ display: 'inline', verticalAlign: '-2px' }} /> Search</label>
            <input className="inp" placeholder="Name, domain or notes…" value={search}
              onChange={(e) => { setSearch(e.target.value); setShowCount(PAGE_SIZE); }} /></div>
          <div><label className="lbl">Type</label>
            <select className="inp" value={typeFilter} onChange={(e) => { setTypeFilter(e.target.value); setShowCount(PAGE_SIZE); }}>
              <option value="">All types</option>{types.map((t) => <option key={t}>{t}</option>)}
            </select></div>
          <div><label className="lbl">Citation value</label>
            <select className="inp" value={valueFilter} onChange={(e) => { setValueFilter(e.target.value); setShowCount(PAGE_SIZE); }}>
              <option value="">All values</option>{values.map((v) => <option key={v}>{v}</option>)}
            </select></div>
          <div><label className="lbl">Min DA (as listed)</label>
            <input className="inp" type="number" min="0" max="100" placeholder="e.g. 50" value={daMin}
              onChange={(e) => { setDaMin(e.target.value); setShowCount(PAGE_SIZE); }} /></div>
          <div><label className="lbl">Reachability</label>
            <select className="inp" value={reachFilter} onChange={(e) => { setReachFilter(e.target.value); setShowCount(PAGE_SIZE); }}>
              <option value="">All</option>
              <option value="reachable">Reachable</option>
              <option value="unreachable">Unverified/dead — not recommended</option>
              <option value="unverified">Reachability unverified</option>
            </select></div>
        </div>
        {directory.length === 0
          ? <Empty title="No sites match" hint="Try clearing a filter." />
          : directory.slice(0, showCount).map((s) => (
            <div key={s.id} style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', padding: '10px 0', borderTop: '1px solid var(--border-soft)' }}>
              <div style={{ flex: 1, minWidth: 240 }}>
                <div style={{ fontWeight: 600 }}>{s.name} <ReachBadge site={s} /></div>
                <div style={{ fontSize: 13, color: 'var(--muted)' }}>
                  {[s.type, s.da != null ? `DA ${s.da}` : (s.daRaw ? `DA ${s.daRaw}` : 'DA not listed'),
                    s.value || 'Value not listed', s.notes].filter(Boolean).join(' · ')}
                </div>
                {s.submissionUrl
                  ? <div style={{ fontSize: 13 }}><a href={s.submissionUrl} target="_blank" rel="noreferrer" style={{ color: '#2563eb' }}>Submission page <ExternalLink size={12} style={{ display: 'inline', verticalAlign: '-1px' }} /></a></div>
                  : s.submissionNote && <div style={{ fontSize: 13, color: 'var(--muted)' }}>{s.submissionNote}</div>}
              </div>
              <button className="btn" disabled={!clientId || hasSite(entries, s.id)} onClick={() => addCitation(s)}>
                <Plus size={14} style={{ display: 'inline', verticalAlign: '-2px' }} /> {hasSite(entries, s.id) ? 'In tracker' : 'Add to tracker'}
              </button>
            </div>
          ))}
        {directory.length > showCount && (
          <div style={{ textAlign: 'center', marginTop: 14 }}>
            <button className="btn-ghost" onClick={() => setShowCount((c) => c + PAGE_SIZE)}>
              Show more ({directory.length - showCount} remaining)
            </button>
          </div>
        )}
      </div>
    </>
  );

  const offpageTab = (
    <>
      {clientId && entries.length > 0 && (
        <div className="card fade" style={{ padding: 22, marginBottom: 18 }}>
          <h2 style={{ fontWeight: 600, fontSize: 16, marginBottom: 10 }}>Summary by category</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 10 }}>
            {OFFPAGE_CATEGORIES.filter((c) => summary.byCategory[c].total > 0).map((c) => (
              <div key={c} style={{ fontSize: 14 }}>
                <strong>{c}</strong>: {summary.byCategory[c].live} live · {summary.byCategory[c].submitted} submitted · {summary.byCategory[c].total} total
              </div>
            ))}
          </div>
          <div style={{ fontSize: 14, marginTop: 10, color: 'var(--muted)' }}>
            By status: {TRACKER_STATUSES.map((s) => `${s} ${progress.byStatus[s]}`).join(' · ')}
          </div>
        </div>
      )}
      {entriesList}
      <div className="card fade" style={{ padding: 22, marginBottom: 18 }}>
        <h2 style={{ fontWeight: 600, fontSize: 16, marginBottom: 14 }}>Add custom opportunity</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(190px,1fr))', gap: 12 }}>
          {field(customForm, setCustomForm, 'siteName', 'Site / opportunity *', 'e.g. Local chamber blog')}
          {field(customForm, setCustomForm, 'targetUrl', 'Target URL / site', 'https://…')}
          {selectField(customForm, setCustomForm, 'category', 'Category', OFFPAGE_CATEGORIES)}
          {field(customForm, setCustomForm, 'da', 'DA (manual, unverified)', '0–100', 'number')}
          {field(customForm, setCustomForm, 'anchorText', 'Anchor text', 'e.g. Austin plumber')}
          {selectField(customForm, setCustomForm, 'status', 'Status', TRACKER_STATUSES)}
          {field(customForm, setCustomForm, 'submissionDate', 'Date', '', 'date')}
          {field(customForm, setCustomForm, 'liveUrl', 'Live URL', 'https://…')}
          {field(customForm, setCustomForm, 'notes', 'Notes', 'Anything to remember')}
        </div>
        <div style={{ marginTop: 14 }}>
          <button className="btn" disabled={!clientId} onClick={addCustom}>
            <Plus size={14} style={{ display: 'inline', verticalAlign: '-2px' }} /> Add opportunity
          </button>
          {!clientId && <span style={{ fontSize: 13, color: 'var(--muted)', marginLeft: 10 }}>Select a client first.</span>}
        </div>
      </div>
      <div className="card fade" style={{ padding: 22 }}>
        <h2 style={{ fontWeight: 600, fontSize: 16, marginBottom: 4 }}>Off-page opportunities from strategy sheet</h2>
        <p style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 14 }}>
          DA as listed in source sheet — unverified. Reachability checked {offpageData.meta.reachability.checkedAt} (DNS + HEAD):
          {' '}{offpageData.meta.reachability.reachable} reachable, {offpageData.meta.reachability.unreachable} unreachable,
          {' '}{offpageData.meta.reachability.unverified} unverified. Known discontinued platforms are flagged not recommended.
          Some listed URLs are example links from the source sheet — replace with your own target after adding.
        </p>
        <div style={{ marginBottom: 14, maxWidth: 320 }}>
          <label className="lbl">Category</label>
          <select className="inp" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
            <option value="">All categories</option>
            {OFFPAGE_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </div>
        {offpageData.categories.filter((c) => !categoryFilter || c.name === categoryFilter).map((cat) => (
          <div key={cat.name} style={{ marginBottom: 18 }}>
            <h3 style={{ fontWeight: 600, fontSize: 15 }}>{cat.name} ({cat.sites.length})</h3>
            {cat.guidance && <p style={{ fontSize: 13, color: 'var(--muted)', margin: '4px 0 8px' }}>Sheet guidance: {cat.guidance}</p>}
            {cat.sites.length === 0 && <p style={{ fontSize: 13, color: 'var(--muted)' }}>No sites listed in the sheet for this category — add custom opportunities above.</p>}
            {cat.sites.map((s) => (
              <div key={s.id} style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', padding: '8px 0', borderTop: '1px solid var(--border-soft)' }}>
                <div style={{ flex: 1, minWidth: 240 }}>
                  <div style={{ fontWeight: 600 }}>{s.name} <ReachBadge site={s} /></div>
                  <div style={{ fontSize: 13, color: 'var(--muted)', wordBreak: 'break-all' }}>
                    {s.da != null ? `DA ${s.da} · ` : 'DA not listed · '}
                    <a href={s.url} target="_blank" rel="noreferrer" style={{ color: '#2563eb' }}>{s.url}</a>
                  </div>
                  {s.knownDead && <div style={{ fontSize: 13, color: '#991b1b' }}>{s.reachabilityNote}</div>}
                </div>
                <button className="btn" disabled={!clientId || hasSite(entries, s.id)} onClick={() => addOffpage(s, cat.name)}>
                  <Plus size={14} style={{ display: 'inline', verticalAlign: '-2px' }} /> {hasSite(entries, s.id) ? 'In tracker' : 'Add to tracker'}
                </button>
              </div>
            ))}
          </div>
        ))}
      </div>
    </>
  );

  return (
    <Shell user={user} title="Citations & Off-Page">
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 6 }}>
        <BookMarked size={22} style={{ color: '#2563eb' }} />
        <h1 style={{ fontWeight: 700, fontSize: 22 }}>Citations &amp; Off-Page Trackers</h1>
      </div>
      <div className="card fade" style={{ padding: 14, marginBottom: 18, display: 'flex', gap: 10, alignItems: 'flex-start' }}>
        <Info size={18} style={{ color: '#2563eb', flexShrink: 0, marginTop: 2 }} />
        <p style={{ fontSize: 14, color: 'var(--muted)' }}>
          Tracking only — this tool does <strong>not</strong> submit citations or build links automatically.
          You submit on each site yourself, then record status, date, live URL and NAP consistency here.
          DA values are as listed in the source sheets (or entered manually) and are unverified.
        </p>
      </div>

      {clients.length === 0 ? (
        <Empty title="No clients yet" hint="Add a client first, then track their citations and off-page work here."
          action={<Link href="/dashboard/projects" className="btn">Go to Clients &amp; Projects</Link>} />
      ) : (
        <>
          <div className="card fade" style={{ padding: 18, marginBottom: 18, display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(220px,1fr))', gap: 12 }}>
            <div><label className="lbl">Client</label>
              <select className="inp" value={clientId}
                onChange={(e) => { setClientId(e.target.value); setProjectId(''); setEditId(''); }}>
                <option value="">Select a client…</option>
                {clients.map((c) => <option key={c.id} value={c.id}>{c.name}{c.company ? ` (${c.company})` : ''}</option>)}
              </select></div>
            <div><label className="lbl">Project (optional)</label>
              <select className="inp" value={projectId} onChange={(e) => { setProjectId(e.target.value); setEditId(''); }}>
                <option value="">All / client-level tracker</option>
                {clientProjects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select></div>
          </div>

          <div style={{ display: 'flex', gap: 8, marginBottom: 18 }}>
            <button className={tab === 'citations' ? 'btn' : 'btn-ghost'} onClick={() => { setTab('citations'); setEditId(''); }}>
              <BookMarked size={15} style={{ display: 'inline', verticalAlign: '-2px' }} /> Citations
            </button>
            <button className={tab === 'offpage' ? 'btn' : 'btn-ghost'} onClick={() => { setTab('offpage'); setEditId(''); }}>
              <Link2 size={15} style={{ display: 'inline', verticalAlign: '-2px' }} /> Off-Page
            </button>
          </div>

          {progressCards}
          {tab === 'citations' ? citationsTab : offpageTab}
        </>
      )}
      <ConfirmDialog state={confirmState} onClose={() => setConfirmState(null)} />
    </Shell>
  );
}
