// Phase 3: GBP 24 factors + 11 metrics model/score; schema @graph generation
// + validation (full, minimal, invalid); legacy schema types preserved.
// Run: node tests/gbp-schema-graph.test.mjs
import assert from 'node:assert';
import { GBP_FACTORS, GBP_METRICS, normalizeGbpFactors, gbpFactorScore, validateGbpMetrics, gbpMetricsList } from '../src/lib/gbp-factors.mjs';
import { generateGraphSchema, validateGraphInput, generateSchema, validateSchema } from '../src/lib/schema.js';

let passed = 0;
const check = (name, fn) => { fn(); passed += 1; console.log('PASS', name); };

check('exactly 24 factors in template order + 11 metrics', () => {
  assert.equal(GBP_FACTORS.length, 24);
  assert.equal(GBP_FACTORS[0].label, 'Listing Verified & Live');
  assert.equal(GBP_FACTORS[23].label, 'Geo-Tagged Photos');
  assert.equal(GBP_METRICS.length, 11);
  assert.deepEqual(GBP_METRICS.map((m) => m.label), [
    'Photos Quantity', 'Last Photo Updated', 'Total Posts', 'Last Post Date',
    'Total Reviews', 'Last Review Date', 'Response Rate %', 'Last Response Date',
    'Negative Reviews', '% Negative Responded', '% Positive Responded',
  ]);
});

check('score = YES/(YES+NO), Not Checked excluded, none checked = null', () => {
  const f = normalizeGbpFactors([
    { id: 'business-name', status: 'YES', notes: 'ok' },
    { label: 'Address', status: 'no' },
    { id: 'cover-photo', status: 'yes' },
  ]);
  assert.equal(f.length, 24);
  assert.equal(f.find((x) => x.id === 'business-name').notes, 'ok');
  const s = gbpFactorScore(f);
  assert.deepEqual([s.yes, s.no, s.notChecked, s.score], [2, 1, 21, 67]);
  assert.equal(gbpFactorScore([]).score, null);
  assert.equal(gbpFactorScore(normalizeGbpFactors({ 'business-name': 'yes' })).score, 100);
  // unknown ids/statuses never invent a YES
  assert.equal(normalizeGbpFactors([{ id: 'bogus', status: 'yes' }]).every((x) => x.status === 'not-checked'), true);
});

check('metrics: blanks stay not-entered, valid coerced, invalid rejected', () => {
  const today = new Date('2026-12-26T12:00:00');
  const ok = validateGbpMetrics({ photosQuantity: '42', responseRate: '87.55', lastPostDate: '2026-12-20', totalReviews: '' }, today);
  assert.deepEqual(ok.errors, []);
  assert.deepEqual(ok.cleaned, { photosQuantity: 42, responseRate: 87.6, lastPostDate: '2026-12-20' });
  const bad = validateGbpMetrics({ responseRate: 140, totalPosts: -1, lastReviewDate: '2027-01-01', negativeReviews: 9, totalReviews: 4 }, today);
  assert.equal(bad.errors.length, 4);
  assert.deepEqual(bad.cleaned, { totalReviews: 4 });
  assert.equal(gbpMetricsList({}).every((m) => m.value === null), true);
});

const FULL = {
  name: 'Acme Plumbing', url: 'https://acme.example.com', subtype: 'Plumber',
  logo: 'https://acme.example.com/logo.png', image: 'https://acme.example.com/team.jpg',
  description: 'Plumbers in Renton.', phone: '+1-425-555-0100', email: 'hi@acme.example.com',
  priceRange: '$$', additionalType: 'https://en.wikipedia.org/wiki/Plumber',
  sameAs: ['https://facebook.com/acme', 'https://instagram.com/acme'],
  address: '100 Main St', city: 'Renton', state: 'WA', zip: '98057', country: 'US',
  lat: '47.4829', lng: '-122.2171',
  contactTelephone: '+1-425-555-0100', contactEmail: 'hi@acme.example.com', contactType: 'customer service',
  areaCities: ['Renton', 'Kent'], areaPostalCodes: ['98057', '98032'], areaPlaces: ['Downtown Renton'],
  serviceTypes: ['Plumbing', 'Drain cleaning'], knowsAbout: ['Water heaters'],
  openingHoursSpecification: [{ dayOfWeek: ['Monday', 'Tuesday'], opens: '09:00', closes: '17:00' }],
  offers: [{ name: 'Drain cleaning', description: 'Same-day' }, { name: '', description: 'orphan' }],
  searchUrl: 'https://acme.example.com/?s={search_term_string}',
  serviceName: 'Plumbing services', serviceDescription: 'Residential plumbing', serviceType: 'Plumbing',
  priceCurrency: 'USD',
};

