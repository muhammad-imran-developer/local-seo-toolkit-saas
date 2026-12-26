// Shared reporting helpers: unchecked-link reasons, crawl coverage,
// broken-link counting and full issue-list CSV export.
// Pure module (browser + Node) so UI, PDF and tests all agree exactly.
import { resolveDisplayTitle } from './seo/issue-labels.mjs';

export const OLD_AUDIT_REASON = 'reason not recorded (older audit)';
export const BLOCKED_STATUSES = [401, 403, 429];

/**
 * Classify why a link could not be verified. Blocked responses
 * (401/403/429) are Not Tested, never broken: the server refused our
 * crawler, which says nothing about whether the link works for visitors.
 */
export function classifyUncheckedReason({ status = 0, error = '', errorCode = '' } = {}) {
  const code = String(errorCode || '').toUpperCase();
  const text = String(error || '');
  if (BLOCKED_STATUSES.includes(Number(status))) {
    return {
      reason: 'blocked request',
      detail: `HTTP ${status} — the server blocked or rate-limited the crawler request, so the link could not be verified.`,
    };
  }
  if (code === 'TIMEOUT' || /timed out|timeout/i.test(text)) {
    return { reason: 'timeout', detail: text || 'The request timed out before the server responded.' };
  }
  if (['ENOTFOUND', 'EAI_AGAIN', 'ENODATA'].includes(code) || /ENOTFOUND|EAI_AGAIN|getaddrinfo/i.test(text)) {
    return { reason: 'DNS error', detail: text || `DNS lookup failed (${code}).` };
  }
  if (/CERT|SSL|TLS|UNABLE_TO_VERIFY|DEPTH_ZERO|SELF_SIGNED/i.test(code)
    || /certificate|SSL|TLS/i.test(text)) {
    return { reason: 'SSL/TLS error', detail: text || `TLS handshake/certificate problem (${code}).` };
  }
  if (code === 'BLOCKED_SSRF' || /SSRF|private address|blocked by/i.test(text)) {
    return { reason: 'blocked request', detail: text || 'The URL was blocked by crawler safety checks.' };
  }
  if (Number(status) > 0) {
    return { reason: 'other', detail: text || `Unexpected HTTP ${status} response during checking.` };
  }
  if (code || text) {
    return { reason: 'network error', detail: text || `Network failure (${code}).` };
  }
  return { reason: OLD_AUDIT_REASON, detail: '' };
}

const asArray = (v) => (Array.isArray(v) ? v : []);

/** Crawl metadata from either a saved audit row or a raw report object. */
export function auditCrawlMeta(audit) {
  return audit?.crawlMeta || audit?.report?.crawlMeta || null;
}

/**
 * Complete Not Tested link list (internal + external) with exact reasons.
 * Old audits saved before reasons existed get an honest
 * "reason not recorded (older audit)" instead of an invented reason.
 */
export function unverifiedLinksOf(audit) {
  const meta = auditCrawlMeta(audit);
  const raw = asArray(meta?.unverifiedLinks).length
    ? meta.unverifiedLinks
    : asArray(audit?.unverifiedLinks || audit?.report?.unverifiedLinks);
  return raw.map((l) => {
    const obj = l && typeof l === 'object' ? l : { url: String(l || '') };
    const hasReason = Boolean(obj.reason);
    return {
      url: obj.url || obj.href || '',
      fromPage: obj.fromPage || obj.from || obj.source || obj.page || '',
      type: obj.type || 'external',
      status: obj.status ?? 0,
      reason: hasReason ? obj.reason : OLD_AUDIT_REASON,
      detail: obj.detail || obj.reasonDetail || '',
      unverified: true,
    };
  }).filter((l) => l.url);
}

/**
 * Verified broken links only. Not Tested links (unverified flag, no
 * response, or a blocked 401/403/429) are NEVER counted as broken —
 * in the summary, PDF, dashboard or comparison.
 */
export function verifiedBrokenLinks(audit) {
  const raw = asArray(audit?.brokenLinks || audit?.report?.brokenLinks);
  return raw.filter((b) => {
    if (!b || typeof b !== 'object') return false;
    if (b.unverified) return false;
    const status = Number(b.status);
    return status >= 400 && !BLOCKED_STATUSES.includes(status);
  });
}

export function brokenLinkCount(audit) {
  return verifiedBrokenLinks(audit).length;
}

/**
 * Crawl coverage, labelled accurately.
 * Discovered = pages crawled + queued URLs discovered but not crawled
 * (crawl limit / time budget). Robots-blocked URLs are excluded from
 * both sides and reported separately. This is coverage of DISCOVERED
 * URLs only — never a claim about the entire website, since pages the
 * crawler never discovered cannot be counted.
 * Returns null for old audits without crawl metadata ("not recorded").
 */
