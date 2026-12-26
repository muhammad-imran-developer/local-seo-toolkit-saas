import { validatePublicUrl } from '@/lib/seo/ssrf';
import { fetchPage } from '@/lib/seo/crawler';
import { extractGbpEvidence, findContactLinks, gbpVerifyLinks, GBP_HONEST_LIMIT } from '@/lib/seo/gbp-presence.mjs';

export const runtime = 'nodejs';
export const maxDuration = 60;

// GBP Presence Check: evidence from the website itself only.
// No Google scraping, no Places API — see GBP_HONEST_LIMIT.
// Simple in-memory rate limit: 10 requests / minute / IP.
const buckets = new Map();
function rateLimited(req) {
  const forwarded = req.headers.get('x-forwarded-for') || '';
  const ip = forwarded.split(',')[0].trim() || req.headers.get('x-real-ip') || 'unknown';
  const now = Date.now();
  const windowStart = now - 60 * 1000;
  const hits = (buckets.get(ip) || []).filter((t) => t > windowStart);
  if (hits.length >= 10) { buckets.set(ip, hits); return true; }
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
      { ok: false, error: 'Too many requests. Please wait a minute and try again.' },
      { status: 429 },
    );
  }
  let body;
  try { body = await req.json(); } catch {
    return Response.json({ ok: false, error: 'Request body must be valid JSON.' }, { status: 400 });
  }
  const url = body && typeof body.url === 'string' ? body.url.trim() : '';
  const businessName = body && typeof body.businessName === 'string' ? body.businessName.trim().slice(0, 120) : '';
  const city = body && typeof body.city === 'string' ? body.city.trim().slice(0, 80) : '';
  if (!url) return Response.json({ ok: false, error: 'A website URL is required.' }, { status: 400 });

  const validation = await validatePublicUrl(url);
  if (!validation.ok) return Response.json({ ok: false, error: validation.error }, { status: 400 });

  try {
    const home = await fetchPage(validation.url.toString(), { timeoutMs: 12000 });
    if (home.status === 0 || !home.html) {
      return Response.json(
        { ok: false, error: home.error || 'The website could not be reached.' },
        { status: 502 },
      );
    }
    const pages = [{ url: home.url, html: home.html }];
    // Also check up to 2 likely contact/about/location pages (same host,
    // every fetch re-validated by fetchPage's SSRF protection).
    for (const link of findContactLinks(home.html, home.url, 2)) {
      const extra = await fetchPage(link, { timeoutMs: 8000 });
      if (extra.status >= 200 && extra.status < 400 && extra.html) {
        pages.push({ url: extra.url, html: extra.html });
      }
    }

    const result = extractGbpEvidence(pages);
    const nameForVerify = businessName || result.detected.businessName;
    const cityForVerify = city || result.detected.city;
    return Response.json({
      ok: true,
      result: {
        ...result,
        websiteUrl: home.url,
        inputBusinessName: businessName,
        inputCity: city,
        verifyLinks: gbpVerifyLinks(nameForVerify, cityForVerify),
        honestLimit: GBP_HONEST_LIMIT,
        checkedAt: new Date().toISOString(),
      },
    });
  } catch (err) {
    return Response.json(
      { ok: false, error: `GBP presence check failed: ${(err && err.message) || 'unexpected error'}` },
      { status: 502 },
    );
  }
}
