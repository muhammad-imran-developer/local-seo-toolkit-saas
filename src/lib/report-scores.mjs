// Score mapping for audits/reports (pure, unit-testable).
// Audit rows store scores as { overall, technical, onPage, content, local }
// (sometimes nested under .report). Report rows may carry score (number)
// and/or scores (object). Missing score stays null — never 0/fake.
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export function auditScores(a) {
  const s = (a && (a.scores || (a.report && a.report.scores))) || {};
  return {
    overall: num(s.overall) ?? num(a?.score) ?? num(a?.report?.score),
    technical: num(s.technical),
    onPage: num(s.onPage),
    content: num(s.content),
    local: num(s.local),
  };
}
export const auditScore = (a) => auditScores(a).overall;

// Saved report row score: own fields first, then linked audit fallback
// (old reports saved before score mapping was fixed).
export function reportScores(r, audits = []) {
  const own = auditScores(r);
  if (own.overall != null) return own;
  const linked = (audits || []).find((a) => a.id === (r && r.auditId));
  return linked ? auditScores(linked) : own;
}
export const reportScore = (r, audits) => reportScores(r, audits).overall;
