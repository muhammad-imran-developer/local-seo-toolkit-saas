#!/usr/bin/env python3
"""Phase 4 seed extraction: citations + off-page sheets -> JSON.

Usage: python3 scripts/extract-trackers-seed.py <citations.xlsx> <offpage.xlsx>
Writes src/lib/data/citations.json and src/lib/data/offpage.json with
reachability='unverified'; run scripts/check-reachability.mjs afterwards
to fill reachable/unreachable from a bounded DNS + HEAD check.
DA values are copied exactly as listed in the source sheets (unverified).
"""
import json, re, sys
from datetime import date
from urllib.parse import urlparse
import openpyxl

DOMAIN_RE = re.compile(r'^[a-z0-9][a-z0-9.-]*\.[a-z]{2,}$', re.I)

def clean(v):
    return str(v).strip() if v is not None and str(v).strip() else ''

def parse_da(v):
    raw = clean(v)
    m = re.fullmatch(r'(\d{1,3})', raw)
    return (int(m.group(1)) if m else None), raw

def domain_of(name, url=''):
    base = re.sub(r'\s*\(.*\)\s*$', '', clean(name)).strip().lower()
    base = re.sub(r'^https?://', '', base).split('/')[0].removeprefix('www.')
    if DOMAIN_RE.match(base):
        return base
    host = urlparse(url).hostname if url.startswith('http') else None
    return host.removeprefix('www.') if host else ''

def slug(s):
    return re.sub(r'[^a-z0-9]+', '-', s.lower()).strip('-')[:80]

# ---------------------------------------------------------------- citations
def extract_citations(path):
    wb = openpyxl.load_workbook(path, data_only=True, read_only=True)
    ws = wb['Local Citations']
    rows = [r for r in ws.iter_rows(max_col=6, values_only=True)][1:]
    data = [r for r in rows if clean(r[0])]
    by_key = {}
    for r in data:
        name, typ, da_v, value, sub, notes = (clean(c) for c in r)
        submission = sub if sub.startswith('http') else ''
        domain = domain_of(name, submission)
        key = (domain or name.lower(), name.lower())
        da, da_raw = parse_da(da_v)
        entry = {
            'id': slug(domain or name), 'name': name, 'domain': domain,
            'type': typ or 'Uncategorised', 'da': da, 'daRaw': da_raw,
            'value': value, 'submissionUrl': submission,
            'submissionNote': '' if submission else sub,
            'notes': notes, 'reachability': 'unverified', 'reachabilityNote': '',
        }
        # Keep the richest duplicate (metadata rows beat bare tier-list rows).
        score = sum(bool(entry[k]) for k in ('type', 'daRaw', 'value', 'submissionUrl', 'notes'))
        if key not in by_key or score > by_key[key][0]:
            by_key[key] = (score, entry)
    sites = [e for _, e in by_key.values()]
    sites.sort(key=lambda e: (-(e['da'] if e['da'] is not None else -1), e['name'].lower()))
    # Unique ids even if two names share a domain slug.
    seen = {}
    for s in sites:
        if s['id'] in seen:
            seen[s['id']] += 1
            s['id'] = f"{s['id']}-{seen[s['id']]}"
        else:
            seen[s['id']] = 1
    return {
        'meta': {
            'source': '500 Local Business Citations sheet (Local Citations tab)',
            'extractedAt': date.today().isoformat(),
            'extractedRows': len(data), 'dedupedRows': len(sites),
            'duplicatesRemoved': len(data) - len(sites),
            'daNote': 'DA as listed in source sheet — unverified',
        },
        'sites': sites,
    }

