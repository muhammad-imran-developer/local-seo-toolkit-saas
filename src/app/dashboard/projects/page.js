'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import Shell from '@/components/Shell';
import { Globe } from 'lucide-react';
import { useAuth, toast, Empty, Loading, ConfirmDialog } from '@/components/ui';
import { resolveDisplayTitle } from '@/lib/seo/issue-labels.mjs';
import { auditScore } from '@/lib/report-scores.mjs';
import { list, add, update, remove, logActivity } from '@/lib/store';

const auditUrl = (a) => a.url || a.report?.url || a.websiteUrl || '—';
const auditIssues = (a) => a.issues || a.report?.issues || [];
const STATUSES = ['Pending', 'In Progress', 'Fixed'];

export default function ProjectsPage() {
  const user = useAuth();
  const [clients, setClients] = useState([]);
  const [projects, setProjects] = useState([]);
  const [websites, setWebsites] = useState([]);
  const [audits, setAudits] = useState([]);
  const [clientForm, setClientForm] = useState({ name: '', company: '', email: '', phone: '', website: '', address: '', city: '', notes: '' });
  const [clientSearch, setClientSearch] = useState('');
  const [selectedClient, setSelectedClient] = useState('');
  const [editClient, setEditClient] = useState(null);
  const [projectForm, setProjectForm] = useState({ name: '', clientId: '', websiteUrl: '', status: 'Active' });
  const [editProject, setEditProject] = useState(null);
  const [siteProject, setSiteProject] = useState('');
  const [siteForm, setSiteForm] = useState({ name: '', url: '' });
  const [confirmState, setConfirmState] = useState(null);

  const refresh = () => {
    if (!user) return;
    setClients(list('clients', user.id)); setProjects(list('projects', user.id));
    setWebsites(list('websites', user.id)); setAudits(list('audits', user.id));
  };
  useEffect(refresh, [user]);
  if (!user) return <Loading />;

  const saveClient = () => {
    if (!clientForm.name.trim()) return toast('Client name is required.', 'error');
    if (editClient) { update('clients', editClient, clientForm); toast('Client updated.'); }
    else { add('clients', { userId: user.id, ...clientForm }); logActivity(user.id, `Added client ${clientForm.name}`); toast('Client added.'); }
    setClientForm({ name: '', company: '', email: '', phone: '', website: '', address: '', city: '', notes: '' }); setEditClient(null); refresh();
  };
  const deleteClient = (c) => setConfirmState({
    title: `Delete client "${c.name}"?`,
    message: 'Their projects stay but become unassigned. This cannot be undone.',
    confirmLabel: 'Delete client',
    onConfirm: () => {
      projects.filter(p => p.clientId === c.id).forEach(p => update('projects', p.id, { clientId: '' }));
      remove('clients', c.id); refresh(); toast('Client deleted.');
    },
  });
  const saveProject = () => {
    if (!projectForm.name.trim()) return toast('Project name is required.', 'error');
    if (editProject) {
      const old = projects.find(p => p.id === editProject);
      update('projects', editProject, projectForm);
      if (old && old.name !== projectForm.name)
        websites.filter(w => w.projectId === editProject && w.name === old.name)
          .forEach(w => update('websites', w.id, { name: projectForm.name }));
      toast('Project updated.');
    }
    else {
      const p = add('projects', { userId: user.id, ...projectForm });
      if (projectForm.websiteUrl.trim())
        add('websites', { userId: user.id, projectId: p.id, name: projectForm.name, url: projectForm.websiteUrl.trim() });
      logActivity(user.id, `Added project ${projectForm.name}`); toast('Project added.');
    }
    setProjectForm({ name: '', clientId: '', websiteUrl: '', status: 'Active' }); setEditProject(null); refresh();
  };
  const deleteProject = (p) => setConfirmState({
    title: `Delete project "${p.name}"?`,
    message: 'The project and its website entries will be deleted from your account and the cloud. Audits are kept. This cannot be undone.',
    confirmLabel: 'Delete project',
    onConfirm: () => {
      websites.filter(w => w.projectId === p.id).forEach(w => remove('websites', w.id));
      remove('projects', p.id); refresh(); toast('Project deleted.');
    },
  });
  const addWebsite = () => {
    const pid = siteProject || projects[0]?.id;
    if (!pid) return toast('Create a project first.', 'error');
    if (!siteForm.url.trim()) return toast('Website URL is required.', 'error');
    add('websites', { userId: user.id, projectId: pid, name: siteForm.name || siteForm.url, url: siteForm.url.trim() });
    setSiteForm({ name: '', url: '' }); refresh(); toast('Website added to project.');
  };
  const setIssueStatus = (audit, key, status) => {
    update('audits', audit.id, { issueStatus: { ...(audit.issueStatus || {}), [key]: status } });
    refresh(); toast(`Issue marked ${status}.`);
  };

  const clientName = (id) => clients.find(c => c.id === id)?.name || 'Unassigned';
  const grouped = (() => {
    const groups = new Map();
    audits.forEach(a => {
      let label = 'Unassigned audits';
      const proj = projects.find(p => p.id === a.projectId) ||
        projects.find(p => websites.some(w => w.projectId === p.id && w.url && auditUrl(a).includes(w.url.replace(/^https?:\/\//, '').replace(/\/$/, ''))));
      const client = clients.find(c => c.id === (a.clientId || proj?.clientId));
      if (client || proj) label = `${client ? client.name : 'No client'}${proj ? ' · ' + proj.name : ''}`;
      if (!groups.has(label)) groups.set(label, []);
      groups.get(label).push(a);
    });
    return [...groups.entries()];
  })();

  const tracked = audits.flatMap(a => auditIssues(a)
    .filter(i => i.priority === 'critical' || i.priority === 'warning')
    .map((issue, idx) => ({ audit: a, issue, key: issue.id || `${issue.name || 'issue'}-${idx}` })));
  const statusCounts = STATUSES.map(s => [s, tracked.filter(t => (t.audit.issueStatus?.[t.key] || 'Pending') === s).length]);

  const input = (form, setForm, key, label, ph, type = 'text') => (
    <div><label className="lbl">{label}</label>
      <input className="inp" type={type} value={form[key]} placeholder={ph}
        onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))} /></div>
  );

  return (
    <Shell user={user} title="Clients & Projects">
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(330px,1fr))', gap: 18, alignItems: 'start', marginBottom: 22 }}>
        <div className="card fade" style={{ padding: 22 }}>
          <h2 style={{ fontWeight: 600, fontSize: 16, marginBottom: 14 }}>{editClient ? 'Edit client' : 'Add client'}</h2>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            {input(clientForm, setClientForm, 'name', 'Name *', 'Contact name')}
            {input(clientForm, setClientForm, 'company', 'Company', 'Business name')}
            {input(clientForm, setClientForm, 'email', 'Email', 'client@example.com', 'email')}
            {input(clientForm, setClientForm, 'phone', 'Phone', '+1 555 000 1234')}
            {input(clientForm, setClientForm, 'website', 'Website', 'https://example.com')}
            {input(clientForm, setClientForm, 'address', 'Address', 'Street address')}
            {input(clientForm, setClientForm, 'city', 'City', 'Austin')}
            {input(clientForm, setClientForm, 'notes', 'Notes', 'Anything to remember')}
          </div>
          <div style={{ display: 'flex', gap: 10, marginTop: 14 }}>
            <button className="btn" onClick={saveClient}>{editClient ? 'Save changes' : 'Add client'}</button>
            {editClient && <button className="btn-ghost" onClick={() => { setEditClient(null); setClientForm({ name: '', company: '', email: '', phone: '', website: '', address: '', city: '', notes: '' }); }}>Cancel</button>}
          </div>
          <div style={{ marginTop: 18 }}>
            {clients.length > 0 && (
              <input className="inp" style={{ marginBottom: 6 }} placeholder="Search clients by name, company, email, phone or city…"
                value={clientSearch} onChange={e => setClientSearch(e.target.value)} aria-label="Search clients" />
            )}
            {clients.length === 0 ? <Empty title="No clients yet" hint="Add your first client above." />
              : clients.filter(c => !clientSearch.trim() || [c.name, c.company, c.email, c.phone, c.city, c.website].join(' ').toLowerCase().includes(clientSearch.trim().toLowerCase())).length === 0
              ? <Empty title="No clients match your search" hint="Try a different name, company or city." />
              : clients.filter(c => !clientSearch.trim() || [c.name, c.company, c.email, c.phone, c.city, c.website].join(' ').toLowerCase().includes(clientSearch.trim().toLowerCase())).map(c => (
                <div key={c.id} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '10px 0', borderTop: '1px solid var(--border-soft)' }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 600 }}>{c.name}{c.company ? ` · ${c.company}` : ''}</div>
                    <div style={{ fontSize: 13, color: 'var(--muted)' }}>{[c.email, c.phone, c.website, c.address, c.city].filter(Boolean).join(' · ') || 'No contact details'}</div>
                    {c.notes && <div style={{ fontSize: 13, color: 'var(--muted)' }}>{c.notes}</div>}
                  </div>
                  <button className="btn-ghost" style={{ padding: '6px 12px' }}
                    onClick={() => setSelectedClient(selectedClient === c.id ? '' : c.id)}>{selectedClient === c.id ? 'Hide history' : 'History'}</button>
                  <Link className="btn-ghost" style={{ padding: '6px 12px' }}
                    href={`/dashboard/citations?client=${encodeURIComponent(c.id)}`}>Citations</Link>
                  <Link className="btn-ghost" style={{ padding: '6px 12px' }}
                    href={`/dashboard/citations?tab=offpage&client=${encodeURIComponent(c.id)}`}>Off-Page</Link>
                  <button className="btn-ghost" style={{ padding: '6px 12px' }}
                    onClick={() => { setEditClient(c.id); setClientForm({ name: c.name || '', company: c.company || '', email: c.email || '', phone: c.phone || '', website: c.website || '', address: c.address || '', city: c.city || '', notes: c.notes || '' }); }}>Edit</button>
                  <button className="btn-danger" onClick={() => deleteClient(c)}>Delete</button>
                </div>))}
          </div>
        </div>

        <div className="card fade" style={{ padding: 22 }}>
          <h2 style={{ fontWeight: 600, fontSize: 16, marginBottom: 14 }}>{editProject ? 'Edit project' : 'Add project'}</h2>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            {input(projectForm, setProjectForm, 'name', 'Project name *', 'e.g. Austin Plumbing SEO')}
            <div><label className="lbl">Client</label>
              <select className="inp" value={projectForm.clientId} onChange={e => setProjectForm(f => ({ ...f, clientId: e.target.value }))}>
                <option value="">No client</option>
                {clients.map(c => <option key={c.id} value={c.id}>{c.name}{c.company ? ` (${c.company})` : ''}</option>)}
              </select></div>
            {input(projectForm, setProjectForm, 'websiteUrl', 'Website URL', 'https://example.com')}
            <div><label className="lbl">Status</label>
              <select className="inp" value={projectForm.status} onChange={e => setProjectForm(f => ({ ...f, status: e.target.value }))}>
                {['Active', 'Paused', 'Completed'].map(s => <option key={s}>{s}</option>)}
              </select></div>
          </div>
          <div style={{ display: 'flex', gap: 10, marginTop: 14 }}>
            <button className="btn" onClick={saveProject}>{editProject ? 'Save changes' : 'Add project'}</button>
            {editProject && <button className="btn-ghost" onClick={() => { setEditProject(null); setProjectForm({ name: '', clientId: '', websiteUrl: '', status: 'Active' }); }}>Cancel</button>}
          </div>
          <div style={{ marginTop: 18 }}>
            {projects.length === 0 ? <Empty title="No projects yet" hint="Add a project to group websites and audits." />
              : projects.map(p => (
                <div key={p.id} style={{ padding: '12px 0', borderTop: '1px solid var(--border-soft)' }}>
                  <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 600 }}>{p.name} <span className={`badge ${p.status === 'Active' ? 'b-pass' : p.status === 'Paused' ? 'b-warn' : 'b-gray'}`}>{p.status}</span></div>
                      <div style={{ fontSize: 13, color: 'var(--muted)' }}>Client: {clientName(p.clientId)}{p.websiteUrl ? ` · ${p.websiteUrl}` : ''}</div>
                    </div>
                    {p.clientId && <Link className="btn-ghost" style={{ padding: '6px 12px' }}
                      href={`/dashboard/citations?client=${encodeURIComponent(p.clientId)}&project=${encodeURIComponent(p.id)}`}>Trackers</Link>}
                    <button className="btn-ghost" style={{ padding: '6px 12px' }}
                      onClick={() => { setEditProject(p.id); setProjectForm({ name: p.name || '', clientId: p.clientId || '', websiteUrl: p.websiteUrl || '', status: p.status || 'Active' }); }}>Edit</button>
                    <button className="btn-danger" onClick={() => deleteProject(p)}>Delete</button>
                  </div>
                  {websites.filter(w => w.projectId === p.id).map(w => (
                    <div key={w.id} style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 8, marginLeft: 14, fontSize: 14 }}>
                      <span style={{ flex: 1, wordBreak: 'break-all' }}><Globe size={15} style={{display:'inline',verticalAlign:'-2px',color:'#2563eb'}} /> {w.name && w.name !== w.url && w.name !== p.name ? `${w.name} — ` : ''}<span style={{ color: '#2563eb' }}>{w.url}</span></span>
                      <button className="btn-danger" style={{ padding: '4px 10px' }}
                        onClick={() => { remove('websites', w.id); refresh(); toast('Website removed.'); }}>Remove</button>
                    </div>))}
                </div>))}
          </div>
          <div style={{ borderTop: '1px solid var(--border)', marginTop: 16, paddingTop: 16 }}>
            <h3 style={{ fontWeight: 600, fontSize: 15, marginBottom: 10 }}>Add website to a project</h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(160px,1fr))', gap: 12 }}>
              <div><label className="lbl">Project</label>
                <select className="inp" value={siteProject || projects[0]?.id || ''} onChange={e => setSiteProject(e.target.value)}>
                  {projects.length === 0 && <option value="">No projects</option>}
                  {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select></div>
              {input(siteForm, setSiteForm, 'name', 'Label', 'Main site')}
              {input(siteForm, setSiteForm, 'url', 'URL *', 'https://example.com')}
            </div>
            <button className="btn-ghost" style={{ marginTop: 12 }} onClick={addWebsite}>Add website</button>
          </div>
        </div>
      </div>

      {selectedClient && (() => {
        const c = clients.find(x => x.id === selectedClient);
        if (!c) return null;
        const cProjects = projects.filter(p => p.clientId === c.id);
        const cWebsites = websites.filter(w => cProjects.some(p => p.id === w.projectId));
        const cAudits = audits.filter(a => a.clientId === c.id || cProjects.some(p => p.id === a.projectId));
        return (
          <div className="card" style={{ padding: 20, marginBottom: 20 }}>
            <h2 style={{ fontWeight: 600, fontSize: 17 }}>{c.name}{c.company ? ` · ${c.company}` : ''} — client history</h2>
            <p style={{ color: 'var(--muted)', fontSize: 13.5, margin: '5px 0 14px' }}>
              {cProjects.length} project(s) · {cWebsites.length} website(s) · {cAudits.length} audit(s)
              {[c.email, c.phone, c.website, c.address, c.city].filter(Boolean).length ? ' · ' + [c.email, c.phone, c.website, c.address, c.city].filter(Boolean).join(' · ') : ''}
            </p>
            {c.notes && <p style={{ fontSize: 14, marginBottom: 12 }}><strong>Notes:</strong> {c.notes}</p>}
            {cProjects.length > 0 && <p style={{ fontSize: 14, marginBottom: 8 }}><strong>Projects:</strong> {cProjects.map(p => p.name).join(', ')}</p>}
            {cWebsites.length > 0 && <p style={{ fontSize: 14, marginBottom: 12, wordBreak: 'break-all' }}><strong>Websites:</strong> {cWebsites.map(w => w.url).join(' · ')}</p>}
            {cAudits.length === 0
              ? <Empty title="No audits for this client yet" hint="Attach this client when running an audit and it will appear here." />
              : <div style={{ overflowX: 'auto' }}><table><thead><tr><th>Date</th><th>Website</th><th>Type</th><th>Score</th><th>Critical</th></tr></thead>
                  <tbody>{cAudits.map(a => (
                    <tr key={a.id}><td style={{ whiteSpace: 'nowrap', color: 'var(--muted)' }}>{a.createdAt ? new Date(a.createdAt).toLocaleString() : '—'}</td>
                      <td style={{ fontWeight: 600, wordBreak: 'break-all' }}>{auditUrl(a)}</td>
                      <td><span className="badge b-info">{a.type || 'website'}</span></td>
                      <td>{auditScore(a) != null ? Math.round(auditScore(a)) + '/100' : '—'}</td>
                      <td>{auditIssues(a).filter(i => i.priority === 'critical').length}</td></tr>))}
                  </tbody></table></div>}
          </div>
        );
      })()}

      <h2 style={{ fontWeight: 600, fontSize: 17, marginBottom: 6 }}>Audits by client / project</h2>
      <p style={{ color: 'var(--muted)', fontSize: 14, marginBottom: 14 }}>
        Want to compare two audits side by side? Open the <Link href="/dashboard/audit" style={{ color: '#2563eb', fontWeight: 700 }}>Website SEO Audit</Link> page
        and use its audit history / compare view, or run a fresh audit there.
      </p>
      {audits.length === 0
        ? <Empty title="No audits yet" hint="Run an audit and it will be grouped here by client and project."
            action={<Link href="/dashboard/audit" className="btn">Run an audit</Link>} />
        : grouped.map(([label, rows]) => (
          <div key={label} className="card" style={{ padding: 18, marginBottom: 14, overflowX: 'auto' }}>
            <h3 style={{ fontWeight: 600, fontSize: 15, marginBottom: 8 }}>{label} <span className="badge b-gray">{rows.length}</span></h3>
            <table><thead><tr><th>Website</th><th>Score</th><th>Issues</th><th>Date</th></tr></thead>
              <tbody>{rows.map(a => (
                <tr key={a.id}><td style={{ fontWeight: 600, wordBreak: 'break-all' }}>{auditUrl(a)}</td>
                  <td>{auditScore(a) != null ? <span className={`badge ${auditScore(a) >= 80 ? 'b-pass' : auditScore(a) >= 55 ? 'b-warn' : 'b-crit'}`}>{Math.round(auditScore(a))}</span> : '—'}</td>
                  <td>{auditIssues(a).filter(i => i.priority !== 'passed').length}</td>
                  <td>{a.createdAt ? new Date(a.createdAt).toLocaleString() : '—'}</td></tr>))}
              </tbody></table>
          </div>))}

      <h2 style={{ fontWeight: 600, fontSize: 17, margin: '26px 0 12px' }}>Issue tracker</h2>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
        {statusCounts.map(([s, n]) => <span key={s} className={`badge ${s === 'Fixed' ? 'b-pass' : s === 'In Progress' ? 'b-info' : 'b-warn'}`}>{s}: {n}</span>)}
      </div>
      {tracked.length === 0
        ? <Empty title="No open issues tracked" hint="Critical and warning issues from your audits will appear here so you can track fixes." />
        : <div className="card" style={{ padding: 8, overflowX: 'auto' }}><table>
            <thead><tr><th>Priority</th><th>Issue</th><th>Website</th><th>Status</th></tr></thead>
            <tbody>{tracked.map(({ audit, issue, key }) => (
              <tr key={audit.id + key}>
                <td><span className={`badge ${issue.priority === 'critical' ? 'b-crit' : 'b-warn'}`}>{issue.priority.toUpperCase()}</span></td>
                <td><div style={{ fontWeight: 700 }}>{resolveDisplayTitle(issue)}</div>
                  {issue.solution && <div style={{ fontSize: 13, color: '#166534' }}>Fix: {issue.solution}</div>}</td>
                <td style={{ wordBreak: 'break-all' }}>{issue.url || auditUrl(audit)}</td>
                <td><select className="inp" style={{ width: 150 }} value={audit.issueStatus?.[key] || 'Pending'}
                  onChange={e => setIssueStatus(audit, key, e.target.value)}>
                  {STATUSES.map(s => <option key={s}>{s}</option>)}</select></td>
              </tr>))}
            </tbody></table></div>}
      <ConfirmDialog state={confirmState} onClose={() => setConfirmState(null)} />
    </Shell>
  );
}
