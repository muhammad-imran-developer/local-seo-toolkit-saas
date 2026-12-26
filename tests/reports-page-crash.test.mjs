// Regression: /dashboard/reports crashed with a client-side exception after
// the Master transformation. Root cause: a useEffect was placed AFTER the
// conditional `if (!user) return <Loading/>` early return, so React saw more
// hooks on the render after auth resolved than on the first render.
// This test statically guards every dashboard page against hooks after a
// conditional early return, and verifies PDF generation still works for a
// legacy-shaped audit (no scorecard/manualData) and a minimal audit.
// Run: node tests/reports-page-crash.test.mjs
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { generateReportPdf } from '../src/lib/pdf.js';

let passed = 0;
const check = async (name, fn) => { await fn(); passed++; console.log('PASS', name); };

const HOOK = /\b(useEffect|useState|useMemo|useRef|useCallback|useReducer)\s*\(/;
const EARLY_RETURN = /^\s*if\s*\([^)]*\)\s*return\s+</;

function hooksAfterEarlyReturn(file) {
  const all = fs.readFileSync(file, 'utf8').split('\n');
  const start = all.findIndex(l => l.includes('export default function'));
  const lines = start === -1 ? all : all.slice(start);
  let earlyReturnLine = -1;
  const offenders = [];
  lines.forEach((line, i) => {
    if (earlyReturnLine === -1 && EARLY_RETURN.test(line)) earlyReturnLine = i + 1;
    else if (earlyReturnLine !== -1 && HOOK.test(line) && !line.trim().startsWith('//')) {
      offenders.push(`${i + 1}: ${line.trim()}`);
    }
  });
  return offenders;
}

await check('no dashboard page calls a hook after a conditional early return', () => {
  const root = 'src/app/dashboard';
  const pages = [path.join(root, 'page.js'),
    ...fs.readdirSync(root, { withFileTypes: true })
      .filter(d => d.isDirectory())
      .map(d => path.join(root, d.name, 'page.js'))
      .filter(f => fs.existsSync(f))];
  for (const page of pages) {
    assert.deepStrictEqual(hooksAfterEarlyReturn(page), [], `${page} has hooks after early return`);
  }
});

await check('reports page cover-defaults effect is above the loading return', () => {
  const src = fs.readFileSync('src/app/dashboard/reports/page.js', 'utf8');
  const effectAt = src.indexOf('Cover defaults');
  const returnAt = src.indexOf('if (!user) return <Loading />;');
  assert.ok(effectAt > -1 && returnAt > -1 && effectAt < returnAt);
});

await check('PDF generates for legacy audit (no scorecard/manualData)', async () => {
  const legacy = {
    url: 'https://example.com/', createdAt: '2026-12-25T10:00:00.000Z',
    scores: { overall: 31, local: 20, technical: 50, onPage: 40, content: 30 },
    issues: [{ name: 'LocalBusiness schema present', priority: 'critical', category: 'Local',
      url: 'https://example.com/', explanation: 'None found.', why: 'Trust.', solution: 'Add schema.' }],
  };
  const out = await generateReportPdf({ websiteUrl: legacy.url, audit: legacy, reportTitle: 'Legacy test', download: false });
  assert.ok(Buffer.from(out.arrayBuffer).subarray(0, 4).toString() === '%PDF');
});

await check('PDF generates for minimal audit (missing fields)', async () => {
  const out = await generateReportPdf({ websiteUrl: 'https://example.com/', audit: { url: 'https://example.com/' }, download: false });
  assert.ok(Buffer.from(out.arrayBuffer).subarray(0, 4).toString() === '%PDF');
});

console.log(`\n${passed}/4 PASS`);
