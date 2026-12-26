// Score explanation: "why is the score low, and what must be added to reach full marks".
// Pure module shared by audit UI + PDF. Uses per-check points recorded in
// audit.scoreBreakdown.checks (new audits); old audits without per-check data
// fall back to an issue-based explanation with an honest note. Not-tested
// checks are never counted in points.

export const CATEGORY_META = [
  { key: 'local', label: 'Local', weight: 0.2 },
  { key: 'onPage', label: 'On-Page', weight: 0.3 },
  { key: 'technical', label: 'Technical', weight: 0.3 },
  { key: 'content', label: 'Content', weight: 0.2 },
];

const round1 = (n) => Math.round(Number(n || 0) * 10) / 10;
const clamp100 = (n) => Math.max(0, Math.min(100, Math.round(n)));

const ISSUE_CATEGORY_TO_BUCKET = {
  technical: 'technical', links: 'technical', 'on-page': 'onPage', onpage: 'onPage',
  content: 'content', local: 'local', 'google business profile': 'local',
};

function statusOf(check) {
  const s = String(check.status || check.priority || '').toLowerCase();
  if (['passed', 'pass'].includes(s)) return 'passed';
  if (s === 'critical') return 'critical';
  if (s === 'not-tested') return 'not-tested';
  return 'warning';
}

/**
 * Build per-category explanations for an audit record.
 * Returns { hasCheckData, overall, categories: [...] }
 * Each category: { key,label,weight,score,missing,earned,possible,checks,
 *   topFixes, summary, projectedAfterTopFixes, notTested, legacyNote }
 * Each check: { checkId,name,status,earned,possible,pointsLost,scorePointsLost,fix }
 * pointsLost = raw check points; scorePointsLost = effect on the 0-100
 * category score (pointsLost / possible * 100).
 */
export function buildScoreExplanation(audit = {}) {
  const scores = audit.scores || {};
  const breakdown = audit.scoreBreakdown || {};
  const rawChecks = Array.isArray(breakdown.checks) ? breakdown.checks : [];
  const buckets = breakdown.buckets || {};
  const issues = Array.isArray(audit.issues) ? audit.issues : [];
  const hasCheckData = rawChecks.length > 0;

  const categories = CATEGORY_META.map(({ key, label, weight }) => {
    const score = scores[key] != null && Number.isFinite(Number(scores[key]))
      ? Math.round(Number(scores[key])) : null;
    const bucket = buckets[key] || {};
    const checks = rawChecks
      .filter((c) => c.bucket === key)
      .map((c) => {
        const possible = Number(c.possible ?? c.weight ?? 0);
        const earned = Math.max(0, Math.min(possible, Number(c.earned ?? 0)));
        const pointsLost = round1(possible - earned);
        return {
          checkId: c.checkId || '', name: c.name || 'Check', status: statusOf(c),
          earned: round1(earned), possible: round1(possible), pointsLost,
          scorePointsLost: 0, // filled below once possible total known
          fix: c.fix || c.solution || '',
        };
      })
      .sort((a, b) => b.pointsLost - a.pointsLost);

    const possibleTotal = checks.length
      ? round1(checks.reduce((s, c) => s + c.possible, 0))
      : (bucket.possible != null ? Number(bucket.possible) : null);
    const earnedTotal = checks.length
      ? round1(checks.reduce((s, c) => s + c.earned, 0))
      : (bucket.earned != null ? Number(bucket.earned) : null);
    if (possibleTotal > 0) {
      checks.forEach((c) => { c.scorePointsLost = round1((c.pointsLost / possibleTotal) * 100); });
    }

    const losing = checks.filter((c) => c.pointsLost > 0);
    const topFixes = losing.slice(0, 3);
    const missing = score != null ? Math.max(0, 100 - score) : null;

    let projectedAfterTopFixes = null;
    if (score != null && possibleTotal > 0 && topFixes.length) {
      const gain = topFixes.reduce((s, c) => s + c.pointsLost, 0);
      projectedAfterTopFixes = clamp100(((earnedTotal + gain) / possibleTotal) * 100);
    }

    // Legacy fallback: no per-check points -> issue-based list, no fake points.
    let legacyIssues = [];
    let legacyNote = '';
    if (!checks.length) {
      legacyIssues = issues
        .filter((i) => ISSUE_CATEGORY_TO_BUCKET[String(i.category || '').toLowerCase()] === key
          && ['critical', 'warning'].includes(String(i.priority || '').toLowerCase()))
        .map((i) => ({
          name: i.name, status: String(i.priority).toLowerCase(),
          fix: i.solution || i.recommendation || i.fix || '',
        }));
      legacyNote = 'This older audit did not store per-check points, so exact points per fix are not available. ' +
        'The issues below are what is holding this score down — fix them and re-run the audit for a points breakdown.';
    }

    const summary = score == null
      ? `${label} score was not recorded for this audit.`
      : missing === 0
        ? `${label} ${score}/100 — full marks. Nothing is missing in the checks that ran.`
        : losing.length
          ? `${label} ${score}/100 — ${missing} points missing. Biggest losses: ` +
            losing.slice(0, 4).map((c) => `${c.name} (−${c.scorePointsLost} pts)`).join(', ') + '.'
          : `${label} ${score}/100 — ${missing} points missing. See the issues below for what to fix.`;

    const notTested = issues
      .filter((i) => String(i.priority || '').toLowerCase() === 'not-tested'
        && ISSUE_CATEGORY_TO_BUCKET[String(i.category || '').toLowerCase()] === key)
      .map((i) => ({ name: i.name }));

    return {
      key, label, weight, score, missing,
      earned: earnedTotal, possible: possibleTotal,
      checks, losing, topFixes, legacyIssues, legacyNote,
      summary, projectedAfterTopFixes, notTested,
      contribution: score != null ? round1(score * weight) : null,
      missingContribution: missing != null ? round1(missing * weight) : null,
    };
  });

  const overallScore = scores.overall != null && Number.isFinite(Number(scores.overall))
    ? Math.round(Number(scores.overall)) : null;
  const overall = {
    score: overallScore,
    missing: overallScore != null ? Math.max(0, 100 - overallScore) : null,
    formula: 'Overall = 30% Technical + 30% On-Page + 20% Content + 20% Local',
    contributions: categories.map((c) => ({
      label: c.label, weight: c.weight, score: c.score,
      contribution: c.contribution, maxContribution: Math.round(c.weight * 100),
      missingContribution: c.missingContribution,
    })),
    summary: overallScore == null
      ? 'Overall score was not recorded for this audit.'
      : overallScore >= 100
        ? `Overall ${overallScore}/100 — full marks across all four categories.`
        : `Overall ${overallScore}/100 — ${100 - overallScore} points missing. ` +
          categories.filter((c) => c.missing > 0)
            .sort((a, b) => (b.missingContribution || 0) - (a.missingContribution || 0))
            .map((c) => `${c.label} costs ${c.missingContribution} overall points (${c.score}/100 × ${Math.round(c.weight * 100)}%)`)
            .join('; ') + '.',
  };

  return { hasCheckData, overall, categories };
}
