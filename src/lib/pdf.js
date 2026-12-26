// White-label PDF audit report generator (jsPDF, browser only).
//
// jsPDF is imported dynamically inside the function so this module is safe to
// import during server-side rendering; the library only loads in the browser
// when a report is actually generated.

import { resolveDisplayTitle } from './seo/issue-labels.mjs';
import { crawlCoverage, unverifiedLinksOf, brokenLinkCount } from './reporting-exports.mjs';
import { buildScoreExplanation } from './score-explanation.mjs';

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

const PAGE_W = 210;
const PAGE_H = 297;
const MARGIN = 18;
const CONTENT_W = PAGE_W - MARGIN * 2;
const FOOTER_Y = PAGE_H - 12;
const BOTTOM = PAGE_H - 20;

const clean = (v) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').replace(/→/g, '>').replace(/[✓✔]/g, 'OK').replace(/[⚠✗✘]/g, '!').trim();
// Break very long unbroken tokens (URLs) so splitTextToSize can wrap them
// instead of overflowing the page edge.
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
  // Remote logos may fail due to CORS; the report falls back to text branding.
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    const blob = await res.blob();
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

function classifyIssues(audit) {
  const issues = Array.isArray(audit?.issues) ? audit.issues : [];
  const critical = [];
  const warnings = [];
  const passed = [];
  const notTested = [];
  for (const issue of issues) {
    const p = clean(issue?.priority || issue?.severity || issue?.status).toLowerCase();
    if (['pass', 'passed', 'ok', 'good'].includes(p)) passed.push(issue);
    else if (['critical', 'high', 'error'].includes(p)) critical.push(issue);
    else if (['not-tested', 'not tested', 'not_tested', 'untested', 'not-available', 'not available'].includes(p)) notTested.push(issue);
    else warnings.push(issue); // medium / low / warning / unspecified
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

  // Fallback: generic key/value comparison data supplied by the caller.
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

/**
 * Generate and download a professional multi-page A4 PDF audit report.
 * @returns {Promise<string>} the downloaded filename
 */
export async function generateReportPdf(input = {}) {
  const {
    reportTitle = 'Local SEO Audit Report',
    companyName = 'Local SEO Toolkit',
    logoUrl = '',
    contact = '',
    audit = {},
    clientName = '',
    websiteUrl = '',
    competitor = null,
    download = true,
  } = input || {};

  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });

  const site = clean(websiteUrl || audit.url || audit.websiteUrl);
  const client = clean(clientName || audit.clientName);
  const dateText = formatDate(audit.createdAt || audit.date || audit.generatedAt || audit.report?.generatedAt);
  const generatedText = formatDate(new Date());
  const scores = audit.scores || {};
  const { critical, warnings, passed, notTested } = classifyIssues(audit);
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

  function bullet(text, color = ACCENT) {
    const value = clean(text);
    if (!value) return;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    const lines = doc.splitTextToSize(wrapSafe(value), CONTENT_W - 8);
    lines.forEach((line, i) => {
      ensureSpace(6);
      if (i === 0) {
        setFill(color);
        doc.circle(MARGIN + 1.6, y - 1.2, 1.1, 'F');
      }
      setColor(INK);
      doc.text(line, MARGIN + 6, y);
      y += 4.8;
    });
    y += 1.2;
  }

  /* ---------------- Cover / summary ---------------- */
  headerBand();

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(21);
  setColor(NAVY);
  const titleLines = doc.splitTextToSize(clean(reportTitle) || 'Local SEO Audit Report', CONTENT_W);
  titleLines.forEach((line) => { doc.text(line, MARGIN, y); y += 8.5; });
  y += 1;

  if (client) paragraph(`Prepared for: ${client}`, { size: 11, style: 'bold', gap: 1 });
  if (site) paragraph(`Website: ${site}`, { size: 10.5, color: NAVY_LIGHT, gap: 1 });
  paragraph(`Audit date: ${dateText}`, { size: 10.5, color: MUTED, gap: 1 });
  paragraph(`Report generated: ${generatedText}`, { size: 10.5, color: MUTED, gap: 1 });
  const coverage = crawlCoverage(audit);
  const metaForLimit = audit.crawlMeta || audit.report?.crawlMeta || null;
  const pagesCrawledEarly = audit.summary?.pagesCrawled ?? metaForLimit?.pagesCrawled
    ?? (Array.isArray(audit.pages) ? audit.pages.length : null);
  paragraph(
    `Crawl limit: ${metaForLimit?.crawlLimit ?? 'not recorded (older audit)'} page(s)`
    + ` · Pages crawled: ${pagesCrawledEarly ?? 'not recorded'}`
    + (coverage ? ` · ${coverage.label}` : ' · Crawl coverage: not recorded (older audit)'),
    { size: 10.5, color: NAVY_LIGHT, style: 'bold', gap: 4 },
  );

  /* ---------------- Score boxes ---------------- */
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

  // Summary counts strip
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
  // Local SEO score + critical issues, prominent on page 1.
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
    critical.length
      ? `${critical.length} critical issue(s) need attention`
      : 'No critical issues',
    PAGE_W - MARGIN - 4, y + 7.2, { align: 'right' },
  );
  y += 16;

  // Crawl coverage — always explicit; prominent warning when partial.
  // Scores/counts above are the saved audit's exact values, never recalculated.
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
      `${coverage ? `${coverage.label}. ` : ''}${pagesCrawled ?? '?'} page(s) were crawled and ${queueRemaining} queued URL(s) were not crawled` +
      `${reasons ? ` (${reasons})` : ''}. Scores and issues in this report cover only the crawled pages; ` +
      'uncrawled pages are Not Tested, not passed.',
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

  const summaryText = typeof audit.summary === 'string'
    ? audit.summary
    : clean(audit.summary?.text || audit.summary?.description);
  if (summaryText) {
    sectionTitle('Executive Summary');
    paragraph(summaryText, { size: 10.5 });
  }

  /* ---------------- Issues ---------------- */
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
    const headingLines = doc.splitTextToSize(heading, CONTENT_W - 8);
    headingLines.forEach((line) => {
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

  /* ---------------- Score explanation ---------------- */
  // "Score kam q hai, kia add karna hoga pora karne ke liye" — per category.
  try {
    const exp = buildScoreExplanation(audit);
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

  /* ---------------- Recommended actions ---------------- */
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
    actions.slice(0, 25).forEach((action, i) => {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10);
      const lines = doc.splitTextToSize(action, CONTENT_W - 11);
      lines.forEach((line, li) => {
        ensureSpace(6);
        if (li === 0) {
          setFill(NAVY);
          doc.circle(MARGIN + 3, y - 1.4, 3, 'F');
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(8);
          setColor([255, 255, 255]);
          doc.text(String(i + 1), MARGIN + 3, y - 0.1, { align: 'center' });
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(10);
        }
        setColor(INK);
        doc.text(line, MARGIN + 9, y);
        y += 4.8;
      });
      y += 1.6;
    });
    if (actions.length > 25) {
      paragraph(`…plus ${actions.length - 25} further actions in the online report.`, { size: 9.5, color: MUTED, indent: 9 });
    }
  } else {
    paragraph('No actions required from this audit. Re-run the audit after major site changes.', { color: GREEN });
  }

  /* ---------------- Competitor comparison ---------------- */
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
      const wrapped = cells.map((cell, i) =>
        doc.splitTextToSize(clean(cell) || '—', colW(i) - 4));
      const rowH = Math.max(...wrapped.map((l) => l.length)) * 4.4 + 3.5;
      ensureSpace(rowH + 2);
      if (header) setFill(NAVY);
      else if (zebra) setFill(BG_SOFT);
      else setFill([255, 255, 255]);
      setDraw(LINE);
      doc.setLineWidth(0.25);
      doc.rect(MARGIN, y, CONTENT_W, rowH, 'FD');
      for (let i = 1; i < cols; i += 1) {
        doc.line(colX(i), y, colX(i), y + rowH);
      }
      wrapped.forEach((lines, i) => {
        setColor(header ? [255, 255, 255] : i === 0 ? NAVY : INK);
        if (i === 0 && !header) doc.setFont('helvetica', 'bold');
        else doc.setFont('helvetica', header ? 'bold' : 'normal');
        lines.forEach((line, li) => {
          doc.text(line, colX(i) + 2, y + 5 + li * 4.4);
        });
      });
      y += rowH;
    };

    drawRow(comparison.headers, { header: true });
    comparison.rows.forEach((row, i) => drawRow(row, { zebra: i % 2 === 1 }));
    y += 4;
    paragraph(
      'Competitor scores come from the same audit checks run against each website. ' +
      'They indicate on-page and technical strength only, not rankings or traffic.',
      { size: 9, color: MUTED },
    );
  }

  /* ---------------- Closing note ---------------- */
  sectionTitle('Next Steps');
  paragraph(
    'Fix critical issues first, then work through the warnings in order. After changes are live, ' +
    're-run the audit to confirm the fixes and track score improvements over time. ' +
    'Local SEO is ongoing: keep your Google Business Profile updated, earn genuine reviews, ' +
    'and publish helpful local content regularly.',
    { size: 10.5 },
  );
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
    return { filename, pages: totalPages, arrayBuffer: doc.output('arraybuffer') };
  }
  doc.save(filename);
  return filename;
}
