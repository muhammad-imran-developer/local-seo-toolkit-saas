// Regression: the entire project must be English only. Muhammad flagged
// Roman Urdu text in the GBP Presence Check ("website link se", honest-limit
// box, toast, loading text, "Matlab" table header). This test scans all of
// src/ for Roman Urdu marker words/phrases and Arabic/Devanagari script and
// asserts none remain. Marker list uses distinctive words only, so English
// words containing those substrings (e.g. "per", "main", "sameAs") and
// identifiers (variable q, ki) do not false-positive.
// Run: node tests/english-only.test.mjs
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log('PASS', name); };

const MARKERS = [
  'karein', 'karain', 'nahi', 'nahin', 'matlab', 'baghair', 'neechay',
  'neeche', 'wahan', 'yehi', 'sakta', 'sakti', 'saktay', 'dein', 'dain',
  'chahiye', 'zaroor', 'zaroori', 'samajh', 'dekho', 'batao', 'bataein',
  'hona', 'hoti', 'karna', 'karne', 'karte', 'karti', 'karke', 'raha',
  'rahi', 'gaya', 'gayi', 'aaya', 'aayi', 'wala', 'wali', 'walay', 'apka',
  'aap', 'yeh', 'woh', 'bhi', 'aur', 'agar', 'lekin', 'phir', 'abhi',
  'kabhi', 'kuch', 'bilkul', 'bohat', 'zyada', 'pora', 'poora', 'poori',
  'kia', 'kya', 'kyun', 'kaisay', 'kahan', 'kaun', 'konsa', 'hamara',
  'hamari', 'mera', 'meri', 'uska', 'uski', 'iska', 'iski', 'liye',
  'pehle', 'bina', 'andar', 'bahar', 'samne', 'peechay', 'aagay',
  'theek', 'sahi', 'ghalat', 'acha', 'achha', 'naya', 'nayi', 'purana',
  'purani', 'maloom', 'pata', 'shayad', 'koshish', 'nazar', 'bani hui',
  'ho raha', 'ho rahi', 'link se', 'site ka', 'check karte',
];
const MARKER_RE = new RegExp(
  '\\b(' + MARKERS.map((m) => m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')\\b',
  'i',
);
// Arabic (incl. Urdu) and Devanagari script blocks.
const SCRIPT_RE = /[؀-ۿऀ-ॿ]/;

function sourceFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...sourceFiles(full));
    else if (/\.(js|jsx|mjs|ts|tsx|json|css)$/.test(entry.name)) out.push(full);
  }
  return out;
}

check('no Roman Urdu markers anywhere in src/', () => {
  const offenders = [];
  for (const file of sourceFiles('src')) {
    fs.readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
      if (MARKER_RE.test(line)) offenders.push(`${file}:${i + 1}: ${line.trim()}`);
    });
  }
  assert.deepStrictEqual(offenders, [], 'Roman Urdu found:\n' + offenders.join('\n'));
});

check('no Arabic/Urdu or Devanagari script anywhere in src/', () => {
  const offenders = [];
  for (const file of sourceFiles('src')) {
    fs.readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
      if (SCRIPT_RE.test(line)) offenders.push(`${file}:${i + 1}: ${line.trim()}`);
    });
  }
  assert.deepStrictEqual(offenders, [], 'Non-English script found:\n' + offenders.join('\n'));
});

check('GBP Presence Check strings are English', () => {
  const page = fs.readFileSync('src/app/dashboard/gbp-audit/page.js', 'utf8');
  for (const expected of [
    'GBP Presence Check — from the website link',
    'Please enter the website link.',
    'Checking the homepage and contact/about pages…',
    '<th>What it means</th>',
    'that is the final confirmation.',
  ]) {
    assert.ok(page.includes(expected), `missing English string: ${expected}`);
  }
});

console.log(`\nenglish-only: ${passed}/3 PASS`);