export function crawlCoverage(audit) {
  const meta = auditCrawlMeta(audit);
  if (!meta) return null;
  const crawled = Number(
    audit?.summary?.pagesCrawled ?? meta.pagesCrawled
    ?? (Array.isArray(audit?.pages) ? audit.pages.length : 0),
  ) || 0;
  const queued = Number(meta.queueRemaining ?? asArray(meta.queuedUrls).length) || 0;
  const discovered = Number(meta.discoveredUrls) > 0
    ? Number(meta.discoveredUrls)
    : crawled + queued;
  const percent = discovered > 0
    ? Math.min(100, Math.round((crawled / discovered) * 100))
    : 100;
  return {
    crawled,
    queued,
    discovered,
    percent,
    crawlLimit: meta.crawlLimit ?? null,
    robotsBlocked: Number(meta.robotsBlockedCount ?? asArray(meta.robotsBlocked).length) || 0,
    partial: Boolean(meta.partial) || queued > 0,
    label: `Crawl coverage: ${crawled} of ${discovered} discovered URLs crawled (${percent}%)`,
    definition: 'Coverage = pages crawled / discovered URLs (crawled + queued but not crawled). '
      + 'Robots-blocked URLs are excluded and shown separately. '
      + 'It is not a percentage of the entire website — undiscovered pages cannot be counted.',
  };
}

/* ------------------------------------------------------------------ CSV */

export const ISSUE_CSV_COLUMNS = [
  'severity', 'check_id', 'title', 'category', 'affected_url', 'found_on_url',
  'explanation', 'why_it_matters', 'recommended_fix', 'example', 'count',
  'reason', 'reason_detail', 'link_type', 'http_status', 'audit_date', 'website',
];

export function csvEscape(value) {
  let v = value == null ? '' : String(value);
  // Neutralize spreadsheet formula injection from audited-site text.
  if (/^[=+\-@\t\r]/.test(v)) v = `'${v}`;
  return /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

const severityOf = (issue) => String(issue?.priority || issue?.severity || 'warning').toLowerCase();

/**
 * Full issue list as CSV. Not Tested link issues are expanded to one
 * row per affected URL with its exact reason. UTF-8 BOM included so
 * Excel opens it correctly.
 */
export function buildIssuesCsv(audit, { website = '', auditDate = '' } = {}) {
  const site = website || audit?.url || audit?.websiteUrl || audit?.report?.url || '';
  const date = auditDate || audit?.createdAt || audit?.generatedAt
    || audit?.report?.generatedAt || audit?.date || '';
  const issues = asArray(audit?.issues || audit?.report?.issues);
  const rows = [ISSUE_CSV_COLUMNS.join(',')];
  const push = (cells) => rows.push(ISSUE_CSV_COLUMNS.map((c) => csvEscape(cells[c] ?? '')).join(','));

  let expandedLinks = 0;
  for (const issue of issues) {
    const base = {
      severity: severityOf(issue),
      check_id: issue?.checkId || '',
      title: resolveDisplayTitle(issue),
      category: issue?.category || '',
      affected_url: issue?.url || '',
      found_on_url: issue?.fromPage || '',
      explanation: issue?.explanation || issue?.description || '',
      why_it_matters: issue?.why || '',
      recommended_fix: issue?.solution || issue?.recommendation || issue?.fix || '',
      example: String(issue?.example || '').replace(/^example:\s*/i, ''),
      count: issue?.count ?? 1,
      reason: '',
      reason_detail: '',
      link_type: '',
      http_status: '',
      audit_date: date,
      website: site,
    };
    const links = asArray(issue?.links);
    if (links.length) {
      for (const link of links) {
        expandedLinks += 1;
        push({
          ...base,
          affected_url: link.url || base.affected_url,
          found_on_url: link.fromPage || '',
          count: 1,
          reason: link.reason || OLD_AUDIT_REASON,
          reason_detail: link.detail || '',
          link_type: link.type || '',
          http_status: link.status ?? 0,
        });
      }
    } else {
      push(base);
    }
  }

  // Old audits: unverified links exist in crawlMeta but were not attached
  // to the issue. Still export every affected URL with honest reason.
  if (expandedLinks === 0) {
    const links = unverifiedLinksOf(audit);
    for (const link of links) {
      push({
        severity: 'not-tested',
        check_id: 'links-unverified',
        title: 'Some links could not be verified',
        category: 'Links',
        affected_url: link.url,
        found_on_url: link.fromPage,
        explanation: 'This link could not be verified during the audit. It is Not Tested — not counted as broken and not passed.',
        why_it_matters: 'A timeout or blocked request can mean a slow/blocking server rather than a dead link.',
        recommended_fix: 'Open the link manually or re-run the audit; fix only links that truly return 4xx/5xx.',
        example: '',
        count: 1,
        reason: link.reason,
        reason_detail: link.detail,
        link_type: link.type,
        http_status: link.status,
        audit_date: date,
        website: site,
      });
    }
  }

  return `\uFEFF${rows.join('\r\n')}\r\n`;
}

export function issuesCsvFilename(audit, { website = '', auditDate = '' } = {}) {
  const site = website || audit?.url || audit?.websiteUrl || audit?.report?.url || 'website';
  const host = String(site).replace(/^https?:\/\//i, '').split('/')[0]
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'website';
  const dateRaw = auditDate || audit?.createdAt || audit?.generatedAt || audit?.report?.generatedAt || '';
  const d = dateRaw ? new Date(dateRaw) : new Date();
  const date = Number.isNaN(d.getTime()) ? new Date().toISOString().slice(0, 10) : d.toISOString().slice(0, 10);
  return `${host}-seo-issues-${date}.csv`;
}

/** Browser download helper for the CSV button. Returns the filename. */
export function downloadIssuesCsv(audit, opts = {}) {
  const csv = buildIssuesCsv(audit, opts);
  const filename = issuesCsvFilename(audit, opts);
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
  return filename;
}
