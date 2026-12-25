// Reporting phase tests: audit comparison logic + cloud payload mapping.
// Run: node tests/reporting.test.mjs
import assert from 'node:assert';
import { compareAudits, issuePriority } from '../src/lib/audit-compare.mjs';
import { toCloudPayload } from '../src/lib/cloud-sync.mjs';

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log('PASS', name); };

const issue = (name, priority, category = 'Technical', extra = {}) =>
  ({ name, priority, category, url: 'https://example.com/', ...extra });

check('priority normalization incl not-tested', () => {
  assert.equal(issuePriority({ priority: 'not-tested' }), 'not-tested');
  assert.equal(issuePriority({ priority: 'passed' }), 'passed');
  assert.equal(issuePriority({ priority: 'critical' }), 'critical');
  assert.equal(issuePriority({}), 'warning');
});

const before = {
  scores: { overall: 60, technical: 50, onPage: 70, content: 80, local: 40 },
  issues: [
    issue('Missing title', 'critical', 'On-Page'),
    issue('Slow page', 'warning'),
    issue('No sitemap', 'warning'),
    issue('Canonical check', 'not-tested'),
    issue('HTTPS', 'passed'),
  ],
};
const after = {
  scores: { overall: 75, technical: 80, onPage: 70, content: 85, local: 40 },
  issues: [
    issue('Missing title', 'passed', 'On-Page'),
    issue('Slow page', 'warning'),
    issue('Broken links', 'critical', 'Links'),
    issue('Canonical check', 'warning'),
    issue('HTTPS', 'passed'),
    // 'No sitemap' absent with no passed evidence -> not comparable
  ],
};

check('compare deltas', () => {
  const c = compareAudits(before, after);
  assert.equal(c.deltas.overall.delta, 15);
  assert.equal(c.deltas.technical.delta, 30);
  assert.equal(c.deltas.onPage.delta, 0);
});

check('compare fixed/new/remaining/excluded', () => {
  const c = compareAudits(before, after);
  assert.deepEqual(c.fixed.map(i => i.name), ['Missing title']);
  assert.deepEqual(c.newlyDetected.map(i => i.name), ['Broken links']);
  assert.deepEqual(c.remaining.map(i => i.name), ['Slow page']);
  // Canonical was not-tested before -> excluded; No sitemap absent without
  // passed evidence -> excluded. Neither claimed fixed/new.
  assert.deepEqual(c.excludedNotTested.map(i => i.name).sort(), ['Canonical check', 'No sitemap']);
  assert.equal(c.counts.criticalBefore, 1);
  assert.equal(c.counts.criticalAfter, 1);
});

check('identical audits: no new/fixed, all remaining', () => {
  const c = compareAudits(before, before);
  assert.equal(c.counts.newlyDetected, 0);
  assert.equal(c.counts.fixed, 0);
  assert.equal(c.counts.remaining, 3);
  assert.equal(c.deltas.overall.delta, 0);
});

check('client payload keeps contact/notes/website/address', () => {
  const p = toCloudPayload('clients', {
    id: 'c1', userId: 'u1', name: 'Ali', company: 'Ali Plumbing',
    email: 'a@x.com', phone: '123', website: 'https://ali.example',
    address: '1 Main St', city: 'Austin', notes: 'VIP',
  });
  assert.equal(p.client_id, 'c1');
  assert.equal(p.website, 'https://ali.example');
  assert.equal(p.address, '1 Main St');
  assert.equal(p.notes, 'VIP');
  assert.equal(p.data.notes, 'VIP');
});

check('report payload has no sensitive fields', () => {
  const p = toCloudPayload('reports', {
    id: 'r1', userId: 'u1', reportTitle: 'SEO Report', clientName: 'Ali',
    websiteUrl: 'https://ali.example', companyName: 'Agency', score: 80,
  });
  const text = JSON.stringify(p).toLowerCase();
  assert.ok(!text.includes('password') && !text.includes('token') && !text.includes('secret'));
});

console.log(`\n${passed}/6 reporting tests PASS`);
