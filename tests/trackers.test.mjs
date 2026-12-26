// Phase 4: citations/off-page seed integrity + tracker model.
// Run: node tests/trackers.test.mjs
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import {
  TRACKER_STATUSES, OFFPAGE_CATEGORIES, validateTrackerEntry,
  newCitationEntry, newOffpageEntry, addEntry, updateEntry, removeEntry,
  hasSite, trackerProgress, offpageSummary, findTrackerRow, isTrackerRow,
  CITATIONS_TRACKER_TYPE, OFFPAGE_TRACKER_TYPE,
} from '../src/lib/trackers.mjs';

const citations = JSON.parse(readFileSync(new URL('../src/lib/data/citations.json', import.meta.url), 'utf8'));
const offpage = JSON.parse(readFileSync(new URL('../src/lib/data/offpage.json', import.meta.url), 'utf8'));

let passed = 0;
const check = (name, fn) => { fn(); passed += 1; console.log('PASS', name); };

check('citations seed counts: extracted/deduped consistent', () => {
  assert.equal(citations.meta.extractedRows, 412);
  assert.equal(citations.sites.length, citations.meta.dedupedRows);
  assert.equal(citations.meta.extractedRows - citations.meta.duplicatesRemoved, citations.meta.dedupedRows);
  assert.ok(citations.sites.length >= 350);
});

check('citations deduped by domain+name, unique ids', () => {
  const keys = citations.sites.map((s) => `${s.domain}|${s.name.toLowerCase()}`);
  assert.equal(new Set(keys).size, keys.length);
  assert.equal(new Set(citations.sites.map((s) => s.id)).size, citations.sites.length);
  // yelp.com appears twice in the sheet (metadata + bare tier list) -> once, with metadata
  const yelp = citations.sites.filter((s) => s.domain === 'yelp.com');
  assert.equal(yelp.length, 1);
  assert.equal(yelp[0].da, 93);
});

