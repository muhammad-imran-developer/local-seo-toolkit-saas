// White-label PDF audit report generator (jsPDF) — Master SEO Audit format
// (Phase 5, 2026-12-26): cover page, executive-summary top-9, 32-element
// Master Scorecard (/10 RAG), per-element Analysis / Recommendations /
// Guidelines, manual-data sections, 90-day roadmap and conclusion, keeping
// every honesty section (score boxes, counts, partial-crawl banner +
// coverage + queued URLs, verified broken links, Not Tested + complete
// not-tested links, score explanation, recommended actions).
//
// jsPDF is imported dynamically inside the function so this module is safe to
// import during server-side rendering; the library only loads when a report
// is actually generated. With download:false it returns the PDF bytes, which
// also works in Node (sample-report generation / tests).
//
// Honesty rules: scores/counts are the saved audit's exact values, never
// recalculated here. The scorecard comes from the stored scorecard when
// present, else is derived from the stored score breakdown / issues and
// labelled approximate for older audits. Manual data is labelled Manual
// with source + date; missing data is Unavailable / Not Tested, never faked.

import { resolveDisplayTitle } from './seo/issue-labels.mjs';
import { crawlCoverage, unverifiedLinksOf, brokenLinkCount } from './reporting-exports.mjs';
import { buildScoreExplanation } from './score-explanation.mjs';
import { buildScorecard, SCORECARD_ELEMENTS, SCORECARD_GAPS } from './scorecard.mjs';
import { buildExecSummary, buildRoadmapPreview, ELEMENT_GUIDELINES } from './scorecard-insights.mjs';
import { MANUAL_SECTIONS } from './manual-data.mjs';
import { normalizeGbpFactors, gbpFactorScore, gbpMetricsList, GBP_MANUAL_LABEL } from './gbp-factors.mjs';

const NAVY = [15, 42, 74];
const NAVY_LIGHT = [27, 68, 112];
const ACCENT = [37, 99, 235];
const INK = [31, 41, 55];
const MUTED = [107, 114, 128];
const LINE = [229, 231, 235];
const RED = [220, 38, 38];
const AMBER = [217, 119, 6];
const GREEN = [22, 163, 74];
const BG_SOFT = [248, 250, 252];
const RAG_COLORS = { red: RED, amber: AMBER, green: GREEN };
const RAG_LABELS = { red: 'Red', amber: 'Amber', green: 'Green' };
const STATUS_LABELS = {
  measured: 'Measured', manual: 'Manual',
  unavailable: 'Unavailable', 'not-tested': 'Not Tested',
};

const PAGE_W = 210;
const PAGE_H = 297;
const MARGIN = 18;
const CONTENT_W = PAGE_W - MARGIN * 2;
const FOOTER_Y = PAGE_H - 12;
const BOTTOM = PAGE_H - 20;

// jsPDF helvetica is WinAnsi: map glyphs it cannot render to safe text.
const clean = (v) => String(v ?? '')
  .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
  .replace(/→/g, '>').replace(/[✓✔]/g, 'OK').replace(/[⚠✗✘]/g, '!')
  .replace(/≤/g, '<=').replace(/≥/g, '>=').replace(/÷/g, '/')
  .trim();
const wrapSafe = (v) => clean(v); // jsPDF splitTextToSize breaks long tokens itself

function slugify(v) {
  return clean(v).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'report';
}

function scoreColor(score) {
  if (score === null || score === undefined || Number.isNaN(Number(score))) return MUTED;
  const n = Number(score);
  if (n >= 80) return GREEN;
  if (n >= 50) return AMBER;
  return RED;
}

function formatDate(value) {
  const d = value ? new Date(value) : new Date();
  if (Number.isNaN(d.getTime())) return clean(value);
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
}

// Normalize issue priority across new (priority) and old (severity/status)
// audit records, without mutating the saved audit.
function normPriority(issue) {
  const p = clean(issue?.priority || issue?.severity || issue?.status).toLowerCase();
  if (['pass', 'passed', 'ok', 'good'].includes(p)) return 'passed';
  if (['critical', 'high', 'error'].includes(p)) return 'critical';
  if (['not-tested', 'not tested', 'not_tested', 'untested', 'not-available', 'not available'].includes(p)) return 'not-tested';
  return 'warning';
}

function classifyIssues(audit) {
  const issues = Array.isArray(audit?.issues) ? audit.issues : [];
  const critical = [];
  const warnings = [];
  const passed = [];
  const notTested = [];
  for (const issue of issues) {
    const p = normPriority(issue);
    if (p === 'passed') passed.push(issue);
    else if (p === 'critical') critical.push(issue);
    else if (p === 'not-tested') notTested.push(issue);
    else warnings.push(issue);
  }
  if (Array.isArray(audit?.passed)) passed.push(...audit.passed);
  if (Array.isArray(audit?.passes)) passed.push(...audit.passes);
  return { critical, warnings, passed, notTested };
}

function competitorRows(competitor, audit) {
  if (!competitor) return null;
  const list = Array.isArray(competitor)
    ? competitor
    : Array.isArray(competitor.competitors)
      ? competitor.competitors
      : [competitor];
  const rivals = list.filter((c) => c && typeof c === 'object');
  if (!rivals.length) return null;

  const metrics = [
    ['Overall score', 'overall'],
    ['Local SEO', 'local'],
    ['Technical SEO', 'technical'],
    ['On-page SEO', 'onPage'],
    ['Content', 'content'],
  ];
  const scoreOf = (obj, key) => {
    const v = obj?.scores?.[key] ?? obj?.[key] ?? obj?.metrics?.[key];
    return v === undefined || v === null || v === '' ? '—' : String(Math.round(Number(v)) || v);
  };
  const hasAnyScore = rivals.some((r) => metrics.some(([, k]) => scoreOf(r, k) !== '—'));

  if (hasAnyScore) {
    return {
      headers: ['Metric', 'Your website', ...rivals.map((r) => clean(r.name || r.url || 'Competitor'))],
      rows: metrics.map(([label, key]) => [
        label,
        scoreOf(audit, key),
        ...rivals.map((r) => scoreOf(r, key)),
      ]),
    };
  }

  const first = rivals[0];
  const data = first.metrics || first.data || first.comparison;
  if (data && typeof data === 'object') {
    return {
      headers: ['Metric', 'Your website', clean(first.name || first.url || 'Competitor')],
      rows: Object.entries(data).map(([k, v]) => {
        if (v && typeof v === 'object') {
          return [k, clean(v.you ?? v.site ?? v.own ?? '—'), clean(v.competitor ?? v.them ?? v.rival ?? '—')];
        }
        return [k, '—', clean(v)];
      }),
    };
  }
  return null;
}

// Scorecard for the PDF: stored scorecard wins (it was saved with the audit
// and updated when manual data was saved); otherwise derive from the stored
// breakdown/issues. Older audits without either get an approximate label.
function pdfScorecard(audit, normalizedIssues) {
  if (audit?.scorecard?.elements?.length) {
    return { scorecard: audit.scorecard, approximate: audit.scorecard.derivedFrom === 'stored-issues' };
  }
  const scorecard = buildScorecard({
    issues: normalizedIssues,
    scoreBreakdown: audit?.scoreBreakdown || null,
    manualData: audit?.manualData || null,
  });
  return { scorecard, approximate: scorecard.derivedFrom !== 'score-breakdown' };
}

