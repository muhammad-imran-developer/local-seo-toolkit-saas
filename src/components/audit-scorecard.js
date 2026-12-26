'use client';
// Master Scorecard UI (Phase 2): 32-element scorecard with RAG chips and
// expandable detail, executive-summary top-9, Section 05/06 gap + roadmap
// preview, and the manual-data entry panel. Design: existing ILMA tokens,
// Lucide icons, cursor:pointer on clickables.
import { useMemo, useState } from 'react';
import { ClipboardList, ChevronDown, AlertTriangle, Wrench, Rocket, PenLine, Save, CalendarRange } from 'lucide-react';
import { toast } from '@/components/ui';
import { update } from '@/lib/store';
import { scorecardForAudit } from '@/lib/scorecard.mjs';
import { CHECK_LABELS } from '@/lib/seo/issue-labels.mjs';
import { MANUAL_SECTIONS, SOCIAL_PLATFORMS, validateManualData, manualDataForPreview, isManualScored } from '@/lib/manual-data.mjs';
import { ELEMENT_GUIDELINES, buildExecSummary, buildRoadmapPreview } from '@/lib/scorecard-insights.mjs';

const RAG_STYLE = {
  red: { background: '#fef2f2', color: '#991b1b', border: '1px solid #fecaca' },
  amber: { background: '#fffbeb', color: '#92400e', border: '1px solid #fde68a' },
  green: { background: '#f0fdf4', color: '#166534', border: '1px solid #bbf7d0' },
  none: { background: 'var(--soft)', color: 'var(--muted)', border: '1px solid var(--border)' },
};
const STATUS_LABEL = { measured: 'Measured', manual: 'Manual', unavailable: 'Unavailable', 'not-tested': 'Not Tested' };
const chip = { display: 'inline-flex', alignItems: 'center', gap: 4, borderRadius: 999, padding: '3px 10px', fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap' };

function ScoreChip({ element }) {
  if (element.score === null) {
    return <span style={{ ...chip, ...RAG_STYLE.none }}>{element.status === 'not-tested' ? 'Not Tested' : element.status === 'manual' ? 'Manual — no score' : 'Unavailable'}</span>;
  }
  return <span style={{ ...chip, ...RAG_STYLE[element.rag || 'none'] }}>{element.score}/10</span>;
}

function checkName(checkId) {
  return CHECK_LABELS[checkId]?.pass || checkId;
}

function ElementRow({ element, audit }) {
  const recs = useMemo(() => {
    const ids = new Set(element.checks.map((c) => c.checkId));
    const seen = new Set();
    return (audit.issues || [])
      .filter((i) => ids.has(i.checkId) && (i.priority === 'critical' || i.priority === 'warning') && (i.solution || i.recommendation))
      .filter((i) => { const k = i.checkId; if (seen.has(k)) return false; seen.add(k); return true; })
      .map((i) => ({ name: i.name, text: i.solution || i.recommendation, priority: i.priority }));
  }, [element, audit]);

  return (
    <details style={{ border: '1px solid var(--border-soft)', borderRadius: 12, padding: '10px 14px' }}>
      <summary style={{ cursor: 'pointer', display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <ChevronDown size={15} color="#2563eb" />
        <strong style={{ color: 'var(--ink)', fontSize: 14 }}>{element.id} {element.title}</strong>
        <ScoreChip element={element} />
        <span style={{ ...chip, background: 'rgba(37,99,235,.1)', color: '#2563eb' }}>{STATUS_LABEL[element.status] || element.status}</span>
      </summary>
      <div style={{ fontSize: 13.5, color: 'var(--ink2)', lineHeight: 1.65, marginTop: 10 }}>
        {element.note && (
          <p style={{ background: '#fffbeb', border: '1px solid #fde68a', color: '#92400e', borderRadius: 10, padding: '8px 12px', marginBottom: 10 }}>
            Template gap: {element.note}
          </p>
        )}
        <p><strong>How this score is calculated:</strong> {element.calculation}</p>
        {element.checks.length > 0 && (
          <div style={{ overflowX: 'auto', marginTop: 10 }}>
            <table>
              <thead><tr><th>Mapped check</th><th>Status</th><th>Points</th></tr></thead>
              <tbody>
                {element.checks.map((c) => (
                  <tr key={c.checkId}>
                    <td style={{ fontWeight: 600 }}>{checkName(c.checkId)} <span style={{ color: 'var(--faint)', fontWeight: 400 }}>({c.checkId})</span></td>
                    <td>{!c.tested
                      ? <span className="badge b-gray">NOT TESTED</span>
                      : c.earnedFraction >= 1
                        ? <span className="badge b-pass">PASSED</span>
                        : c.earnedFraction > 0
                          ? <span className="badge b-warn">PARTIAL</span>
                          : <span className="badge b-crit">FAILING</span>}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>{c.tested ? `${c.earned}/${c.possible}` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {element.findings.length > 0 && (
          <div style={{ marginTop: 10 }}>
            <strong>Findings</strong>
            <ul style={{ margin: '4px 0 0 18px' }}>
              {element.findings.map((f, i) => <li key={i}>{f}</li>)}
            </ul>
          </div>
        )}
        {recs.length > 0 && (
          <div style={{ marginTop: 10 }}>
            <strong>Recommendations</strong>
            <ul style={{ margin: '4px 0 0 18px' }}>
              {recs.map((r, i) => (
                <li key={i}><span className={'badge ' + (r.priority === 'critical' ? 'b-crit' : 'b-warn')} style={{ marginRight: 6 }}>{r.priority.toUpperCase()}</span>{r.text}</li>
              ))}
            </ul>
          </div>
        )}
        {ELEMENT_GUIDELINES[element.id] && (
          <p style={{ marginTop: 10, color: 'var(--muted)' }}><strong style={{ color: 'var(--ink)' }}>Guideline:</strong> {ELEMENT_GUIDELINES[element.id]}</p>
        )}
      </div>
    </details>
  );
}

const GAP_AFTER = {
  '3.3': 'Section 3.4 is missing in the Master template (numbering jumps 3.3 → 3.5). No element is invented for it.',
  '4.3': 'Section 4.4 is missing in the Master template (numbering jumps 4.3 → 4.5). No element is invented for it.',
};

export function MasterScorecard({ audit, scorecard }) {
  const roadmap = useMemo(() => buildRoadmapPreview(audit, scorecard), [audit, scorecard]);
  const byId = Object.fromEntries(scorecard.elements.map((e) => [e.id, e]));
  return (
    <div className="card" style={{ padding: 24, marginBottom: 16 }}>
      <h3 style={{ fontWeight: 700, fontSize: 16, color: 'var(--ink)', display: 'flex', gap: 8, alignItems: 'center' }}>
        <ClipboardList size={18} color="#2563eb" /> Master Scorecard — 32 elements
      </h3>
      <p style={{ color: 'var(--muted)', fontSize: 13.5, margin: '6px 0 4px', lineHeight: 1.65 }}>
        {scorecard.scoredElements} of {scorecard.totalElements} elements scored. Each element is /10 from checks that
        actually ran (<strong>Measured</strong>), from your sourced manual entry (<strong>Manual</strong>), or shown as{' '}
        <strong>Unavailable / Not Tested</strong> with no score — never faked.
        {scorecard.derivedFrom === 'stored-issues' && ' This older audit did not store per-check points, so element scores are derived approximately from its stored issues.'}
      </p>
      <p style={{ color: 'var(--faint)', fontSize: 12.5, marginBottom: 16 }}>
        RAG: red &lt; 4 · amber 4–7.9 · green ≥ 8. Template group weights are layout only and do not change the overall score formula.
      </p>
      {scorecard.groups.map((g) => (
        <div key={g.id} style={{ marginBottom: 20 }}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 10 }}>
            <strong style={{ color: 'var(--ink)', fontSize: 15 }}>{g.number} · {g.title}</strong>
            <span className="badge b-info">Template weight {g.templateWeight}</span>
            <span className="badge b-gray">{g.scoredCount}/{g.elementCount} scored</span>
            {g.scorePercent !== null
              ? <span className="badge b-pass">Scored elements average {g.scorePercent}%</span>
              : <span className="badge b-gray">No scored elements yet</span>}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {g.elements.map((id) => (
              <div key={id}>
                <ElementRow element={byId[id]} audit={audit} />
                {GAP_AFTER[id] && (
                  <p style={{ fontSize: 13, color: '#92400e', background: '#fffbeb', border: '1px dashed #fde68a', borderRadius: 10, padding: '8px 12px', marginTop: 8 }}>
                    Template gap: {GAP_AFTER[id]}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      ))}

      <div style={{ border: '1px dashed var(--border)', borderRadius: 12, padding: '12px 16px', marginBottom: 16 }}>
        <strong style={{ color: 'var(--ink)' }}>05 · (missing in template)</strong>
        <p style={{ fontSize: 13.5, color: 'var(--muted)', marginTop: 4, lineHeight: 1.6 }}>
          Template gap: Section 05 is missing in the Master template (numbering jumps 04 → 06). Nothing is invented for it.
        </p>
      </div>

      <div>
        <h4 style={{ fontWeight: 700, fontSize: 15, color: 'var(--ink)', display: 'flex', gap: 8, alignItems: 'center' }}>
          <CalendarRange size={17} color="#2563eb" /> 06 · 90-Day Implementation Roadmap (preview)
        </h4>
        <p style={{ fontSize: 13, color: 'var(--muted)', margin: '5px 0 12px' }}>
          Grouped from this audit&apos;s real issues. The full roadmap appears in the Master PDF report.
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(260px,1fr))', gap: 14 }}>
          {roadmap.map((phase) => (
            <div key={phase.days} style={{ border: '1px solid var(--border-soft)', borderRadius: 12, padding: 14 }}>
              <div style={{ fontWeight: 700, color: 'var(--ink)' }}>{phase.days} — {phase.title}</div>
              <p style={{ fontSize: 12.5, color: 'var(--muted)', margin: '4px 0 10px', lineHeight: 1.55 }}>{phase.note}</p>
              {phase.actions.length === 0
                ? <p style={{ fontSize: 13 }}><span className="badge b-pass">Nothing pending</span>{' '}<span style={{ color: 'var(--muted)' }}>No actions in this phase from this audit.</span></p>
                : phase.actions.map((a, i) => (
                  <div key={i} style={{ fontSize: 13.5, padding: '6px 0', borderTop: i ? '1px solid var(--border-soft)' : 'none', lineHeight: 1.55 }}>
                    <strong>{a.title}</strong>
                    {a.count > 1 && <span style={{ color: 'var(--muted)' }}> · {a.count} affected</span>}
                    {a.detail && <div style={{ color: 'var(--muted)', fontSize: 13 }}>{a.detail}</div>}
                  </div>
                ))}
              {phase.moreCount > 0 && <p style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 6 }}>…and {phase.moreCount} more in the full issue list.</p>}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function ExecSummary({ audit, scorecard }) {
  const summary = useMemo(() => buildExecSummary(audit, scorecard), [audit, scorecard]);
  const buckets = [
    ['Fix First', summary.fixFirst, AlertTriangle, '#b91c1c', 'Critical issues and biggest point losses.'],
    ['Fix Next', summary.fixNext, Wrench, '#92400e', 'Warnings and the weakest scored elements.'],
    ['Build Out', summary.buildOut, Rocket, '#2563eb', 'Unmeasured elements and growth opportunities.'],
  ];
  return (
    <div style={{ marginTop: 22 }}>
      <h3 style={{ fontWeight: 700, fontSize: 16, color: 'var(--ink)' }}>Executive summary — top {summary.total} priorities</h3>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(260px,1fr))', gap: 14, marginTop: 12 }}>
        {buckets.map(([title, items, Icon, color, hint]) => (
          <div key={title} style={{ border: '1px solid var(--border-soft)', borderRadius: 12, padding: 14 }}>
            <div style={{ fontWeight: 700, color: 'var(--ink)', display: 'flex', gap: 8, alignItems: 'center' }}>
              <Icon size={16} color={color} /> {title}
            </div>
            <p style={{ fontSize: 12.5, color: 'var(--muted)', margin: '4px 0 10px' }}>{hint}</p>
            {items.length === 0
              ? <p style={{ fontSize: 13, color: 'var(--muted)' }}>Nothing here from this audit.</p>
              : items.map((a, i) => (
                <div key={i} style={{ fontSize: 13.5, padding: '6px 0', borderTop: i ? '1px solid var(--border-soft)' : 'none', lineHeight: 1.55 }}>
                  <strong>{i + 1}. {a.title}</strong>
                  {a.count > 1 && <span style={{ color: 'var(--muted)' }}> · {a.count} affected</span>}
                  {a.detail && <div style={{ color: 'var(--muted)', fontSize: 13 }}>{a.detail}</div>}
                </div>
              ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function draftFrom(manualData) {
  const draft = {};
  for (const s of MANUAL_SECTIONS) {
    const entry = (manualData && manualData[s.key]) || {};
    draft[s.key] = { ...entry, score: entry.score ?? '', source: entry.source || '', date: entry.date || '' };
  }
  return draft;
}

/**
 * Manual data panel. Owns the draft; reports the preview scorecard upward
 * via onPreview so the scorecard above recomputes live. Saving persists
 * manualData + recomputed scorecard on the audit record (cloud-synced).
 */
export function ManualDataPanel({ audit, onSaved, onPreview }) {
  const [draft, setDraft] = useState(() => draftFrom(audit.manualData));
  const [errors, setErrors] = useState([]);
  const [saving, setSaving] = useState(false);

  function setField(key, name, value) {
    const next = { ...draft, [key]: { ...draft[key], [name]: value } };
    setDraft(next);
    onPreview(scorecardForAudit(audit, manualDataForPreview(next)));
  }

  function save() {
    const { errors: errs, cleaned } = validateManualData(draft);
    setErrors(errs);
    if (errs.length) {
      toast('Fix the manual data errors below — nothing was saved.', 'error');
      return;
    }
    setSaving(true);
    try {
      const scorecard = scorecardForAudit(audit, cleaned);
      const updated = update('audits', audit.id, { manualData: cleaned, scorecard });
      const saved = updated || { ...audit, manualData: cleaned, scorecard };
      onSaved(saved);
      onPreview(scorecardForAudit(saved));
      const scored = Object.values(cleaned).filter(isManualScored).length;
      toast(`Manual data saved — ${scored} element(s) Manual scored, scorecard updated.`);
    } finally { setSaving(false); }
  }

  const inputFor = (section, field) => {
    const value = draft[section.key][field.name] ?? '';
    const id = `manual-${section.key}-${field.name}`;
    if (field.type === 'select') {
      return (
        <select id={id} className="inp" value={value} onChange={(e) => setField(section.key, field.name, e.target.value)}>
          {field.options.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
        </select>
      );
    }
    if (field.type === 'textarea') {
      return <textarea id={id} className="inp" rows={3} value={value} placeholder={field.placeholder || ''}
        onChange={(e) => setField(section.key, field.name, e.target.value)} />;
    }
    return <input id={id} className="inp" type={field.type === 'number' ? 'number' : 'text'}
      min={field.min} max={field.max} step={field.step || 'any'} value={value} placeholder={field.placeholder || ''}
      onChange={(e) => setField(section.key, field.name, e.target.value)} />;
  };

  return (
    <div className="card" style={{ padding: 24, marginBottom: 16 }}>
      <h3 style={{ fontWeight: 700, fontSize: 16, color: 'var(--ink)', display: 'flex', gap: 8, alignItems: 'center' }}>
        <PenLine size={18} color="#2563eb" /> Manual data — AI, authority, social &amp; competitor gaps
      </h3>
      <p style={{ color: 'var(--muted)', fontSize: 13.5, margin: '6px 0 16px', lineHeight: 1.65 }}>
        These elements need data the crawler cannot measure (Ahrefs/Semrush/Moz, AI search, social profiles).
        Every field is optional — empty stays <strong>Unavailable</strong>, never faked. A manual score counts only
        with a <strong>source + date</strong>. The scorecard above updates live as you type; saving stores it on this audit.
      </p>
      {errors.length > 0 && (
        <div role="alert" style={{ background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b', borderRadius: 12, padding: '12px 16px', marginBottom: 16, fontSize: 13.5, lineHeight: 1.6 }}>
          <strong>Cannot save yet:</strong>
          <ul style={{ margin: '4px 0 0 18px' }}>{errors.map((e, i) => <li key={i}>{e}</li>)}</ul>
        </div>
      )}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {MANUAL_SECTIONS.map((section) => {
          const entry = draft[section.key];
          const preview = manualDataForPreview({ [section.key]: entry })[section.key];
          const scored = isManualScored(preview);
          const hasData = !!preview;
          return (
            <details key={section.key} style={{ border: '1px solid var(--border-soft)', borderRadius: 12, padding: '12px 16px' }}>
              <summary style={{ cursor: 'pointer', display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <ChevronDown size={15} color="#2563eb" />
                <strong style={{ color: 'var(--ink)', fontSize: 14 }}>{section.element} {section.title}</strong>
                {scored
                  ? <span className="badge b-pass">Manual scored {preview.score}/10</span>
                  : hasData
                    ? <span className="badge b-info">Data entered — no score</span>
                    : <span className="badge b-gray">Unavailable — no data</span>}
              </summary>
              <p style={{ fontSize: 13, color: 'var(--muted)', margin: '10px 0 14px', lineHeight: 1.6 }}>{section.hint}</p>
              {section.key === 'social' ? (
                <div style={{ overflowX: 'auto' }}>
                  <table>
                    <thead><tr><th>Platform</th><th>Followers</th><th>Engagement</th></tr></thead>
                    <tbody>
                      {SOCIAL_PLATFORMS.map((p) => {
                        const followers = section.fields.find((f) => f.platform === p && f.name.endsWith('Followers'));
                        const engagement = section.fields.find((f) => f.platform === p && f.name.endsWith('Engagement'));
                        return (
                          <tr key={p}>
                            <td style={{ fontWeight: 700 }}>{p}</td>
                            <td>{inputFor(section, followers)}</td>
                            <td>{inputFor(section, engagement)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(220px,1fr))', gap: 14 }}>
                  {section.fields.map((field) => (
                    <div key={field.name} style={field.type === 'textarea' ? { gridColumn: '1 / -1' } : undefined}>
                      <label className="lbl" htmlFor={`manual-${section.key}-${field.name}`}>{field.label}</label>
                      {inputFor(section, field)}
                    </div>
                  ))}
                </div>
              )}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))', gap: 14, marginTop: 14, borderTop: '1px solid var(--border-soft)', paddingTop: 14 }}>
                <div>
                  <label className="lbl" htmlFor={`manual-${section.key}-score`}>Manual score /10 (optional)</label>
                  <input id={`manual-${section.key}-score`} className="inp" type="number" min="0" max="10" step="0.5"
                    value={entry.score} placeholder="e.g. 6.5" onChange={(e) => setField(section.key, 'score', e.target.value)} />
                </div>
                <div>
                  <label className="lbl" htmlFor={`manual-${section.key}-source`}>Source (required with score)</label>
                  <input id={`manual-${section.key}-source`} className="inp" value={entry.source}
                    placeholder="e.g. Ahrefs, PageSpeed Insights, manual check" onChange={(e) => setField(section.key, 'source', e.target.value)} />
                </div>
                <div>
                  <label className="lbl" htmlFor={`manual-${section.key}-date`}>Date (required with score)</label>
                  <input id={`manual-${section.key}-date`} className="inp" type="date" value={entry.date}
                    onChange={(e) => setField(section.key, 'date', e.target.value)} />
                </div>
              </div>
            </details>
          );
        })}
      </div>
      <button type="button" className="btn" onClick={save} disabled={saving} style={{ marginTop: 18, padding: '12px 28px', fontSize: 15, cursor: 'pointer' }}>
        <Save size={16} style={{ verticalAlign: -3, marginRight: 8 }} />
        {saving ? 'Saving…' : 'Save manual data & update scorecard'}
      </button>
    </div>
  );
}
