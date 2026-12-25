import { validatePublicUrl } from '@/lib/seo/ssrf';

export const runtime = 'nodejs';
export const maxDuration = 60;

const buckets = new Map();
function rateLimited(req) {
  const forwarded = req.headers.get('x-forwarded-for') || '';
  const ip = forwarded.split(',')[0].trim() || req.headers.get('x-real-ip') || 'unknown';
  const now = Date.now();
  const hits = (buckets.get(ip) || []).filter((t) => t > now - 60 * 1000);
  if (hits.length >= 10) {
    buckets.set(ip, hits);
    return true;
  }
  hits.push(now);
  buckets.set(ip, hits);
  return false;
}

function metric(audits, id) {
  const audit = audits[id];
  if (!audit) return null;
  return {
    displayValue: audit.displayValue || '',
    numericValue: typeof audit.numericValue === 'number' ? audit.numericValue : null,
    score: typeof audit.score === 'number' ? Math.round(audit.score * 100) : null,
  };
}

export async function POST(req) {
  if (rateLimited(req)) {
    return Response.json(
      { ok: false, error: 'Too many requests. Please wait a minute and try again.' },
      { status: 429 },
    );
  }
  let body;
  try {
    body = await req.json();
  } catch {
    return Response.json({ ok: false, error: 'Request body must be valid JSON.' }, { status: 400 });
  }
  const url = body && typeof body.url === 'string' ? body.url.trim() : '';
  if (!url) {
    return Response.json({ ok: false, error: 'A website URL is required.' }, { status: 400 });
  }
  const strategy = body.strategy === 'desktop' ? 'desktop' : 'mobile';

  const validation = await validatePublicUrl(url);
  if (!validation.ok) {
    return Response.json({ ok: false, error: validation.error }, { status: 400 });
  }
  const targetUrl = validation.url.toString();

  const params = new URLSearchParams();
  params.set('url', targetUrl);
  params.set('strategy', strategy);
  for (const category of ['performance', 'seo', 'accessibility', 'best-practices']) {
    params.append('category', category);
  }
  if (process.env.PAGESPEED_API_KEY) params.set('key', process.env.PAGESPEED_API_KEY);
  const apiUrl = `https://www.googleapis.com/pagespeedonline/v5/runPagespeed?${params.toString()}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 55000);
  let response;
  try {
    response = await fetch(apiUrl, { signal: controller.signal });
  } catch (err) {
    clearTimeout(timer);
    const timedOut = err && (err.name === 'AbortError' || err.name === 'TimeoutError');
    return Response.json(
      {
        ok: false,
        error: timedOut
          ? 'PageSpeed Insights took too long to respond. Please try again.'
          : 'Could not reach the PageSpeed Insights API. Please try again shortly.',
      },
      { status: 502 },
    );
  }
  clearTimeout(timer);

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  if (!response.ok || !data || !data.lighthouseResult) {
    const apiMessage = data && data.error && data.error.message ? data.error.message : '';
    const hint = response.status === 429
      ? 'PageSpeed API quota reached — try again later or add a PAGESPEED_API_KEY.'
      : 'PageSpeed Insights could not analyse that URL. Check the page is publicly reachable.';
    return Response.json(
      { ok: false, error: apiMessage ? `${hint} (${apiMessage})` : hint },
      { status: 502 },
    );
  }

  const lighthouse = data.lighthouseResult;
  const categories = lighthouse.categories || {};
  const audits = lighthouse.audits || {};
  const scoreOf = (id) => (categories[id] && typeof categories[id].score === 'number'
    ? Math.round(categories[id].score * 100)
    : null);

  const opportunities = Object.values(audits)
    .filter((a) => a && a.details && a.details.type === 'opportunity'
      && typeof a.score === 'number' && a.score < 0.9)
    .map((a) => ({
      id: a.id,
      title: a.title,
      description: String(a.description || '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1'),
      displayValue: a.displayValue || '',
      savingsMs: Math.round((a.details && a.details.overallSavingsMs) || 0),
      score: Math.round(a.score * 100),
    }))
    .sort((a, b) => b.savingsMs - a.savingsMs)
    .slice(0, 8);

  const diagnostics = Object.values(audits)
    .filter((a) => a && a.details && a.details.type === 'table'
      && typeof a.score === 'number' && a.score < 0.9
      && ['uses-long-cache-ttl', 'dom-size', 'uses-rel-preconnect', 'font-display', 'third-party-summary'].includes(a.id))
    .map((a) => ({
      id: a.id,
      title: a.title,
      displayValue: a.displayValue || '',
      score: Math.round(a.score * 100),
    }))
    .slice(0, 5);

  return Response.json({
    ok: true,
    result: {
      url: targetUrl,
      finalUrl: lighthouse.finalUrl || data.id || targetUrl,
      strategy,
      fetchTime: lighthouse.fetchTime || null,
      scores: {
        performance: scoreOf('performance'),
        seo: scoreOf('seo'),
        accessibility: scoreOf('accessibility'),
        bestPractices: scoreOf('best-practices'),
      },
      metrics: {
        lcp: metric(audits, 'largest-contentful-paint'),
        cls: metric(audits, 'cumulative-layout-shift'),
        tbt: metric(audits, 'total-blocking-time'),
        fcp: metric(audits, 'first-contentful-paint'),
        speedIndex: metric(audits, 'speed-index'),
        interactive: metric(audits, 'interactive'),
      },
      opportunities,
      diagnostics,
    },
  });
}