check('citations fields sane; DA labelled unverified; reachability tallies add up', () => {
  assert.match(citations.meta.daNote, /unverified/);
  for (const s of citations.sites) {
    assert.ok(s.name && s.domain, `missing name/domain: ${JSON.stringify(s)}`);
    assert.ok(s.da === null || (s.da >= 0 && s.da <= 100));
    assert.ok(['reachable', 'unreachable', 'unverified'].includes(s.reachability));
    if (s.submissionUrl) assert.match(s.submissionUrl, /^https?:\/\//);
  }
  const r = citations.meta.reachability;
  assert.equal(r.reachable + r.unreachable + r.unverified, citations.sites.length);
  assert.ok(r.reachable > 0);
});

check('offpage seed: 9 categories in order, counts consistent', () => {
  assert.deepEqual(offpage.categories.map((c) => c.name), OFFPAGE_CATEGORIES);
  const total = offpage.categories.reduce((n, c) => n + c.sites.length, 0);
  assert.equal(total, offpage.meta.dedupedRows);
  assert.equal(offpage.meta.extractedRows - offpage.meta.duplicatesRemoved, total);
  const r = offpage.meta.reachability;
  assert.equal(r.reachable + r.unreachable + r.unverified, total);
});

check('offpage known-dead platforms flagged unreachable, never deleted', () => {
  const all = offpage.categories.flatMap((c) => c.sites);
  for (const d of ['del.icio.us', 'folkd.com', 'answers.yahoo.com', 'getpocket.com']) {
    const s = all.find((x) => x.domain === d);
    assert.ok(s, `${d} missing`);
    assert.equal(s.knownDead, true);
    assert.equal(s.reachability, 'unreachable');
  }
  const bookmarks = all.find((x) => x.url.includes('/bookmarks'));
  assert.ok(bookmarks && bookmarks.knownDead && bookmarks.reachability === 'unreachable');
});

check('offpage forums/guest-posts carry sheet guidance, no invented sites', () => {
  for (const name of ['Forums', 'Guest Posts']) {
    const c = offpage.categories.find((x) => x.name === name);
    assert.equal(c.sites.length, 0);
    assert.ok(c.guidance.length > 20);
  }
});

check('tracker entry factories + CRUD are immutable', () => {
  const site = citations.sites[0];
  const e1 = newCitationEntry(site, 'e1');
  assert.equal(e1.status, 'Not Started');
  assert.equal(e1.napConsistency, 'Not checked');
  let entries = addEntry([], e1);
  assert.equal(hasSite(entries, site.id), true);
  entries = updateEntry(entries, 'e1', { status: 'Live', liveUrl: 'https://example.com/listing' });
  assert.equal(entries[0].status, 'Live');
  assert.equal(e1.status, 'Not Started'); // original untouched
  entries = removeEntry(entries, 'e1');
  assert.equal(entries.length, 0);
  const seed = offpage.categories[0].sites[0];
  const e2 = newOffpageEntry(seed, 'Foundational Links', 'e2');
  assert.equal(e2.category, 'Foundational Links');
  assert.equal(e2.targetUrl, seed.url);
});

check('validation: status/date/URL/DA/NAP rules', () => {
  assert.deepEqual(validateTrackerEntry({ siteName: 'Yelp' }, 'citations').errors, []);
  assert.ok(validateTrackerEntry({ siteName: '' }, 'citations').errors.length);
  assert.ok(validateTrackerEntry({ siteName: 'Yelp', status: 'Live' }, 'citations').errors.some((e) => /live URL/i.test(e)));
  assert.ok(validateTrackerEntry({ siteName: 'Yelp', submissionDate: '2026-02-30' }, 'citations').errors.length);
  assert.ok(validateTrackerEntry({ siteName: 'Yelp', liveUrl: 'notaurl' }, 'citations').errors.length);
  const bad = validateTrackerEntry({ siteName: 'X', status: 'Bogus', napConsistency: 'Bogus' }, 'citations');
  assert.equal(bad.entry.status, 'Not Started');
  assert.equal(bad.entry.napConsistency, 'Not checked');
  assert.ok(validateTrackerEntry({ siteName: 'X', da: '140' }, 'offpage').errors.length);
  assert.equal(validateTrackerEntry({ siteName: 'X', da: '55' }, 'offpage').entry.da, 55);
  assert.equal(validateTrackerEntry({ siteName: 'X', da: '' }, 'offpage').entry.da, null);
  assert.equal(validateTrackerEntry({ siteName: 'X', category: 'Nope' }, 'offpage').entry.category, 'Foundational Links');
});

check('progress + offpage summary math', () => {
  const entries = [
    { status: 'Live', category: 'Forums' }, { status: 'Live', category: 'Forums' },
    { status: 'Submitted', category: 'Guest Posts' }, { status: 'Rejected', category: 'Forums' },
    { status: 'Not Started', category: 'Guest Posts' },
  ];
  const p = trackerProgress(entries);
  assert.deepEqual([p.total, p.live, p.submitted, p.livePct], [5, 2, 1, 40]);
  assert.equal(trackerProgress([]).livePct, 0);
  const s = offpageSummary(entries);
  assert.deepEqual(s.byCategory.Forums, { total: 3, live: 2, submitted: 0 });
  assert.deepEqual(s.byCategory['Guest Posts'], { total: 2, live: 0, submitted: 1 });
  for (const st of TRACKER_STATUSES) assert.ok(st in p.byStatus);
});

check('tracker row lookup keyed by type+client+project', () => {
  const rows = [
    { id: '1', type: CITATIONS_TRACKER_TYPE, clientId: 'c1', projectId: '' },
    { id: '2', type: CITATIONS_TRACKER_TYPE, clientId: 'c1', projectId: 'p1' },
    { id: '3', type: OFFPAGE_TRACKER_TYPE, clientId: 'c1', projectId: '' },
    { id: '4', name: 'Real Business Profile' },
  ];
  assert.equal(findTrackerRow(rows, CITATIONS_TRACKER_TYPE, 'c1', '').id, '1');
  assert.equal(findTrackerRow(rows, CITATIONS_TRACKER_TYPE, 'c1', 'p1').id, '2');
  assert.equal(findTrackerRow(rows, OFFPAGE_TRACKER_TYPE, 'c2', ''), null);
  assert.equal(isTrackerRow(rows[0]), true);
  assert.equal(isTrackerRow(rows[3]), false);
});

console.log(`\n${passed} checks passed`);
