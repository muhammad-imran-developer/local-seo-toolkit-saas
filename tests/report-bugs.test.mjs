import assert from 'node:assert';
import { toCloudPayload } from '../src/lib/cloud-sync.mjs';
import { auditScore, auditScores, reportScore, reportScores } from '../src/lib/report-scores.mjs';
import fs from 'node:fs';

let n = 0; const t = (name, fn) => { fn(); n++; console.log('PASS', name); };

// Bug 2: score mapping, actual audit shape
t('audit scores.overall read (84)', () =>
  assert.equal(auditScore({ scores: { overall: 84, technical: 100, onPage: 99, content: 100, local: 20 } }), 84));
t('category scores read', () =>
  assert.deepEqual(auditScores({ scores: { overall: 84, technical: 100, onPage: 99, content: 100, local: 20 } }),
    { overall: 84, technical: 100, onPage: 99, content: 100, local: 20 }));
t('nested report.scores + legacy score', () => {
  assert.equal(auditScore({ report: { scores: { overall: 31 } } }), 31);
  assert.equal(auditScore({ score: 55 }), 55);
});
t('missing score stays null, never 0', () => {
  assert.equal(auditScore({}), null);
  assert.equal(reportScore({ score: null }, []), null);
});
t('old report falls back to linked audit', () =>
  assert.equal(reportScore({ score: null, auditId: 'a1' },
    [{ id: 'a1', scores: { overall: 84, local: 20 } }]), 84));
t('report own scores preferred', () =>
  assert.equal(reportScores({ scores: { overall: 70, local: 40 } }, []).local, 40));

// Bug 1: payload carries text client_id + full scores; migration fixes column type
t('report payload: text client_id, category scores, no uuid FK fields', () => {
  const p = toCloudPayload('reports', { id: '3i9snmf1my3w1sr1', userId: 'u-uuid',
    auditId: 'local-audit-id', websiteUrl: 'https://rodentcontrolrenton.com',
    score: 84, scores: { overall: 84, technical: 100, onPage: 99, content: 100, local: 20 } });
  assert.equal(p.client_id, '3i9snmf1my3w1sr1');
  assert.equal(p.scores.local, 20);
  assert.ok(!('audit_id' in p) && !('project_id' in p));
});
t('migration 0004 covers 4 uuid client_id tables, idempotent guards', () => {
  const sql = fs.readFileSync(new URL('../supabase/migrations/0004_fix_client_id_text.sql', import.meta.url), 'utf8');
  for (const tbl of ['projects', 'websites', 'business_profiles', 'seo_reports'])
    assert.ok(sql.includes(`'${tbl}'`), tbl);
  assert.ok(sql.includes("data_type = 'uuid'") && sql.includes('drop constraint'));
});
console.log(`\n${n}/${n} PASS`);