check('@graph full: 4 nodes, SearchAction, nested fields, no fake values', () => {
  const g = generateGraphSchema(FULL);
  assert.equal(g['@context'], 'https://schema.org');
  assert.deepEqual(g['@graph'].map((n) => n['@type']), ['WebSite', 'WebPage', 'Plumber', 'Service']);
  const [site, page, biz, svc] = g['@graph'];
  assert.equal(site.potentialAction['@type'], 'SearchAction');
  assert.match(site.potentialAction.target.urlTemplate, /\{search_term_string\}/);
  assert.equal(page.isPartOf['@id'], 'https://acme.example.com/#website');
  assert.equal(biz['@id'], 'https://acme.example.com/#localbusiness');
  assert.equal(biz.additionalType, FULL.additionalType);
  assert.equal(biz.contactPoint['@type'], 'ContactPoint');
  assert.deepEqual(biz.serviceType, ['Plumbing', 'Drain cleaning']);
  assert.deepEqual(biz.knowsAbout, ['Water heaters']);
  assert.equal(biz.hasOfferCatalog.itemListElement.length, 1); // nameless offer omitted
  const areaTypes = biz.areaServed.map((a) => a['@type']);
  assert.ok(areaTypes.includes('City') && areaTypes.includes('Place') && areaTypes.includes('PostalCodeRangeSpecification'));
  assert.equal(biz.openingHoursSpecification[0].opens, '09:00');
  assert.equal(svc.provider['@id'], biz['@id']);
  assert.equal(svc.offers.priceCurrency, 'USD');
  assert.equal(svc.offers.price, undefined); // never invented
  assert.deepEqual(validateGraphInput(FULL), ['Offer row 2 has a description but no name — it will be omitted.']);
  assert.deepEqual(validateGraphInput({ ...FULL, offers: [FULL.offers[0]] }), []);
  const v = validateSchema(JSON.stringify(g));
  assert.equal(v.valid, true);
  assert.equal(v.type, '@graph');
  assert.deepEqual(v.nodeTypes, ['WebSite', 'WebPage', 'Plumber', 'Service']);
});

check('@graph minimal: empty omitted, no SearchAction/Service without input', () => {
  const g = generateGraphSchema({ name: 'Solo Biz', url: 'https://solo.example.com' });
  assert.deepEqual(g['@graph'].map((n) => n['@type']), ['WebSite', 'WebPage', 'LocalBusiness']);
  const biz = g['@graph'][2];
  for (const k of ['telephone', 'address', 'geo', 'sameAs', 'hasOfferCatalog', 'aggregateRating']) {
    assert.equal(biz[k], undefined, k);
  }
  assert.equal(g['@graph'][0].potentialAction, undefined);
  const w = validateGraphInput({ name: 'Solo Biz', url: 'https://solo.example.com' });
  assert.ok(w.some((x) => /phone/.test(x)) && w.some((x) => /Service name/.test(x)) && w.some((x) => /address/.test(x)));
  assert.deepEqual(generateGraphSchema({})['@graph'], []);
});

check('@graph invalid: URL/phone/geo/hours/search warnings, geo omitted', () => {
  const bad = {
    name: 'Bad Co', url: 'notaurl', logo: 'ftp://x', sameAs: ['nope'],
    email: 'not-an-email', phone: 'abc', lat: '999', lng: '0',
    openingHoursSpecification: [{ dayOfWeek: ['Funday'], opens: '9am', closes: '25:00' }],
    searchUrl: 'https://bad.example.com/search',
    offers: [{ description: 'no name' }],
  };
  const w = validateGraphInput(bad).join('\n');
  for (const re of [/Website URL/, /Logo URL/, /sameAs/, /Email/, /Phone/, /latitude/, /Funday/, /opens/, /closes/, /search_term_string/, /Offer row 1/]) {
    assert.match(w, re);
  }
  const biz = generateGraphSchema(bad)['@graph'].find((n) => n['@type'] === 'LocalBusiness');
  assert.equal(biz.geo, undefined);
  assert.equal(validateSchema('{not json').valid, false);
  assert.equal(validateSchema('{"@context":"https://schema.org","@graph":[]}').valid, false);
});

check('existing 6 schema types + validator preserved', () => {
  for (const t of ['LocalBusiness', 'Organization', 'Service', 'FAQPage', 'BreadcrumbList', 'WebSite']) {
    const obj = generateSchema(t, { name: 'X', url: 'https://x.example.com', faqs: [{ q: 'Q?', a: 'A.' }], breadcrumbs: [{ name: 'Home', url: 'https://x.example.com' }] });
    assert.equal(obj['@type'], t);
  }
  assert.equal(generateSchema('Graph', FULL)['@graph'].length, 4);
});

console.log(`\n${passed} checks passed`);
