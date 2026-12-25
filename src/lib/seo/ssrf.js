// SSRF protection: only allow fetching public http/https URLs.
// Every URL (including every redirect hop) must pass validatePublicUrl().
import dns from 'node:dns';
import net from 'node:net';

function isPrivateIpv4(ip) {
  const parts = ip.split('.');
  if (parts.length !== 4) return true;
  const octets = parts.map((p) => {
    if (!/^\d{1,3}$/.test(p)) return NaN;
    return Number(p);
  });
  if (octets.some((o) => Number.isNaN(o) || o < 0 || o > 255)) return true;
  const [a, b, c] = octets;
  if (a === 0) return true; // 0.0.0.0/8 "this host"
  if (a === 10) return true; // 10/8 private
  if (a === 127) return true; // 127/8 loopback
  if (a === 169 && b === 254) return true; // 169.254/16 link-local (incl. cloud metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16/12 private
  if (a === 192 && b === 168) return true; // 192.168/16 private
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64/10 CGNAT
  if (a === 192 && b === 0 && c === 0) return true; // 192.0.0/24 IETF special
  if (a === 192 && b === 0 && c === 2) return true; // 192.0.2/24 TEST-NET-1
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18/15 benchmarking
  if (a === 198 && b === 51 && c === 100) return true; // 198.51.100/24 TEST-NET-2
  if (a === 203 && b === 0 && c === 113) return true; // 203.0.113/24 TEST-NET-3
  if (a >= 224) return true; // 224/4 multicast + 240/4 reserved + 255.255.255.255
  return false;
}

// Expand an IPv6 address to 8 numeric groups, or null if unparseable.
function expandIpv6(ip) {
  let addr = ip.toLowerCase().split('%')[0]; // strip zone id
  // IPv4-mapped / compatible tail, e.g. ::ffff:1.2.3.4
  const v4Tail = addr.match(/(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (v4Tail) {
    const o = v4Tail[1].split('.').map(Number);
    if (o.some((n) => n > 255)) return null;
    const hi = ((o[0] << 8) | o[1]).toString(16);
    const lo = ((o[2] << 8) | o[3]).toString(16);
    addr = `${addr.slice(0, addr.length - v4Tail[1].length)}${hi}:${lo}`;
  }
  const halves = addr.split('::');
  if (halves.length > 2) return null;
  const parse = (s) => (s === '' ? [] : s.split(':').map((g) => parseInt(g, 16)));
  let groups;
  if (halves.length === 2) {
    const left = parse(halves[0]);
    const right = parse(halves[1]);
    const missing = 8 - left.length - right.length;
    if (missing < 0) return null;
    groups = [...left, ...Array(missing).fill(0), ...right];
  } else {
    groups = parse(addr);
  }
  if (groups.length !== 8 || groups.some((g) => Number.isNaN(g) || g < 0 || g > 0xffff)) return null;
  return groups;
}

function isPrivateIpv6(ip) {
  const g = expandIpv6(ip);
  if (!g) return true; // unparseable => treat as unsafe
  const allZero = g.every((x) => x === 0);
  if (allZero) return true; // :: unspecified
  if (g.slice(0, 7).every((x) => x === 0) && g[7] === 1) return true; // ::1 loopback
  if ((g[0] & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
  if ((g[0] & 0xfe00) === 0xfc00) return true; // fc00::/7 unique local
  if ((g[0] & 0xff00) === 0xff00) return true; // ff00::/8 multicast
  if (g[0] === 0x2001 && g[1] === 0x0db8) return true; // 2001:db8::/32 documentation
  if (g[0] === 0x0100 && g[1] === 0 && g[2] === 0 && g[3] === 0) return true; // 100::/64 discard
  // IPv4-mapped ::ffff:a.b.c.d and IPv4-compatible ::a.b.c.d
  if (g.slice(0, 5).every((x) => x === 0) && (g[5] === 0xffff || g[5] === 0)) {
    const v4 = `${g[6] >> 8}.${g[6] & 0xff}.${g[7] >> 8}.${g[7] & 0xff}`;
    return isPrivateIpv4(v4);
  }
  // 6to4 2002::/16 embeds an IPv4 in groups 1-2
  if (g[0] === 0x2002) {
    const v4 = `${g[1] >> 8}.${g[1] & 0xff}.${g[2] >> 8}.${g[2] & 0xff}`;
    if (isPrivateIpv4(v4)) return true;
  }
  return false;
}

export function isPrivateIp(ip) {
  if (typeof ip !== 'string' || !ip) return true;
  const clean = ip.trim().replace(/^\[|\]$/g, '');
  const kind = net.isIP(clean);
  if (kind === 4) return isPrivateIpv4(clean);
  if (kind === 6) return isPrivateIpv6(clean);
  return true; // not an IP at all => unsafe
}

/**
 * Validate that a user-supplied URL is safe to fetch server-side.
 * Returns { ok, url: URL|null, error: string|null }.
 * Bare domains ("example.com") are upgraded to https://.
 */
export async function validatePublicUrl(urlString) {
  const fail = (error) => ({ ok: false, url: null, error });
  if (typeof urlString !== 'string' || !urlString.trim()) {
    return fail('A URL is required.');
  }
  let raw = urlString.trim();
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(raw)) raw = `https://${raw}`;

  let url;
  try {
    url = new URL(raw);
  } catch {
    return fail('That does not look like a valid URL.');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return fail('Only http:// and https:// URLs can be checked.');
  }
  if (url.username || url.password) {
    return fail('URLs with embedded credentials are not allowed.');
  }
  const hostname = url.hostname.toLowerCase().replace(/\.$/, '');
  if (!hostname) return fail('The URL has no hostname.');
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname.endsWith('.intranet') ||
    hostname.endsWith('.home') ||
    hostname.endsWith('.corp')
  ) {
    return fail('Local or internal hostnames cannot be checked.');
  }

  // IP-literal host: check directly, no DNS needed.
  const literal = hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(literal)) {
    if (isPrivateIp(literal)) return fail('Private or reserved IP addresses cannot be checked.');
    return { ok: true, url, error: null };
  }

  // Hostname: resolve and require EVERY resolved address to be public,
  // so a name cannot smuggle a private address in alongside a public one.
  let records;
  try {
    records = await dns.promises.lookup(hostname, { all: true, verbatim: true });
  } catch {
    return fail(`Could not resolve the hostname "${hostname}". Check the domain is correct and live.`);
  }
  if (!records || records.length === 0) {
    return fail(`Could not resolve the hostname "${hostname}".`);
  }
  for (const record of records) {
    // 198.18/15 is the benchmarking range, also used by fake-IP DNS proxies
    // (common on dev machines). It is not a LAN/internal range, so a DNS
    // result in it is allowed; IP-literal 198.18.x URLs stay blocked above.
    if (/^198\.(18|19)\./.test(record.address)) continue;
    if (isPrivateIp(record.address)) {
      return fail('That hostname resolves to a private or reserved IP address and cannot be checked.');
    }
  }
  return { ok: true, url, error: null };
}
