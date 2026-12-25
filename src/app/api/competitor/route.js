import { validatePublicUrl } from '@/lib/seo/ssrf';
import { crawlSite } from '@/lib/seo/crawler';
import { compareCompetitors } from '@/lib/seo/audit';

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

  // Accept { urls: [main, ...competitors] } or { mainUrl, competitorUrls: [] }.
  let urls = [];
  if (Array.isArray(body && body.urls)) urls = body.urls;
  else if (body && body.mainUrl) urls = [body.mainUrl, ...(Array.isArray(body.competitorUrls) ? body.competitorUrls : [])];
  urls = urls.filter((u) => typeof u === 'string' && u.trim()).map((u) => u.trim()).slice(0, 4);

  if (urls.length < 2) {
    return Response.json(
      { ok: false, error: 'Provide your website plus at least one competitor URL (up to 3 competitors).' },
      { status: 400 },
    );
  }

  const validated = [];
  for (const url of urls) {
    const validation = await validatePublicUrl(url);
    if (!validation.ok) {
      return Response.json({ ok: false, error: `${url}: ${validation.error}` }, { status: 400 });
    }
    validated.push(validation.url.toString());
  }

  try {
    const crawls = await Promise.all(validated.map((url) => crawlSite(url, { limit: 12, deadlineMs: 35000 })));
    const sites = validated.map((url, i) => ({ url, crawl: crawls[i] }));
    const mainFirst = crawls[0] && crawls[0].pages[0];
    if (!crawls[0] || crawls[0].pages.length === 0 || (mainFirst && mainFirst.status === 0)) {
      return Response.json(
        { ok: false, error: (mainFirst && mainFirst.error) || 'Your website could not be reached for comparison.' },
        { status: 502 },
      );
    }
    const comparison = compareCompetitors(sites);
    return Response.json({
      ok: true,
      comparison,
      sites: comparison.sites,
      errors: crawls.flatMap((c, i) => (c.errors || []).map((e) => `${validated[i]}: ${e}`)),
    });
  } catch (err) {
    return Response.json(
      { ok: false, error: `Competitor comparison failed: ${(err && err.message) || 'unexpected error'}` },
      { status: 502 },
    );
  }
}
