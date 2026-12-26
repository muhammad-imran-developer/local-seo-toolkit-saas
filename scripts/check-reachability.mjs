// Bounded dead-platform check for the Phase 4 seed data (run once, manually).
// For each unique domain: DNS resolve + HTTPS HEAD, HTTP HEAD fallback
// (5s timeout per attempt, concurrency 6, one retry on socket errors).
// Any HTTP response (incl. 403/405) = reachable. DNS failure, or no response
// on either protocol after retry = unreachable. Timeout / TLS error / other
// = unverified (never silently deleted; UI flags unreachable as
// "Unverified/dead — not recommended"). Known-discontinued platforms keep
// their note and are marked unreachable regardless of DNS.
// Behind a proxy: NODE_USE_ENV_PROXY=1 node scripts/check-reachability.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import dns from 'node:dns/promises';

const TIMEOUT_MS = 5000;
const CONCURRENCY = 6;

async function head(url) {
  const res = await fetch(url, {
    method: 'HEAD', redirect: 'manual',
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { 'user-agent': 'LocalSEOToolkit-ReachabilityCheck/1.0' },
  });
  return res.status;
}

async function checkDomain(domain) {
  try {
    await dns.lookup(domain);
  } catch (e) {
    if (['ENOTFOUND', 'ENODATA', 'EAI_NONAME'].includes(e.code)) {
      return { status: 'unreachable', note: `DNS does not resolve (${e.code})` };
    }
    // Inconclusive DNS (e.g. wildcard resolver): fall through to HTTP.
  }
  let lastCode = '';
  for (const scheme of ['https', 'http']) {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const status = await head(`${scheme}://${domain}/`);
        return { status: 'reachable', note: `${scheme.toUpperCase()} HEAD responded ${status}` };
      } catch (e) {
        lastCode = e.cause?.code || e.name || '';
        if (lastCode === 'TimeoutError' || lastCode === 'AbortError') break; // try next scheme
        if (!['UND_ERR_SOCKET', 'ECONNRESET', 'ECONNREFUSED'].includes(lastCode)) break;
      }
    }
  }
  if (lastCode === 'TimeoutError' || lastCode === 'AbortError') {
    return { status: 'unverified', note: 'Check inconclusive (timeout on HTTPS and HTTP)' };
  }
  if (['UND_ERR_SOCKET', 'ECONNRESET', 'ECONNREFUSED', 'EHOSTUNREACH', 'ENETUNREACH'].includes(lastCode)) {
    return { status: 'unreachable', note: `No response via HTTPS or HTTP (${lastCode})` };
  }
  return { status: 'unverified', note: `Check inconclusive (${lastCode || 'unknown error'})` };
}

async function runPool(domains) {
  const results = new Map();
  const queue = [...domains];
  async function worker() {
    while (queue.length) {
      const d = queue.shift();
      results.set(d, await checkDomain(d));
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  return results;
}

const citations = JSON.parse(readFileSync('src/lib/data/citations.json', 'utf8'));
const offpage = JSON.parse(readFileSync('src/lib/data/offpage.json', 'utf8'));
const domains = new Set();
for (const s of citations.sites) if (s.domain) domains.add(s.domain);
for (const c of offpage.categories) for (const s of c.sites) if (s.domain) domains.add(s.domain);
console.log(`Checking ${domains.size} unique domains (concurrency ${CONCURRENCY}, timeout ${TIMEOUT_MS}ms)…`);
const results = await runPool(domains);

function apply(entry) {
  if (entry.knownDead) { entry.reachability = 'unreachable'; return; }
  const r = entry.domain ? results.get(entry.domain) : null;
  if (!r) { entry.reachability = 'unverified'; entry.reachabilityNote = 'No domain to check'; return; }
  entry.reachability = r.status;
  entry.reachabilityNote = r.note;
}
citations.sites.forEach(apply);
offpage.categories.forEach((c) => c.sites.forEach(apply));

function tally(entries) {
  const t = { reachable: 0, unreachable: 0, unverified: 0 };
  entries.forEach((e) => { t[e.reachability] += 1; });
  return t;
}
const checkedAt = new Date().toISOString().slice(0, 10);
const method = 'DNS resolve + HTTPS/HTTP HEAD, 5s timeout';
citations.meta.reachability = { checkedAt, method, ...tally(citations.sites) };
offpage.meta.reachability = { checkedAt, method, ...tally(offpage.categories.flatMap((c) => c.sites)) };
writeFileSync('src/lib/data/citations.json', JSON.stringify(citations, null, 1) + '\n');
writeFileSync('src/lib/data/offpage.json', JSON.stringify(offpage, null, 1) + '\n');
console.log('citations', citations.meta.reachability);
console.log('offpage', offpage.meta.reachability);
console.log('unreachable citations:', citations.sites.filter((s) => s.reachability === 'unreachable').map((s) => s.domain).join(', '));
console.log('unreachable offpage:', offpage.categories.flatMap((c) => c.sites).filter((s) => s.reachability === 'unreachable').map((s) => s.domain).join(', '));