# ------------------------------------------------------------------ offpage
CATEGORY_MAP = {
    'foundational links': 'Foundational Links',
    'local business citations': 'Local Citations',
    'social signals': 'Social Signals',
    'forum backlinks': 'Forums',
    'google satck, cloud, podcast links': 'Google Stack / Cloud / Podcast',
    'google stack, cloud, podcast links': 'Google Stack / Cloud / Podcast',
    'blog comments': 'Blog Comments',
    'guest posts': 'Guest Posts',
    'article marketing': 'Article Marketing',
    'slides': 'Slides / Document Sharing',
}
CATEGORY_ORDER = ['Foundational Links', 'Local Citations', 'Social Signals', 'Forums',
                  'Google Stack / Cloud / Podcast', 'Blog Comments', 'Guest Posts',
                  'Article Marketing', 'Slides / Document Sharing']
# Discontinued platforms: domain may still resolve, service is gone.
KNOWN_DEAD = {
    'del.icio.us': 'Delicious shut down — known discontinued platform',
    'folkd.com': 'Folkd shut down — known discontinued platform',
    'answers.yahoo.com': 'Yahoo Answers shut down in 2021 — known discontinued platform',
    'getpocket.com': 'Pocket shut down in 2025 — known discontinued platform',
}

def extract_offpage(path):
    wb = openpyxl.load_workbook(path, data_only=True, read_only=True)
    ws = wb.active
    cats = {name: {'name': name, 'guidance': [], 'sites': []} for name in CATEGORY_ORDER}
    current, extracted, dupes = None, 0, 0
    for row in ws.iter_rows(max_col=3, values_only=True):
        a, b = clean(row[0]), clean(row[1])
        if not a:
            continue
        header = CATEGORY_MAP.get(a.lower())
        if header:
            current = header
            continue
        if current is None or a.lower() == 'domain authority':
            continue
        is_url = a.startswith('http') or DOMAIN_RE.match(a.split('/')[0].removeprefix('www.'))
        if not is_url:
            cats[current]['guidance'].append(a)  # instruction / criteria rows
            continue
        extracted += 1
        url = a if a.startswith('http') else 'https://' + a
        domain = domain_of('', url) or domain_of(a)
        da, da_raw = parse_da(b)
        note = ''
        if '/bookmarks' in url and 'google.' in domain:
            note = 'Google Bookmarks shut down — known discontinued platform'
        elif domain in KNOWN_DEAD:
            note = KNOWN_DEAD[domain]
        entry = {
            'id': slug(current + '-' + (domain or a)), 'name': domain or a,
            'url': url, 'domain': domain, 'da': da, 'daRaw': da_raw,
            'reachability': 'unverified', 'reachabilityNote': note,
            'knownDead': bool(note),
        }
        # Dedupe within category by domain (sheet repeats e.g. amazon.com,
        # shoutmeloud.com, facebook.com groups, simplecast episode).
        if any(s['domain'] == domain and domain for s in cats[current]['sites']):
            dupes += 1
            continue
        cats[current]['sites'].append(entry)
    categories = []
    for name in CATEGORY_ORDER:
        c = cats[name]
        categories.append({'name': name, 'guidance': ' '.join(c['guidance']),
                           'sites': c['sites']})
    total = sum(len(c['sites']) for c in categories)
    return {
        'meta': {
            'source': 'Off-Page Strategy Sheet',
            'extractedAt': date.today().isoformat(),
            'extractedRows': extracted, 'dedupedRows': total,
            'duplicatesRemoved': dupes,
            'daNote': 'DA as listed in source sheet — unverified',
        },
        'categories': categories,
    }

if __name__ == '__main__':
    citations = extract_citations(sys.argv[1])
    offpage = extract_offpage(sys.argv[2])
    with open('src/lib/data/citations.json', 'w') as f:
        json.dump(citations, f, indent=1, ensure_ascii=False)
    with open('src/lib/data/offpage.json', 'w') as f:
        json.dump(offpage, f, indent=1, ensure_ascii=False)
    print('citations', citations['meta'])
    print('offpage', offpage['meta'])
    for c in offpage['categories']:
        print(' ', c['name'], len(c['sites']), 'guidance:', c['guidance'][:80])