const truncate = (v, n) => {
  const s = clean(v);
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
};

/**
 * Generate a Master-format multi-page A4 PDF audit report.
 * Input: { reportTitle, companyName, logoUrl, contact, audit, clientName /
 * preparedFor, industry, location, preparedBy, websiteUrl, competitor,
 * gbpAudit (optional GBP record with gbpFactors/gbpMetrics), download }.
 * @returns {Promise<string|{filename:string,pages:number,arrayBuffer:ArrayBuffer,scorecard:object}>}
 */
export async function generateReportPdf(input = {}) {
  const {
    reportTitle = 'Local SEO Audit Report',
    companyName = 'Local SEO Toolkit',
    logoUrl = '',
    contact = '',
    audit = {},
    clientName = '',
    preparedFor = '',
    industry = '',
    location = '',
    preparedBy = '',
    websiteUrl = '',
    competitor = null,
    gbpAudit = null,
    download = true,
  } = input || {};

  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });

  const site = clean(websiteUrl || audit.url || audit.websiteUrl || audit.finalUrl || audit.startUrl);
  const client = clean(preparedFor || clientName || audit.clientName || audit.businessName);
  const industryText = clean(industry || audit.industry);
  const locationText = clean(location || audit.location || audit.city);
  const preparedByText = clean(preparedBy || companyName) || 'Local SEO Toolkit';
  const auditDateRaw = audit.createdAt || audit.date || audit.generatedAt || audit.report?.generatedAt;
  const dateText = formatDate(auditDateRaw);
  const reportDate = new Date();
  const generatedText = formatDate(reportDate);
  const revisitText = formatDate(new Date(reportDate.getTime() + 90 * 24 * 60 * 60 * 1000));
  const scores = audit.scores || {};
  const { critical, warnings, passed, notTested } = classifyIssues(audit);
  const normalizedIssues = (Array.isArray(audit.issues) ? audit.issues : [])
    .map((i) => ({ ...i, priority: normPriority(i) }));
  const auditForInsights = { ...audit, issues: normalizedIssues };
  const { scorecard, approximate: scorecardApproximate } = pdfScorecard(audit, normalizedIssues);
  const logoData = await loadLogoDataUrl(logoUrl);

  let y = 0;
  const setColor = (rgb) => doc.setTextColor(rgb[0], rgb[1], rgb[2]);
  const setFill = (rgb) => doc.setFillColor(rgb[0], rgb[1], rgb[2]);
  const setDraw = (rgb) => doc.setDrawColor(rgb[0], rgb[1], rgb[2]);

  function headerBand() {
    setFill(NAVY);
    doc.rect(0, 0, PAGE_W, 34, 'F');
    setFill(ACCENT);
    doc.rect(0, 34, PAGE_W, 1.2, 'F');

    let textX = MARGIN;
    if (logoData) {
      try {
        const props = doc.getImageProperties(logoData);
        const h = 14;
        const w = Math.min(42, (props.width / props.height) * h);
        doc.addImage(logoData, props.fileType || 'PNG', MARGIN, 8, w, h);
        textX = MARGIN + w + 5;
      } catch {
        textX = MARGIN; // fall back to text branding
      }
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15);
    setColor([255, 255, 255]);
    doc.text(doc.splitTextToSize(wrapSafe(companyName) || 'Local SEO Toolkit', PAGE_W - MARGIN - textX - 42)[0], textX, 15);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    setColor([191, 219, 254]);
    const lines = contactLines(contact);
    doc.text(doc.splitTextToSize(lines.length ? lines.join('  ·  ') : 'Local SEO audit & reporting', PAGE_W - MARGIN - textX - 42)[0], textX, 21.5);

    doc.setFontSize(8.5);
    setColor([147, 197, 253]);
    doc.text(dateText, PAGE_W - MARGIN, 15, { align: 'right' });
    if (audit.type) {
      doc.text(clean(audit.type).replace(/[-_]/g, ' ').toUpperCase(), PAGE_W - MARGIN, 21.5, { align: 'right' });
    }
    y = 46;
  }

  function continuationHeader() {
    setFill(NAVY);
    doc.rect(0, 0, PAGE_W, 13, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    setColor([255, 255, 255]);
    doc.text(clean(companyName) || 'Local SEO Toolkit', MARGIN, 8.5);
    doc.setFont('helvetica', 'normal');
    setColor([191, 219, 254]);
    doc.text(clean(reportTitle), PAGE_W - MARGIN, 8.5, { align: 'right' });
    y = 22;
  }

  function ensureSpace(height) {
    if (y + height > BOTTOM) {
      doc.addPage();
      continuationHeader();
    }
  }

  function sectionTitle(text, color = NAVY) {
    ensureSpace(14);
    y += 4;
    setFill(color);
    doc.rect(MARGIN, y - 4.2, 2.2, 6.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    setColor(NAVY);
    doc.text(text, MARGIN + 5, y + 1);
    y += 7;
    setDraw(LINE);
    doc.setLineWidth(0.3);
    doc.line(MARGIN, y, PAGE_W - MARGIN, y);
    y += 5;
  }

  function subTitle(text, color = NAVY_LIGHT) {
    ensureSpace(10);
    y += 2;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    setColor(color);
    doc.splitTextToSize(clean(text), CONTENT_W).forEach((line) => {
      ensureSpace(6);
      doc.text(line, MARGIN, y);
      y += 5.2;
    });
    y += 1;
  }

  function paragraph(text, { size = 10, color = INK, style = 'normal', gap = 2.5, indent = 0 } = {}) {
    const value = clean(text);
    if (!value) return;
    doc.setFont('helvetica', style);
    doc.setFontSize(size);
    setColor(color);
    const lines = doc.splitTextToSize(wrapSafe(value), CONTENT_W - indent);
    const lineH = size * 0.46;
    for (const line of lines) {
      ensureSpace(lineH + 1);
      doc.text(line, MARGIN + indent, y);
      y += lineH;
    }
    y += gap;
  }

  // "Label: text" with the label bold, wrapped as one block.
  function labelled(label, text, { size = 9.5, color = INK, indent = 0, gap = 2 } = {}) {
    const value = clean(text);
    if (!value) return;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(size);
    const labelW = doc.getTextWidth(`${label}: `);
    doc.setFont('helvetica', 'normal');
    const lines = doc.splitTextToSize(wrapSafe(value), CONTENT_W - indent - labelW);
    const lineH = size * 0.46;
    lines.forEach((line, i) => {
      ensureSpace(lineH + 1);
      if (i === 0) {
        doc.setFont('helvetica', 'bold');
        setColor(NAVY);
        doc.text(`${label}:`, MARGIN + indent, y);
        doc.setFont('helvetica', 'normal');
      }
      setColor(color);
      doc.text(line, MARGIN + indent + labelW, y);
      y += lineH;
    });
    y += gap;
  }

  function bullet(text, color = ACCENT, { size = 10, indent = 0 } = {}) {
    const value = clean(text);
    if (!value) return;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(size);
    const lines = doc.splitTextToSize(wrapSafe(value), CONTENT_W - 8 - indent);
    const lineH = size * 0.48;
    lines.forEach((line, i) => {
      ensureSpace(lineH + 1.2);
      if (i === 0) {
        setFill(color);
        doc.circle(MARGIN + indent + 1.6, y - 1.2, 1.1, 'F');
      }
      setColor(INK);
      doc.text(line, MARGIN + indent + 6, y);
      y += lineH;
    });
    y += 1.2;
  }

  function numberedList(items, { size = 10 } = {}) {
    items.forEach((item, i) => {
      const text = typeof item === 'string' ? item : item.title;
      const detail = typeof item === 'string' ? '' : clean(item.detail);
      const why = typeof item === 'string' ? '' : clean(item.why);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(size);
      const headLines = doc.splitTextToSize(wrapSafe(text), CONTENT_W - 11);
      headLines.forEach((line, li) => {
        ensureSpace(6);
        if (li === 0) {
          setFill(NAVY);
          doc.circle(MARGIN + 3, y - 1.4, 3, 'F');
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(8);
          setColor([255, 255, 255]);
          doc.text(String(i + 1), MARGIN + 3, y - 0.1, { align: 'center' });
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(size);
        }
        setColor(INK);
        doc.text(line, MARGIN + 9, y);
        y += size * 0.48;
      });
      if (detail) paragraph(detail, { size: size - 0.5, indent: 9, gap: 1 });
      if (why) paragraph(why, { size: size - 1, color: MUTED, style: 'italic', indent: 9, gap: 2 });
      else y += 1.2;
    });
  }

  /* ================= Cover page ================= */
  headerBand();

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(21);
  setColor(NAVY);
  doc.splitTextToSize(clean(reportTitle) || 'Local SEO Audit Report', CONTENT_W)
    .forEach((line) => { doc.text(line, MARGIN, y); y += 8.5; });
  y += 1;
  if (site) paragraph(`Website: ${site}`, { size: 11, color: NAVY_LIGHT, style: 'bold', gap: 3 });

  // Cover detail table: Prepared For / Industry / Location / Prepared By /
  // Audit Date / Report Date.
  const coverRows = [
    ['Prepared For', client || 'Not provided'],
    ['Industry', industryText || 'Not provided'],
    ['Location', locationText || 'Not provided'],
    ['Prepared By', preparedByText],
    ['Audit Date', dateText],
    ['Report Date', generatedText],
  ];
  const coverLabelW = 38;
  coverRows.forEach(([label, value], i) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10.5);
    const valueLines = doc.splitTextToSize(wrapSafe(value), CONTENT_W - coverLabelW - 6);
    const rowH = Math.max(7.5, valueLines.length * 5 + 2.5);
    ensureSpace(rowH + 1);
    setFill(i % 2 === 0 ? BG_SOFT : [255, 255, 255]);
    setDraw(LINE);
    doc.setLineWidth(0.25);
    doc.rect(MARGIN, y, CONTENT_W, rowH, 'FD');
    doc.line(MARGIN + coverLabelW, y, MARGIN + coverLabelW, y + rowH);
    doc.setFont('helvetica', 'bold');
    setColor(NAVY);
    doc.text(label, MARGIN + 3, y + 5.2);
    doc.setFont('helvetica', 'normal');
    setColor(INK);
    valueLines.forEach((line, li) => doc.text(line, MARGIN + coverLabelW + 3, y + 5.2 + li * 5));
    y += rowH;
  });
  y += 4;

  const coverage = crawlCoverage(audit);
  const metaForLimit = audit.crawlMeta || audit.report?.crawlMeta || null;
  const pagesCrawledEarly = audit.summary?.pagesCrawled ?? metaForLimit?.pagesCrawled
    ?? (Array.isArray(audit.pages) ? audit.pages.length : null);
  paragraph(
    `Crawl limit: ${metaForLimit?.crawlLimit ?? 'not recorded (older audit)'} page(s)`
    + ` · Pages crawled: ${pagesCrawledEarly ?? 'not recorded'}`
    + (coverage ? ` · ${coverage.label}` : ' · Crawl coverage: not recorded (older audit)'),
    { size: 10.5, color: NAVY_LIGHT, style: 'bold', gap: 3 },
  );

  // Confidentiality note.
  {
    const note = `Confidential: this report was prepared solely for ${client || 'the client named above'}`
      + ` by ${preparedByText}. Please do not distribute it outside your organisation without permission. `
      + 'Scores and findings cover only the pages actually crawled (see crawl coverage below); '
      + 'manually entered data is labelled Manual with its source and date, and anything that could not '
      + 'be measured is labelled Unavailable or Not Tested — never estimated.';
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    const noteLines = doc.splitTextToSize(note, CONTENT_W - 8);
    const noteH = noteLines.length * 4.4 + 6;
    ensureSpace(noteH + 4);
    setFill(BG_SOFT);
    setDraw(LINE);
    doc.setLineWidth(0.3);
    doc.roundedRect(MARGIN, y, CONTENT_W, noteH, 2, 2, 'FD');
    setColor(MUTED);
    noteLines.forEach((line, i) => doc.text(line, MARGIN + 4, y + 5.5 + i * 4.4));
    y += noteH + 5;
  }

  /* ---------------- Score boxes + counts ---------------- */
  const scoreDefs = [
    ['Overall', scores.overall],
    ['Local SEO', scores.local],
    ['Technical', scores.technical],
    ['On-Page', scores.onPage],
    ['Content', scores.content],
  ];
  ensureSpace(34);
  const gap = 3;
  const boxW = (CONTENT_W - gap * (scoreDefs.length - 1)) / scoreDefs.length;
  const boxH = 26;
  scoreDefs.forEach(([label, value], i) => {
    const x = MARGIN + i * (boxW + gap);
    const has = value !== undefined && value !== null && value !== '' && Number.isFinite(Number(value));
    const color = has ? scoreColor(value) : MUTED;
    setFill(BG_SOFT);
    setDraw(LINE);
    doc.setLineWidth(0.3);
    doc.roundedRect(x, y, boxW, boxH, 2, 2, 'FD');
    setFill(color);
    doc.roundedRect(x, y, boxW, 2.2, 1, 1, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(17);
    setColor(color);
    doc.text(has ? String(Math.round(Number(value))) : '—', x + boxW / 2, y + 13, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    setColor(MUTED);
    doc.text(has ? '/ 100' : 'not scored', x + boxW / 2, y + 17.5, { align: 'center' });
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    setColor(NAVY);
    doc.text(label.toUpperCase(), x + boxW / 2, y + 22.5, { align: 'center' });
  });
  y += boxH + 6;

  ensureSpace(12);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  setColor(RED);
  doc.text(`${critical.length} critical`, MARGIN, y);
  setColor(AMBER);
  doc.text(`${warnings.length} warnings`, MARGIN + 38, y);
  setColor(GREEN);
  doc.text(`${passed.length} passed`, MARGIN + 76, y);
  setColor(MUTED);
  doc.text(`${notTested.length} not tested`, MARGIN + 112, y);
  y += 6;

  ensureSpace(14);
  setFill(critical.length ? [254, 242, 242] : BG_SOFT);
  setDraw(critical.length ? RED : LINE);
  doc.setLineWidth(0.4);
  doc.roundedRect(MARGIN, y, CONTENT_W, 11, 2, 2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  setColor(NAVY);
  const localScore = scores.local;
  doc.text(
    `Local SEO score: ${localScore != null && Number.isFinite(Number(localScore)) ? `${Math.round(Number(localScore))}/100` : 'not scored'}`,
    MARGIN + 4, y + 7.2,
  );
  setColor(critical.length ? RED : GREEN);
  doc.text(
    critical.length ? `${critical.length} critical issue(s) need attention` : 'No critical issues',
    PAGE_W - MARGIN - 4, y + 7.2, { align: 'right' },
  );
  y += 16;

  /* -------- Partial crawl banner + coverage + verified broken -------- */
  const crawlMeta = audit.crawlMeta || audit.report?.crawlMeta || {};
  const pagesCrawled = audit.summary?.pagesCrawled ?? crawlMeta.pagesCrawled
    ?? (Array.isArray(audit.pages) ? audit.pages.length : null);
  const queuedUrls = Array.isArray(crawlMeta.queuedUrls) ? crawlMeta.queuedUrls : [];
  const queueRemaining = crawlMeta.queueRemaining ?? queuedUrls.length;
  if (crawlMeta.partial) {
    const reasons = (crawlMeta.partialReasons || []).join('; ');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    const bannerLines = doc.splitTextToSize(
      `${coverage ? `${coverage.label}. ` : ''}${pagesCrawled ?? '?'} page(s) were crawled and ${queueRemaining} queued URL(s) were not crawled`
      + `${reasons ? ` (${reasons})` : ''}. Scores and issues in this report cover only the crawled pages; `
      + 'uncrawled pages are Not Tested, not passed.',
      CONTENT_W - 8,
    );
    const bannerH = 12 + bannerLines.length * 4.6 + 3;
    ensureSpace(bannerH + 6);
    setFill([254, 243, 199]);
    setDraw(AMBER);
    doc.setLineWidth(0.4);
    const bannerY = y;
    doc.roundedRect(MARGIN, bannerY, CONTENT_W, bannerH, 2, 2, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    setColor([146, 64, 14]);
    doc.text('PARTIAL CRAWL — the entire website was NOT audited', MARGIN + 4, bannerY + 7);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    setColor(INK);
    bannerLines.forEach((line, i) => doc.text(line, MARGIN + 4, bannerY + 13 + i * 4.6));
    y = bannerY + bannerH + 5;
    if (queuedUrls.length) {
      paragraph(`Uncrawled queued URLs (${queueRemaining} total, showing ${Math.min(queuedUrls.length, 20)}):`,
        { size: 9.5, style: 'bold', gap: 1 });
      queuedUrls.slice(0, 20).forEach((u) => paragraph(clean(u), { size: 8.5, color: MUTED, indent: 6, gap: 0.8 }));
      if (queueRemaining > 20) {
        paragraph(`…and ${queueRemaining - 20} more queued URL(s) not crawled.`, { size: 9, color: MUTED, indent: 6, gap: 3 });
      }
    }
  } else if (coverage) {
    paragraph(`${coverage.label}${queueRemaining ? `, ${queueRemaining} queued URL(s) not crawled` : ' — complete crawl of discovered URLs'}.`,
      { size: 10, color: NAVY_LIGHT, style: 'bold', gap: 1.5 });
  } else if (pagesCrawled != null) {
    paragraph(`Pages crawled: ${pagesCrawled}. Crawl coverage: not recorded (older audit).`,
      { size: 9.5, color: MUTED, gap: 3 });
  }
  if (coverage) {
    paragraph(
      `${coverage.definition}${coverage.robotsBlocked ? ` ${coverage.robotsBlocked} URL(s) were blocked by robots.txt and excluded.` : ''}`,
      { size: 8.5, color: MUTED, gap: 3 },
    );
  }
  paragraph(
    `Verified broken links: ${brokenLinkCount(audit)} (Not Tested links below are never counted as broken).`,
    { size: 9.5, color: MUTED, gap: 3 },
  );

  /* ================= Executive Summary (top-9) ================= */
  sectionTitle('Executive Summary');
  const summaryText = typeof audit.summary === 'string'
    ? audit.summary
    : clean(audit.summary?.text || audit.summary?.description);
  if (summaryText) paragraph(summaryText, { size: 10.5 });
  paragraph(
    'The nine priorities below are derived from this audit\'s real issues and Master Scorecard '
    + '(critical issues and biggest point losses first, then warnings and the weakest scored '
    + 'elements, then the currently Unavailable / Not Tested elements to measure and build out).',
    { size: 9.5, color: MUTED },
  );
  const exec = buildExecSummary(auditForInsights, scorecard);
  const execBuckets = [
    ['Fix These First', exec.fixFirst, RED, 'No critical or high-impact issues were found in this audit.'],
    ['Fix These Next', exec.fixNext, AMBER, 'No further warnings or weak scored elements — maintain what is working.'],
    ['Build This Out', exec.buildOut, ACCENT, 'Every scorecard element is measured; keep building on the strengths above.'],
  ];
  for (const [title, items, color, emptyText] of execBuckets) {
    subTitle(title, color);
    if (items.length) {
      numberedList(items.map((a) => ({
        title: `${a.title}${a.priority && a.priority !== 'build' ? ` [${clean(a.priority).toUpperCase()}]` : ''}`
          + `${a.count > 1 ? ` (${a.count} affected)` : ''}`,
        detail: a.detail, why: a.why,
      })), { size: 10 });
    } else {
      paragraph(emptyText, { size: 10, color: GREEN });
    }
  }

  /* ================= Master Scorecard (32 elements) ================= */
  sectionTitle('Master Scorecard — 32 Elements');
  paragraph(
    'Each element is scored /10: Measured elements score 10 x (points earned / points possible) '
    + 'across their mapped checks that actually ran; Not Tested checks are excluded from both sides. '
    + 'Manual elements score only from an explicitly entered manual score with source + date. '
    + 'Unavailable and Not Tested elements have no score — they are never given a fake /10. '
    + 'RAG: Red below 4, Amber 4–7.9, Green 8 and above. Group averages use scored elements only. '
    + 'Template group weights are shown for layout only and do not change the overall score formula '
    + '(30% Technical + 30% On-Page + 20% Content + 20% Local).',
    { size: 9.5, color: MUTED },
  );
  if (scorecardApproximate) {
    paragraph(
      'Note: this is an older audit without a stored score breakdown, so the scorecard below is '
      + 'derived approximately from its stored issues and labelled approximate. Re-run the audit '
      + 'for exact measured element scores.',
      { size: 9.5, color: AMBER, style: 'bold' },
    );
  }
  paragraph(
    `${scorecard.scoredElements} of ${scorecard.totalElements} elements scored; `
    + `${scorecard.totalElements - scorecard.scoredElements} Unavailable / Not Tested / manual-without-score.`,
    { size: 10, color: NAVY_LIGHT, style: 'bold', gap: 3 },
  );

  const scCols = [
    { label: 'Element', w: 92 },
    { label: 'Score', w: 22 },
    { label: 'RAG', w: 24 },
    { label: 'Status', w: CONTENT_W - 92 - 22 - 24 },
  ];
  const scX = (i) => MARGIN + scCols.slice(0, i).reduce((s, c) => s + c.w, 0);

  function scorecardHeaderRow() {
    ensureSpace(9);
    setFill(NAVY);
    setDraw(LINE);
    doc.setLineWidth(0.25);
    doc.rect(MARGIN, y, CONTENT_W, 7.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    setColor([255, 255, 255]);
    scCols.forEach((c, i) => doc.text(c.label, scX(i) + 2.5, y + 5.2));
    y += 7.5;
  }

  const elementById = new Map((scorecard.elements || []).map((e) => [e.id, e]));
  for (const group of scorecard.groups || []) {
    ensureSpace(18);
    y += 3;
    setFill(NAVY_LIGHT);
    doc.rect(MARGIN, y, CONTENT_W, 8.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    setColor([255, 255, 255]);
    doc.text(`${group.number}  ${group.title}`, MARGIN + 3, y + 5.8);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    const groupAvg = group.scorePercent != null
      ? `Group average ${group.scorePercent}% (${group.scoredCount}/${group.elementCount} scored)`
      : `No scored elements (0/${group.elementCount})`;
    doc.text(`${groupAvg} · template weight ${group.templateWeight}`, PAGE_W - MARGIN - 3, y + 5.8, { align: 'right' });
    y += 8.5;
    scorecardHeaderRow();
    (group.elements || []).forEach((id, idx) => {
      const e = elementById.get(id);
      if (!e) return;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      const titleLines = doc.splitTextToSize(`${e.id}  ${e.title}`, scCols[0].w - 5);
      const rowH = Math.max(7, titleLines.length * 4.6 + 2.6);
      if (y + rowH > BOTTOM) {
        doc.addPage();
        continuationHeader();
        scorecardHeaderRow();
      }
      setFill(idx % 2 === 0 ? [255, 255, 255] : BG_SOFT);
      setDraw(LINE);
      doc.setLineWidth(0.25);
      doc.rect(MARGIN, y, CONTENT_W, rowH, 'FD');
      for (let i = 1; i < scCols.length; i += 1) doc.line(scX(i), y, scX(i), y + rowH);
      setColor(INK);
      titleLines.forEach((line, li) => doc.text(line, scX(0) + 2.5, y + 5 + li * 4.6));
      doc.setFont('helvetica', 'bold');
      setColor(e.rag ? RAG_COLORS[e.rag] : MUTED);
      doc.text(e.score != null ? `${e.score} / 10` : '—', scX(1) + 2.5, y + 5);
      if (e.rag) {
        setFill(RAG_COLORS[e.rag]);
        doc.circle(scX(2) + 4, y + 3.8, 1.8, 'F');
        setColor(RAG_COLORS[e.rag]);
        doc.text(RAG_LABELS[e.rag], scX(2) + 8, y + 5);
      } else {
        doc.setFont('helvetica', 'normal');
        setColor(MUTED);
        doc.text('Not scored', scX(2) + 2.5, y + 5);
      }
      doc.setFont('helvetica', 'normal');
      setColor(e.status === 'measured' ? GREEN : e.status === 'manual' ? ACCENT : MUTED);
      doc.text(STATUS_LABELS[e.status] || clean(e.status), scX(3) + 2.5, y + 5);
      y += rowH;
    });
    y += 2;
  }

  subTitle('Template numbering gaps (kept, not renumbered)');
  (scorecard.gaps?.length ? scorecard.gaps : SCORECARD_GAPS)
    .forEach((g) => bullet(`${g.id}: ${g.note}`, MUTED, { size: 9.5 }));

  /* ================= Detailed sections per group / element ================= */
  const defById = new Map(SCORECARD_ELEMENTS.map((d) => [d.id, d]));
  const issuesByCheck = new Map();
  for (const issue of normalizedIssues) {
    if (!issue.checkId) continue;
    if (!issuesByCheck.has(issue.checkId)) issuesByCheck.set(issue.checkId, []);
    issuesByCheck.get(issue.checkId).push(issue);
  }
  const manualData = (audit.manualData && typeof audit.manualData === 'object') ? audit.manualData : {};
  const manualSectionByKey = new Map(MANUAL_SECTIONS.map((s) => [s.key, s]));

  function manualEntryText(key) {
    const entry = manualData[key];
    if (!entry || typeof entry !== 'object') return null;
    const section = manualSectionByKey.get(key);
    const labelFor = (name) => section?.fields.find((f) => f.name === name)?.label || name;
    const metrics = Object.entries(entry)
      .filter(([k, v]) => !['score', 'source', 'date', 'note'].includes(k) && v !== null && v !== undefined && v !== '')
      .map(([k, v]) => `${labelFor(k)}: ${v}`);
    return {
      score: typeof entry.score === 'number' ? entry.score : null,
      source: clean(entry.source), date: clean(entry.date), note: clean(entry.note),
      metrics,
    };
  }

  for (const group of scorecard.groups || []) {
    sectionTitle(`Section ${group.number} — ${group.title} (Detailed Analysis)`);
    for (const id of group.elements || []) {
      const e = elementById.get(id);
      if (!e) continue;
      const def = defById.get(id) || {};
      // Element heading band.
      ensureSpace(12);
      y += 2;
      setFill(BG_SOFT);
      setDraw(LINE);
      doc.setLineWidth(0.3);
      doc.roundedRect(MARGIN, y, CONTENT_W, 9, 1.5, 1.5, 'FD');
      setFill(e.rag ? RAG_COLORS[e.rag] : MUTED);
      doc.rect(MARGIN, y, 2.2, 9, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      setColor(NAVY);
      doc.text(`${e.id}  ${e.title}`, MARGIN + 5, y + 6);
      doc.setFontSize(9.5);
      setColor(e.rag ? RAG_COLORS[e.rag] : MUTED);
      doc.text(
        `${e.score != null ? `${e.score}/10 · ${RAG_LABELS[e.rag]}` : 'No score'} · ${STATUS_LABELS[e.status] || e.status}`,
        PAGE_W - MARGIN - 3, y + 6, { align: 'right' },
      );
      y += 12;

      const mappedIssues = (def.checks || []).flatMap((cid) => issuesByCheck.get(cid) || []);
      const byPriority = (p) => mappedIssues.filter((i) => i.priority === p);
      const testedChecks = (e.checks || []).filter((c) => c.tested).length;
      const totalChecks = (e.checks || []).length;

      // Analysis: findings + evidence counts + issue evidence.
      const analysisParts = [...(e.findings || [])];
      if (totalChecks) {
        analysisParts.push(
          `Evidence: ${testedChecks} of ${totalChecks} mapped check(s) ran; `
          + `${byPriority('critical').length} critical, ${byPriority('warning').length} warning, `
          + `${byPriority('passed').length} passed, ${byPriority('not-tested').length} not-tested issue(s) mapped to this element.`,
        );
      }
      labelled('Analysis', analysisParts.join(' ') || 'No findings recorded for this element.');
      if (e.calculation) paragraph(`Calculation: ${e.calculation}`, { size: 8.5, color: MUTED, indent: 4, gap: 1.5 });
      if (e.note) paragraph(e.note, { size: 8.5, color: MUTED, style: 'italic', indent: 4, gap: 1.5 });

      const failing = [...byPriority('critical'), ...byPriority('warning')];
      failing.slice(0, 4).forEach((issue) => {
        bullet(
          `[${issue.priority.toUpperCase()}] ${clean(resolveDisplayTitle(issue))}`
          + `${clean(issue.url) ? ` — ${clean(issue.url)}` : ''}`
          + `${issue.count > 1 ? ` (${issue.count} affected)` : ''}`
          + `${clean(issue.explanation || issue.description) ? `: ${truncate(issue.explanation || issue.description, 240)}` : ''}`,
          issue.priority === 'critical' ? RED : AMBER, { size: 9, indent: 4 },
        );
      });
      if (failing.length > 4) {
        paragraph(`…and ${failing.length - 4} more mapped issue(s) in the Critical Issues / Warnings sections below.`,
          { size: 8.5, color: MUTED, indent: 10, gap: 2 });
      }

      // Manual data for this element, labelled with source/date.
      if (def.manualKey) {
        const manual = manualEntryText(def.manualKey);
        if (manual && (manual.score != null || manual.metrics.length || manual.note)) {
          labelled('Manual data',
            `${manual.score != null ? `Manual score ${manual.score}/10. ` : 'Metrics entered without a manual score (no score invented). '}`
            + `${manual.metrics.length ? `${manual.metrics.join('; ')}. ` : ''}`
            + `${manual.note ? `${manual.note} ` : ''}`
            + `(Source: ${manual.source || 'not recorded'}; Date: ${manual.date || 'not recorded'}; manually entered, not measured by the crawler.)`,
            { size: 9.5 });
        } else if (e.status === 'unavailable' || e.status === 'manual') {
          labelled('Manual data',
            `Unavailable — no manual data entered for this element yet. ${def.manualHint || ''}`,
            { size: 9.5, color: MUTED });
        }
      }

      // Recommendations: fixes from mapped issues, else honest next step.
      const fixes = [];
      const seenFix = new Set();
      for (const issue of failing) {
        const fix = clean(issue.solution || issue.recommendation || issue.fix);
        if (fix && !seenFix.has(fix.toLowerCase())) { seenFix.add(fix.toLowerCase()); fixes.push(fix); }
      }
      if (fixes.length) {
        labelled('Recommendations', fixes.slice(0, 5).join(' '));
        if (fixes.length > 5) {
          paragraph(`Plus ${fixes.length - 5} further fix(es) in the Recommended Actions section.`,
            { size: 8.5, color: MUTED, indent: 4, gap: 2 });
        }
      } else if (e.score != null && e.score >= 8) {
        labelled('Recommendations', 'This element is in good shape — maintain it and re-check after site changes.');
      } else if (e.score == null) {
        labelled('Recommendations',
          `Measure this element first (${STATUS_LABELS[e.status] || e.status}): ${def.manualHint || 're-run the audit with the missing input, then optimise.'}`);
      } else {
        labelled('Recommendations', ELEMENT_GUIDELINES[e.id] || 'Improve the mapped checks listed in the analysis above.');
      }

      // Guidelines (static best practice).
      if (ELEMENT_GUIDELINES[e.id]) labelled('Guidelines', ELEMENT_GUIDELINES[e.id], { color: MUTED });
      y += 2;
    }
  }

  /* ================= Manual & unavailable data summary ================= */
  sectionTitle('Manual Data & Unavailable Data');
  paragraph(
    'Data the crawler cannot measure (backlinks/authority, social, AI visibility, Core Web Vitals, '
    + 'SERP features, cannibalization, competitor gaps) is only ever shown from manual entry with '
    + 'source + date. Anything not entered is Unavailable — it is not estimated.',
    { size: 9.5, color: MUTED },
  );
  for (const section of MANUAL_SECTIONS) {
    const manual = manualEntryText(section.key);
    const element = elementById.get(section.element);
    if (manual && (manual.score != null || manual.metrics.length || manual.note)) {
      bullet(
        `${section.element} ${section.title} — Manual`
        + `${manual.score != null ? `, score ${manual.score}/10` : ', metrics only (no score)'}`
        + ` (source: ${manual.source || 'not recorded'}, date: ${manual.date || 'not recorded'})`
        + `${manual.metrics.length ? `: ${manual.metrics.join('; ')}` : ''}`
        + `${manual.note ? ` — ${manual.note}` : ''}`,
        ACCENT, { size: 9.5 },
      );
    } else {
      bullet(
        `${section.element} ${section.title} — Unavailable (no manual data entered`
        + `${element?.status === 'measured' ? '; website-side measured score shown in the scorecard' : ''}).`,
        MUTED, { size: 9.5 },
      );
    }
  }

  /* -------- GBP manual checklist (24 factors + 11 metrics), if present -------- */
  const gbpSource = audit.gbpFactors ? audit : (gbpAudit?.gbpFactors ? gbpAudit : null);
  if (gbpSource) {
    const factors = normalizeGbpFactors(gbpSource.gbpFactors);
    const factorScore = gbpFactorScore(factors);
    const metrics = gbpMetricsList(gbpSource.gbpMetrics || {});
    sectionTitle('Google Business Profile — Manual Checklist (24 GMB Factors)');
    paragraph(
      `${GBP_MANUAL_LABEL}. Manual checklist score: `
      + `${factorScore.score != null ? `${factorScore.score}/100` : 'not scored'} `
      + `(${factorScore.yes} YES / ${factorScore.no} NO / ${factorScore.notChecked} Not Checked; `
      + 'Not Checked excluded from the score).',
      { size: 10, color: NAVY_LIGHT, style: 'bold' },
    );
    factors.forEach((f, i) => {
      ensureSpace(8);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      const noteLines = f.notes ? doc.splitTextToSize(f.notes, 62) : [];
      const rowH = Math.max(6.5, noteLines.length * 4.4 + 2.2);
      if (y + rowH > BOTTOM) { doc.addPage(); continuationHeader(); }
      setFill(i % 2 === 0 ? [255, 255, 255] : BG_SOFT);
      setDraw(LINE);
      doc.setLineWidth(0.25);
      doc.rect(MARGIN, y, CONTENT_W, rowH, 'FD');
      doc.line(MARGIN + 82, y, MARGIN + 82, y + rowH);
      doc.line(MARGIN + 108, y, MARGIN + 108, y + rowH);
      setColor(INK);
      doc.text(doc.splitTextToSize(`${i + 1}. ${f.label}`, 78)[0], MARGIN + 2.5, y + 4.6);
      doc.setFont('helvetica', 'bold');
      setColor(f.status === 'yes' ? GREEN : f.status === 'no' ? RED : MUTED);
      doc.text(f.status === 'yes' ? 'YES' : f.status === 'no' ? 'NO' : 'Not Checked', MARGIN + 84.5, y + 4.6);
      doc.setFont('helvetica', 'normal');
      setColor(MUTED);
      noteLines.forEach((line, li) => doc.text(line, MARGIN + 110.5, y + 4.6 + li * 4.4));
      y += rowH;
    });
    y += 3;
    subTitle('GBP metrics (manual entry)');
    metrics.forEach((m) => {
      bullet(`${m.label}: ${m.value != null ? m.value : 'Not entered'}`, m.value != null ? ACCENT : MUTED, { size: 9.5 });
    });
  } else {
    paragraph(
      'Google Business Profile manual checklist (24 GMB factors + 11 metrics): Unavailable — '
      + 'no GBP checklist data was attached to this report. Run the GBP Audit and generate the '
      + 'report again to include it.',
      { size: 9.5, color: MUTED },
    );
  }

  /* ================= Score explanation ================= */
  try {
    const exp = buildScoreExplanation(auditForInsights);
    if (exp.overall.score != null) {
      sectionTitle('Why This Score? How to Reach 100');
      paragraph(clean(exp.overall.summary), { size: 10.5 });
      paragraph(
        `${exp.overall.formula}. Projected scores are estimates from check weights if those fixes are fully done — not a ranking guarantee. Not-tested checks are not counted.`,
        { size: 9, color: MUTED },
      );
      for (const cat of exp.categories) {
        if (cat.score == null) continue;
        ensureSpace(14);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(11);
        setColor(NAVY);
        doc.text(clean(`${cat.label} ${cat.score}/100${cat.missing > 0 ? ` — ${cat.missing} points missing` : ' — full marks'}`), MARGIN, y);
        y += 5.5;
        paragraph(clean(cat.summary), { size: 10 });
        if (cat.projectedAfterTopFixes != null && cat.projectedAfterTopFixes > cat.score) {
          paragraph(
            `Fixing the top ${cat.topFixes.length} item(s) below could take ${cat.label} to about ${cat.projectedAfterTopFixes}/100 (estimate).`,
            { size: 9.5, color: NAVY_LIGHT, style: 'bold' },
          );
        }
        if (cat.legacyNote) paragraph(clean(cat.legacyNote), { size: 9.5, color: AMBER });
        for (const c of cat.losing) {
          bullet(clean(`${c.name} [${c.status.toUpperCase()}] — ${c.earned}/${c.possible} points, losing ${c.scorePointsLost} score points. Add/fix: ${c.fix || 'Fix this check to recover the points.'}`),
            c.status === 'critical' ? RED : AMBER);
        }
        for (const i of cat.legacyIssues) {
          bullet(clean(`${i.name} [${i.status.toUpperCase()}]${i.fix ? ` — Add/fix: ${i.fix}` : ''}`),
            i.status === 'critical' ? RED : AMBER);
        }
        if (cat.checks.length && cat.losing.length === 0) {
          paragraph('Every check that ran earned full points in this category.', { size: 9.5, color: GREEN });
        }
        if (cat.notTested.length) {
          paragraph(clean(`Not counted (not tested): ${cat.notTested.map((n) => n.name).join('; ')}`),
            { size: 9, color: MUTED });
        }
        y += 2;
      }
    }
  } catch { /* explanation is additive; never block the report */ }

  /* ================= Full issue lists ================= */
  function issueBlock(issue, color) {
    const name = clean(resolveDisplayTitle(issue));
    const priority = clean(issue?.priority || issue?.severity).toUpperCase();
    ensureSpace(16);
    setFill(color);
    doc.circle(MARGIN + 1.8, y - 1.4, 1.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    setColor(INK);
    const heading = priority ? `${name}  [${priority}]` : name;
    doc.splitTextToSize(heading, CONTENT_W - 8).forEach((line) => {
      ensureSpace(6);
      doc.text(line, MARGIN + 6, y);
      y += 5;
    });
    if (clean(issue?.url)) {
      paragraph(clean(issue.url), { size: 8.5, color: MUTED, indent: 6, gap: 1.5 });
    }
    if (clean(issue?.explanation || issue?.description)) {
      paragraph(clean(issue.explanation || issue.description), { size: 10, indent: 6, gap: 1.5 });
    }
    if (clean(issue?.why)) {
      paragraph(`Why it matters: ${clean(issue.why)}`, { size: 9.5, color: MUTED, indent: 6, gap: 1.5 });
    }
    if (clean(issue?.example)) {
      paragraph(`Example: ${clean(issue.example).replace(/^example:\s*/i, '')}`, { size: 9.5, color: MUTED, indent: 6, gap: 1.5 });
    }
    if (clean(issue?.solution || issue?.recommendation || issue?.fix)) {
      paragraph(`Fix: ${clean(issue.solution || issue.recommendation || issue.fix)}`, {
        size: 10, color: NAVY_LIGHT, indent: 6, gap: 3,
      });
    } else {
      y += 2;
    }
  }

  sectionTitle(`Critical Issues (${critical.length})`, RED);
  if (critical.length) critical.forEach((issue) => issueBlock(issue, RED));
  else paragraph('No critical issues were found in this audit. Well done — keep monitoring after site changes.', { color: GREEN });

  sectionTitle(`Warnings & Improvements (${warnings.length})`, AMBER);
  if (warnings.length) warnings.forEach((issue) => issueBlock(issue, AMBER));
  else paragraph('No warnings were recorded in this audit.', { color: GREEN });

  sectionTitle(`Passed Checks (${passed.length})`, GREEN);
  if (passed.length) {
    const cap = 200;
    passed.slice(0, cap).forEach((issue) => {
      const label = typeof issue === 'string' ? issue : clean(resolveDisplayTitle(issue));
      if (label) bullet(label, GREEN);
    });
    if (passed.length > cap) {
      paragraph(`…and ${passed.length - cap} more passed checks (see the online report for the full list).`, {
        size: 9.5, color: MUTED, indent: 6,
      });
    }
  } else {
    paragraph('No passed checks were recorded in this audit.', { color: MUTED });
  }

  sectionTitle(`Not Tested (${notTested.length})`, MUTED);
  if (notTested.length) {
    paragraph('These checks could not be completed in this audit, so they are neither passed nor failed:', { size: 10, color: MUTED });
    notTested.forEach((issue) => issueBlock(issue, MUTED));
  } else {
    paragraph('Every planned check was completed in this audit.', { color: GREEN });
  }

  /* -------- Not Tested links: complete list with exact reasons -------- */
  const unverified = unverifiedLinksOf(audit);
  sectionTitle(`Not Tested Links — Complete List (${unverified.length})`, MUTED);
  if (unverified.length) {
    paragraph(
      'Every link below could not be verified in this audit, with the exact reason. '
      + 'These links are Not Tested: they are not counted as broken and not passed. '
      + 'Open them manually or re-run the audit to verify.',
      { size: 10, color: MUTED },
    );
    unverified.forEach((link, i) => {
      ensureSpace(12);
      paragraph(`${i + 1}. ${link.url}`, { size: 9.5, color: NAVY_LIGHT, indent: 4, gap: 0.8 });
      paragraph(
        `Reason: ${link.reason}${link.detail ? ` — ${link.detail}` : ''}`
        + ` · Type: ${link.type}${link.status ? ` · HTTP ${link.status}` : ''}`
        + (link.fromPage ? ` · Found on: ${link.fromPage}` : ''),
        { size: 8.5, color: MUTED, indent: 10, gap: 2.2 },
      );
    });
  } else if (metaForLimit) {
    paragraph('No unverified links — every discovered link checked in this audit responded.', { color: GREEN });
  } else {
    paragraph('Not recorded for this older audit.', { color: MUTED });
  }

  /* ================= Recommended actions ================= */
  const actions = [];
  const seenActions = new Set();
  for (const issue of [...critical, ...warnings]) {
    const solution = clean(issue?.solution || issue?.recommendation || issue?.fix);
    const name = clean(resolveDisplayTitle(issue));
    const text = solution || (name ? `Resolve: ${name}` : '');
    const key = text.toLowerCase();
    if (text && !seenActions.has(key)) {
      seenActions.add(key);
      actions.push(text);
    }
  }
  sectionTitle('Recommended Actions (in priority order)');
  if (actions.length) {
    numberedList(actions.slice(0, 25).map((a) => ({ title: a })), { size: 10 });
    if (actions.length > 25) {
      paragraph(`…plus ${actions.length - 25} further actions in the online report.`, { size: 9.5, color: MUTED, indent: 9 });
    }
  } else {
    paragraph('No actions required from this audit. Re-run the audit after major site changes.', { color: GREEN });
  }

  /* ================= Competitor comparison ================= */
  const comparison = competitorRows(competitor, audit);
  if (comparison && comparison.rows.length) {
    sectionTitle('Competitor Comparison');
    const cols = comparison.headers.length;
    const firstColW = CONTENT_W * 0.34;
    const otherW = (CONTENT_W - firstColW) / Math.max(1, cols - 1);
    const colX = (i) => MARGIN + (i === 0 ? 0 : firstColW + (i - 1) * otherW);
    const colW = (i) => (i === 0 ? firstColW : otherW);

    const drawRow = (cells, { header = false, zebra = false } = {}) => {
      doc.setFont('helvetica', header ? 'bold' : 'normal');
      doc.setFontSize(9.5);
      const wrapped = cells.map((cell, i) => doc.splitTextToSize(clean(cell) || '—', colW(i) - 4));
      const rowH = Math.max(...wrapped.map((l) => l.length)) * 4.4 + 3.5;
      ensureSpace(rowH + 2);
      if (header) setFill(NAVY);
      else if (zebra) setFill(BG_SOFT);
      else setFill([255, 255, 255]);
      setDraw(LINE);
      doc.setLineWidth(0.25);
      doc.rect(MARGIN, y, CONTENT_W, rowH, 'FD');
      for (let i = 1; i < cols; i += 1) doc.line(colX(i), y, colX(i), y + rowH);
      wrapped.forEach((lines, i) => {
        setColor(header ? [255, 255, 255] : i === 0 ? NAVY : INK);
        doc.setFont('helvetica', header || i === 0 ? 'bold' : 'normal');
        lines.forEach((line, li) => doc.text(line, colX(i) + 2, y + 5 + li * 4.4));
      });
      y += rowH;
    };

    drawRow(comparison.headers, { header: true });
    comparison.rows.forEach((row, i) => drawRow(row, { zebra: i % 2 === 1 }));
    y += 4;
    paragraph(
      'Competitor scores come from the same audit checks run against each website. '
      + 'They indicate on-page and technical strength only, not rankings or traffic.',
      { size: 9, color: MUTED },
    );
  }

  /* ================= 90-Day Roadmap (Section 06) ================= */
  sectionTitle('90-Day Implementation Roadmap');
  paragraph(
    'Derived from this audit\'s issues, Master Scorecard and manual-data gaps — foundation first, '
    + 'then authority, then scale and measure. Re-audit at the end of each phase to verify fixes.',
    { size: 9.5, color: MUTED },
  );
  const roadmap = buildRoadmapPreview(auditForInsights, scorecard);
  const roadmapTitles = ['Fix Foundation', 'Build Authority', 'Scale & Measure'];
  roadmap.forEach((phase, i) => {
    subTitle(`${phase.days} — ${roadmapTitles[i] || phase.title}`);
    paragraph(phase.note, { size: 9.5, color: MUTED, gap: 2 });
    if (phase.actions.length) {
      numberedList(phase.actions.map((a) => ({
        title: `${a.title}${a.priority && a.priority !== 'build' ? ` [${clean(a.priority).toUpperCase()}]` : ''}`
          + `${a.count > 1 ? ` (${a.count} affected)` : ''}`,
        detail: a.detail,
      })), { size: 10 });
      if (phase.moreCount > 0) {
        paragraph(`…plus ${phase.moreCount} further action(s) from the issue lists above, in the same priority order.`,
          { size: 9.5, color: MUTED, indent: 9 });
      }
    } else {
      paragraph('Nothing scheduled in this phase from this audit — maintain, monitor and re-audit.',
        { size: 10, color: GREEN });
    }
  });

  /* ================= Conclusion + next steps ================= */
  sectionTitle('Conclusion & Next Steps');
  const overallText = scores.overall != null && Number.isFinite(Number(scores.overall))
    ? `${Math.round(Number(scores.overall))}/100` : 'not scored';
  paragraph(
    `${site || 'This website'} scored ${overallText} overall`
    + `${localScore != null && Number.isFinite(Number(localScore)) ? ` (Local SEO ${Math.round(Number(localScore))}/100)` : ''} `
    + `in this audit, with ${critical.length} critical issue(s), ${warnings.length} warning(s), `
    + `${passed.length} passed check(s) and ${notTested.length} not-tested check(s). `
    + `${scorecard.scoredElements} of ${scorecard.totalElements} Master Scorecard elements are scored; `
    + 'the rest are Unavailable / Not Tested until the manual data or missing inputs are supplied — '
    + 'closing those gaps is part of the roadmap above, not a reason to delay the fixes.',
    { size: 10.5 },
  );
  subTitle('Next steps');
  [
    'Approve the Fix These First items and assign an owner + date for each.',
    'Work the 90-day roadmap phase by phase; re-run the audit after each phase to confirm fixes.',
    'Enter the missing manual data (authority, social, AI visibility, Core Web Vitals, GBP checklist) with source + date so every element can be scored honestly.',
    'Keep the Google Business Profile updated, earn genuine reviews, and publish helpful local content regularly.',
    `Revisit this audit in 90 days (by ${revisitText}) and compare scores, scorecard elements and issue counts against this report.`,
  ].forEach((step) => bullet(step, ACCENT, { size: 10 }));
  const contactText = contactLines(contact).join('  ·  ');
  if (contactText) paragraph(contactText, { size: 10, color: NAVY_LIGHT, style: 'bold' });

  /* ---------------- Footers + page numbers ---------------- */
  const totalPages = doc.getNumberOfPages();
  for (let page = 1; page <= totalPages; page += 1) {
    doc.setPage(page);
    setDraw(LINE);
    doc.setLineWidth(0.3);
    doc.line(MARGIN, FOOTER_Y - 4, PAGE_W - MARGIN, FOOTER_Y - 4);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    setColor(MUTED);
    doc.text('Generated by Local SEO Toolkit', MARGIN, FOOTER_Y);
    if (site) {
      const shortSite = site.length > 48 ? `${site.slice(0, 47)}…` : site;
      doc.text(shortSite, PAGE_W / 2, FOOTER_Y, { align: 'center' });
    }
    doc.text(`Page ${page} of ${totalPages}`, PAGE_W - MARGIN, FOOTER_Y, { align: 'right' });
  }

  const filename = `${slugify(client || site || reportTitle)}-seo-report-${new Date().toISOString().slice(0, 10)}.pdf`;
  if (!download) {
    return { filename, pages: totalPages, arrayBuffer: doc.output('arraybuffer'), scorecard };
  }
  doc.save(filename);
  return filename;
}

function contactLines(contact) {
  if (!contact) return [];
  if (typeof contact === 'string') return contact.split('\n').map(clean).filter(Boolean);
  return [
    clean(contact.email),
    clean(contact.phone || contact.telephone),
    clean(contact.website || contact.url),
    clean(contact.address),
  ].filter(Boolean);
}

async function loadLogoDataUrl(logoUrl) {
  const url = clean(logoUrl);
  if (!url) return null;
  if (url.startsWith('data:image/')) return url;
  // Remote logos may fail due to CORS (browser) or missing FileReader (Node);
  // the report falls back to text branding either way.
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    const blob = await res.blob();
    if (typeof FileReader === 'undefined') {
      const buf = Buffer.from(await blob.arrayBuffer());
      return `data:${blob.type || 'image/png'};base64,${buf.toString('base64')}`;
    }
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}
