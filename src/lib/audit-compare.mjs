// Pure audit comparison helpers (no imports — unit-testable with plain Node).
// Issue identity = normalized name + category + affected URL path.
// Comparison only counts checks actually tested in BOTH audits: an issue
// marked not-tested in either audit is excluded from new/fixed logic and
// reported separately, so "fixed" never means "we stopped checking".

const norm = (v) => String(v ?? '').trim().toLowerCase().replace(/\s+/g, ' ');

export function issuePriority(issue) {
  const p = norm(issue?.priority || issue?.severity || issue?.status);
  if (['pass', 'passed', 'ok', 'good'].includes(p)) return 'passed';
  if (['critical', 'high', 'error'].includes(p)) return 'critical';
  if (['not-tested', 'not tested', 'not_tested', 'untested', 'not-available', 'not available'].includes(p)) return 'not-tested';
  return 'warning';
}

export function issueKey(issue) {
  // Engine issues are aggregated per check (name + category, with count and
  // an example URL that can change between crawls), so identity is the
  // check itself, not the example URL.
  return [norm(issue?.name || issue?.title), norm(issue?.category)].join('|');
}

function indexIssues(audit) {
  const map = new Map();
  for (const issue of audit?.issues || audit?.report?.issues || []) {
    const key = issueKey(issue);
    if (!map.has(key)) map.set(key, { ...issue, priority: issuePriority(issue) });
  }
  return map;
}

const isProblem = (i) => i && (i.priority === 'critical' || i.priority === 'warning');

/**
 * Compare audit A (before) with audit B (after).
 * Returns score deltas + newly detected / fixed / remaining issue lists.
 * A check is only "fixed" if it was a problem in A and is present as
 * passed (or absent while its check family was tested) in B without being
 * not-tested in B. Absence alone is NOT treated as fixed unless B contains
 * a passed entry for the same check name — engines emit passed entries for
 * tested checks, so absence means the check did not run the same way.
 */
export function compareAudits(a, b) {
  const mapA = indexIssues(a);
  const mapB = indexIssues(b);
  const passedNamesB = new Set();
  const notTestedNamesB = new Set();
  const notTestedNamesA = new Set();
  for (const i of mapB.values()) {
    if (i.priority === 'passed') passedNamesB.add(norm(i.name || i.title));
    if (i.priority === 'not-tested') notTestedNamesB.add(norm(i.name || i.title));
  }
  for (const i of mapA.values()) {
    if (i.priority === 'not-tested') notTestedNamesA.add(norm(i.name || i.title));
  }

  const newlyDetected = [];
  const fixed = [];
  const remaining = [];
  const excludedNotTested = [];

  for (const [key, issueB] of mapB) {
    if (!isProblem(issueB)) continue;
    const issueA = mapA.get(key);
    if (issueA && isProblem(issueA)) remaining.push(issueB);
    else if (notTestedNamesA.has(norm(issueB.name || issueB.title))) excludedNotTested.push(issueB);
    else newlyDetected.push(issueB);
  }
  for (const [key, issueA] of mapA) {
    if (!isProblem(issueA)) continue;
    const issueB = mapB.get(key);
    if (issueB && isProblem(issueB)) continue; // remaining, handled above
    if ((issueB && issueB.priority === 'not-tested') ||
        notTestedNamesB.has(norm(issueA.name || issueA.title))) {
      excludedNotTested.push(issueA);
    } else if ((issueB && issueB.priority === 'passed') ||
               passedNamesB.has(norm(issueA.name || issueA.title))) {
      fixed.push(issueA);
    } else {
      // Not present in B and no passed evidence the check ran: cannot claim
      // fixed — list as excluded/not comparable.
      excludedNotTested.push(issueA);
    }
  }

  const scoreOf = (audit, key) => {
    const v = audit?.scores?.[key] ?? audit?.report?.scores?.[key] ??
      (key === 'overall' ? audit?.score ?? audit?.report?.score : null);
    return v == null || Number.isNaN(Number(v)) ? null : Number(v);
  };
  const deltas = {};
  for (const key of ['overall', 'technical', 'onPage', 'content', 'local']) {
    const va = scoreOf(a, key);
    const vb = scoreOf(b, key);
    deltas[key] = { before: va, after: vb, delta: va != null && vb != null ? vb - va : null };
  }
  const count = (audit, p) => [...indexIssues(audit).values()].filter((i) => i.priority === p).length;
  return {
    deltas,
    newlyDetected, fixed, remaining, excludedNotTested,
    counts: {
      newlyDetected: newlyDetected.length, fixed: fixed.length,
      remaining: remaining.length, excludedNotTested: excludedNotTested.length,
      criticalBefore: count(a, 'critical'), criticalAfter: count(b, 'critical'),
      warningBefore: count(a, 'warning'), warningAfter: count(b, 'warning'),
      passedBefore: count(a, 'passed'), passedAfter: count(b, 'passed'),
      notTestedBefore: count(a, 'not-tested'), notTestedAfter: count(b, 'not-tested'),
    },
  };
}
