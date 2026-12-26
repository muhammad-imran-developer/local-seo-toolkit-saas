import { validatePublicUrl } from '@/lib/seo/ssrf';
import { crawlSite } from '@/lib/seo/crawler';
import { buildAuditReport } from '@/lib/seo/audit';

export const runtime = 'nodejs';
export const maxDuration = 60;

// Simple in-memory rate limit: 10 requests / minute / IP.
const buckets = new Map();
function rateLimited(req) {
  const forwarded = req.headers.get('x-forwarded-for') || '';
  const ip = forwarded.split(',')[0].trim() || req.headers.get('x-real-ip') || 'unknown';
  const now = Date.now();
  const windowStart = now - 60 * 1000;
  const hits = (buckets.get(ip) || []).filter((t) => t > windowStart);
  if (hits.length >= 10) {
    buckets.set(ip, hits);
    return true;
  }
  hits.push(now);
  buckets.set(ip, hits);
  if (buckets.size > 5000) {
    for (const [key, times] of buckets) {
      if (!times.some((t) => t > windowStart)) buckets.delete(key);
    }
  }
  return false;
}

export async function POST(req) {
  if (rateLimited(req)) {
    return Response.json(
      { ok: false, error: 'Too many audit requests. Please wait a minute and try again.' },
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
  const limit = Math.max(1, Math.min(50, Number(body.limit) || 50));
  const targetKeyword = typeof body.targetKeyword === 'string' ? body.targetKeyword.trim().slice(0, 120) : '';
  const brandName = typeof body.brandName === 'string' ? body.brandName.trim().slice(0, 120) : '';
  const manualData = body.manualData && typeof body.manualData === 'object' && !Array.isArray(body.manualData)
    && JSON.stringify(body.manualData).length <= 20000 ? body.manualData : null;

  const validation = await validatePublicUrl(url);
  if (!validation.ok) {
    return Response.json({ ok: false, error: validation.error }, { status: 400 });
  }

  try {
    const crawl = await crawlSite(validation.url.toString(), { limit });
    const report = buildAuditReport(crawl, { targetKeyword, brandName, manualData });
    const first = crawl.pages[0];
    if (crawl.pages.length === 0 || (first && first.status === 0)) {
      return Response.json(
        {
          ok: false,
          error: (first && first.error) || crawl.errors[0] || 'The website could not be reached.',
          report,
        },
        { status: 502 },
      );
    }
    return Response.json({ ok: true, report });
  } catch (err) {
    return Response.json(
      { ok: false, error: `Audit failed: ${(err && err.message) || 'unexpected error'}` },
      { status: 502 },
    );
  }
}
