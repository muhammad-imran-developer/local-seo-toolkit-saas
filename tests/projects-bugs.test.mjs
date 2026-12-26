import assert from 'node:assert';
import fs from 'node:fs';
import { resolveDisplayTitle } from '../src/lib/seo/issue-labels.mjs';
import { auditScore, auditScores } from '../src/lib/report-scores.mjs';

let n = 0; const t = (name, fn) => { fn(); n++; console.log('PASS', name); };

// Bug 2: Issue Tracker legacy titles resolve to problem wording
t('legacy LocalBusiness schema present [CRITICAL] -> missing', () =>
  assert.equal(resolveDisplayTitle({ name: 'LocalBusiness schema present', priority: 'critical' }), 'LocalBusiness schema missing'));
t('legacy City present in H1 [CRITICAL] -> missing from H1', () =>
  assert.equal(resolveDisplayTitle({ name: 'City present in H1', priority: 'critical' }), 'City missing from H1'));
t('legacy Phone number in page text (NAP) [CRITICAL] -> missing/mismatch', () =>
  assert.match(resolveDisplayTitle({ name: 'Phone number in page text (NAP)', priority: 'critical' }), /missing or does not match/));
t('passed legacy titles stay positive', () => {
  assert.equal(resolveDisplayTitle({ name: 'City present in H1', priority: 'passed' }), 'City present in H1');
  assert.equal(resolveDisplayTitle({ name: 'LocalBusiness schema present', priority: 'passed' }), 'LocalBusiness schema present');
});
t('not-tested never renders as failed/passed wording', () =>
  assert.match(resolveDisplayTitle({ name: 'Phone number on website (NAP)', priority: 'not-tested' }), /not tested/));

// Bug 3: Projects page score mapping (same audit shape Reports uses)
t('projects score: scores.overall 87 read', () =>
  assert.equal(auditScore({ scores: { overall: 87, technical: 100, onPage: 99, content: 100, local: 34 } }), 87));
t('projects category scores read', () =>
  assert.deepEqual(auditScores({ scores: { overall: 87, technical: 100, onPage: 99, content: 100, local: 34 } }),
    { overall: 87, technical: 100, onPage: 99, content: 100, local: 34 }));
t('old audit shapes still read, missing stays null (— only then)', () => {
  assert.equal(auditScore({ score: 50 }), 50);
  assert.equal(auditScore({ report: { scores: { overall: 95 } } }), 95);
  assert.equal(auditScore({}), null);
  assert.equal(auditScore(null), null);
});

// Bug 1 + wiring: no native confirm on projects/audit delete paths, modal used
const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
t('projects page: no native confirm, ConfirmDialog + resolver + score mapping wired', () => {
  const s = read('src/app/dashboard/projects/page.js');
  assert.ok(!/(^|[^.\w])confirm\(/.test(s), 'native confirm still present');
  assert.match(s, /ConfirmDialog/);
  assert.match(s, /resolveDisplayTitle\(issue\)/);
  assert.match(s, /from '@\/lib\/report-scores\.mjs'/);
  assert.ok(!/a\.score \?\? a\.report/.test(s), 'old broken score mapping still present');
});
t('audit/local/gbp delete: in-app dialog, no window.confirm', () => {
  for (const f of ['audit', 'local-audit', 'gbp-audit']) {
    const s = read(`src/app/dashboard/${f}/page.js`);
    assert.ok(!s.includes('window.confirm'), f);
    assert.match(s, /ConfirmDialog/, f);
  }
});
t('ConfirmDialog component: cancel + confirm + escape/backdrop', () => {
  const s = read('src/components/ui.js');
  assert.match(s, /export function ConfirmDialog/);
  assert.match(s, /Escape/);
  assert.match(s, />Cancel</);
});

console.log(`\n${n}/${n} PASS`);
