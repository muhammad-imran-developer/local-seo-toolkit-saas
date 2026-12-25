// Rule-based local SEO content helpers.
//
// Everything here is template/pattern based — no AI API, no invented facts
// about a business (no fake ratings, awards, years or review counts). Where
// a fact was not supplied, the copy uses a neutral phrase or a [placeholder]
// the user must replace before publishing.

import { labelsForName, titleForOutcome } from './seo/issue-labels.mjs';

const clean = (v) => String(v ?? '').trim().replace(/\s+/g, ' ');

function titleCase(v) {
  const small = new Set(['in', 'near', 'for', 'and', 'of', 'the', 'a', 'an', 'to', 'with']);
  return clean(v)
    .toLowerCase()
    .split(' ')
    .map((w, i) => (i > 0 && small.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ');
}

function listOf(v) {
  if (Array.isArray(v)) return v.map(clean).filter(Boolean);
  if (typeof v === 'string') return v.split(/[\n,;]+/).map(clean).filter(Boolean);
  return [];
}

function joinNatural(items) {
  const list = items.filter(Boolean);
  if (list.length <= 1) return list[0] || '';
  if (list.length === 2) return `${list[0]} and ${list[1]}`;
  return `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
}

const withCounts = (items, key) =>
  [...new Set(items.filter(Boolean))].map((text) => ({
    [key]: text,
    length: text.length,
    characterCount: text.length,
  }));

/* ------------------------------------------------------------------ */
/* Meta titles & descriptions                                          */
/* ------------------------------------------------------------------ */

export function generateMetaTitles(input = {}) {
  const keyword = titleCase(input.keyword || input.service || 'Local Services');
  const city = titleCase(input.city || '');
  const business = clean(input.businessName || input.business || '');
  const inCity = city ? ` in ${city}` : '';
  const pipe = business ? ` | ${business}` : '';

  const titles = [
    `${keyword}${inCity}${pipe}`,
    `Best ${keyword}${inCity} – Fast, Reliable & Affordable${pipe}`,
    `${keyword} Near Me${city ? ` in ${city}` : ''} | Same-Day Service${pipe}`,
    `Top Rated ${keyword}${inCity}${pipe}`,
    `Affordable ${keyword}${inCity} – Free Quote${pipe}`,
    `${keyword}${inCity} | Book Online Today${pipe}`,
    business && city
      ? `${business} – Trusted ${keyword} in ${city}`
      : `Trusted ${keyword}${inCity} – Local Experts${pipe}`,
    `24/7 Emergency ${keyword}${inCity}${pipe}`,
  ];
  return withCounts(titles, 'title').slice(0, 8);
}

export function generateMetaDescriptions(input = {}) {
  const keyword = clean(input.keyword || input.service || 'local services').toLowerCase();
  const city = titleCase(input.city || '');
  const business = clean(input.businessName || input.business || '');
  const phone = clean(input.phone || '');
  const who = business || 'Our local team';
  const where = city ? ` in ${city}` : ' near you';
  const call = phone ? ` Call ${phone} today.` : ' Contact us today for a free quote.';

  const descriptions = [
    `Looking for ${keyword}${where}? ${who} provides fast, reliable and affordable service with upfront pricing.${call}`,
    `${business ? `${business} is` : 'We are'} your trusted local choice for ${keyword}${where}. Same-day appointments, honest quotes and quality work guaranteed.${call}`,
    `Need ${keyword}${where}? Get a free quote from a local, experienced team. Emergency and same-day service available.${call}`,
    `Top rated ${keyword}${where} by local customers. Transparent prices, no hidden fees and work done right the first time.${call}`,
    `Book ${keyword}${where} online in minutes. ${who} serves homes and businesses${city ? ` across ${city}` : ''} with friendly, professional service.${call}`,
    `Affordable ${keyword}${where} without cutting corners. Free estimates, flexible scheduling and local experts you can trust.${call}`,
  ];
  return withCounts(descriptions, 'description').slice(0, 6);
}

/* ------------------------------------------------------------------ */
/* Business description (GBP / directory copy)                         */
/* ------------------------------------------------------------------ */

export function generateBusinessDescription(input = {}) {
  const name = clean(input.businessName || input.name) || '[Your Business Name]';
  const category = clean(input.category || input.businessType || 'local service provider').toLowerCase();
  const city = titleCase(input.city || '');
  const services = listOf(input.services);
  const phone = clean(input.phone || '');
  const years = Number(input.years);
  const where = city ? ` in ${city}` : '';
  const serviceText = services.length
    ? joinNatural(services.map((s) => s.toLowerCase()))
    : 'a full range of professional services';
  const experience = Number.isFinite(years) && years > 0
    ? ` With ${years} years of experience, our team`
    : ' Our experienced local team';
  const cta = phone
    ? `Call ${phone} today to book your appointment or request a free quote.`
    : 'Contact us today to book your appointment or request a free quote.';

  const short = `${name} is a trusted ${category}${where}, offering ${serviceText}. ` +
    `We focus on honest pricing, fast response times and quality workmanship on every job. ${cta}`;

  const paragraphs = [
    `${name} is a locally owned ${category} serving customers${where} and the surrounding areas. ` +
      `We specialise in ${serviceText}, for both residential and commercial customers.`,
    `${experience} takes pride in clear communication from the first call to the finished job: ` +
      `upfront quotes with no hidden fees, arrival on time, and work completed to a high standard. ` +
      `Whether you need a routine service, an urgent repair or advice on the best option for your budget, ` +
      `we explain everything in plain language before we start.`,
    `Customers choose ${name} because we treat every property with care, keep our work areas clean, ` +
      `and stand behind the work we do. Same-day and emergency appointments are available where possible, ` +
      `and booking is simple by phone or online.`,
    cta,
  ];

  return { short, long: paragraphs.join('\n\n'), paragraphs };
}

/* ------------------------------------------------------------------ */
/* Location page outline                                               */
/* ------------------------------------------------------------------ */

export function locationPageOutline(input = {}) {
  const service = titleCase(input.service || input.keyword || 'Our Service');
  const city = titleCase(input.city || '[City]');
  const areas = listOf(input.areas || input.nearbyAreas);
  const areaText = areas.length ? joinNatural(areas.map(titleCase)) : 'the surrounding neighbourhoods';

  return [
    {
      heading: `${service} in ${city}`,
      points: [
        `H1 with the primary keyword: "${service} in ${city}"`,
        'Opening paragraph naming the service, the city and who it is for',
        'Trust signals above the fold: phone number, reviews summary, service guarantee',
        'Clear call to action (call / book / free quote)',
      ],
    },
    {
      heading: `Why Choose Us for ${service} in ${city}`,
      points: [
        'Local experience and knowledge of the area',
        'Licensed / insured / certified (only if true)',
        'Upfront pricing with no hidden fees',
        'Same-day or emergency availability',
        'Real customer reviews from the city',
      ],
    },
    {
      heading: `Our ${service} Services in ${city}`,
      points: [
        'List each sub-service with a short description',
        'Link each sub-service to its own service page',
        'Mention residential and commercial options where relevant',
      ],
    },
    {
      heading: `Areas We Serve Around ${city}`,
      points: [
        `Name the neighbourhoods and nearby towns you cover: ${areaText}`,
        'Link to other location pages (avoid duplicate copy between them)',
        'Embed a map or service-area image if available',
      ],
    },
    {
      heading: `How It Works`,
      points: [
        'Step 1: Contact / request a quote',
        'Step 2: Assessment and upfront price',
        'Step 3: Work completed and checked with you',
        'Step 4: Payment and aftercare / guarantee',
      ],
    },
    {
      heading: `${service} Prices in ${city}`,
      points: [
        'Starting prices or price ranges if you can publish them',
        'What affects the final price',
        'Free quote / estimate offer',
      ],
    },
    {
      heading: `Customer Reviews in ${city}`,
      points: [
        'Real reviews mentioning the city or neighbourhood',
        'Link to your Google Business Profile reviews',
        'Do not invent ratings or review counts',
      ],
    },
    {
      heading: `Frequently Asked Questions About ${service} in ${city}`,
      points: [
        'Answer 5-8 real local questions (price, timing, coverage, guarantees)',
        'Add FAQPage schema matching the visible answers',
      ],
    },
    {
      heading: `Book ${service} in ${city} Today`,
      points: [
        'Repeat the main call to action with phone number',
        'Opening hours and emergency availability',
        'Consistent name, address and phone (NAP) matching your Google profile',
      ],
    },
  ];
}

/* ------------------------------------------------------------------ */
/* FAQs                                                                */
/* ------------------------------------------------------------------ */

export function faqSuggestions(input = {}) {
  const service = clean(input.service || input.keyword || 'our service').toLowerCase();
  const city = titleCase(input.city || '');
  const business = clean(input.businessName || '');
  const where = city ? ` in ${city}` : '';
  const we = business || 'We';

  return [
    {
      q: `How much does ${service} cost${where}?`,
      a: `The cost of ${service}${where} depends on the size and complexity of the job. ${we} provide a clear, upfront quote before any work begins, with no hidden fees. Contact us for a free estimate tailored to your needs.`,
    },
    {
      q: `Do you offer same-day ${service}${where}?`,
      a: `Yes, same-day appointments are available for many ${service} jobs${where}, subject to availability. Call as early as possible and we will do our best to fit you in today.`,
    },
    {
      q: `Are you licensed and insured?`,
      a: `Yes. [Confirm your licence/insurance details here before publishing.] We are happy to show proof of insurance and any relevant certifications on request.`,
    },
    {
      q: `Which areas do you cover${city ? ` around ${city}` : ''}?`,
      a: `We serve customers${where} and in the surrounding neighbourhoods. If you are just outside the area, contact us and we will confirm whether we can help.`,
    },
    {
      q: `How do I book ${service}${where}?`,
      a: `Booking is simple: call us, send a message through the website, or request a free quote online. We will confirm a convenient appointment time and explain exactly what to expect.`,
    },
    {
      q: `Do you provide free quotes for ${service}?`,
      a: `Yes, quotes for ${service} are free and carry no obligation. We assess the job, explain your options and give you an upfront price before you decide.`,
    },
    {
      q: `How long does ${service} take?`,
      a: `Most ${service} jobs are completed in a single visit. Larger or more complex work may take longer; we will give you a realistic timeframe in your quote so you can plan around it.`,
    },
    {
      q: `Do you offer emergency ${service}${where}?`,
      a: `Emergency appointments are available for urgent ${service} problems${where}. Call us straight away and we will prioritise getting to you as quickly as possible.`,
    },
    {
      q: `What payment methods do you accept?`,
      a: `We accept [list your payment methods, e.g. cash, card and bank transfer]. Payment is only due once the work is complete and you are happy with the result.`,
    },
    {
      q: `Is your ${service} work guaranteed?`,
      a: `Yes, our workmanship is guaranteed. [Add your guarantee period here.] If anything is not right, contact us and we will put it right.`,
    },
    {
      q: `Why should I choose a local ${service} provider${where}?`,
      a: `A local provider knows the area, can usually reach you faster, and depends on local reputation and reviews. ${we} build our business on repeat customers and word of mouth${where}.`,
    },
    {
      q: `Can I get ${service} for my business as well as my home?`,
      a: `Yes, we provide ${service} for both residential and commercial customers${where}, including scheduled maintenance plans for businesses that need regular support.`,
    },
  ];
}

/**
 * Local FAQ set plus a ready-to-paste FAQPage JSON-LD object.
 * @returns {{faqs: Array<{q:string,a:string}>, schema: object}}
 */
export function localFaqGenerator(input = {}) {
  const faqs = faqSuggestions(input);
  const phone = clean(input.phone || '');
  if (phone) {
    faqs[4] = {
      ...faqs[4],
      a: `${faqs[4].a} You can reach us on ${phone}.`,
    };
  }
  const schema = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map(({ q, a }) => ({
      '@type': 'Question',
      name: q,
      acceptedAnswer: { '@type': 'Answer', text: a },
    })),
  };
  return { faqs, schema };
}

/* ------------------------------------------------------------------ */
/* Service page checklist                                              */
/* ------------------------------------------------------------------ */

export function servicePageChecklist(service) {
  const name = titleCase(clean(service) || 'Service');
  return [
    { item: 'Keyword-led H1', detail: `One H1 containing the service and city, e.g. "${name} in [City]".` },
    { item: 'Unique title tag & meta description', detail: '50-60 character title, 140-160 character description, both with the service + city and a reason to click.' },
    { item: 'Opening paragraph answers the search', detail: 'First 100 words: what the service is, who it is for, where you offer it, and how to book.' },
    { item: 'Sub-services listed with headings', detail: 'H2/H3 for each sub-service, each linking to its own page where one exists.' },
    { item: 'Benefits, not just features', detail: 'Explain outcomes for the customer: speed, price clarity, guarantee, cleanliness, aftercare.' },
    { item: 'Pricing guidance', detail: 'Starting prices or ranges, what affects cost, and a free-quote offer. No invented prices.' },
    { item: 'Trust signals', detail: 'Real reviews, licences, insurance, years in business (only facts you can prove).' },
    { item: 'Photos of real work', detail: 'Before/after or team photos with descriptive alt text including service + city where natural.' },
    { item: 'Service area section', detail: 'Neighbourhoods/towns covered, links to location pages, consistent NAP.' },
    { item: 'Process / how it works', detail: '3-5 simple steps from first contact to finished job.' },
    { item: 'FAQ section + FAQ schema', detail: '5-8 genuine questions; FAQPage JSON-LD matching the visible text exactly.' },
    { item: 'LocalBusiness / Service schema', detail: 'Valid JSON-LD with name, phone, address, area served and opening hours.' },
    { item: 'Internal links', detail: 'Link to related services, location pages and helpful blog posts with descriptive anchor text.' },
    { item: 'Clear calls to action', detail: 'Click-to-call phone number and booking/quote button above the fold and at the end.' },
    { item: 'Mobile-friendly & fast', detail: 'Readable text, tap targets, compressed images, no layout shift.' },
    { item: 'Enough unique content', detail: 'Aim for 600+ words of genuinely useful, non-duplicated copy for competitive services.' },
  ];
}

/* ------------------------------------------------------------------ */
/* Keyword placement + readability + suggestions                       */
/* ------------------------------------------------------------------ */

function wordList(text) {
  return clean(text).toLowerCase().match(/[a-z0-9']+/g) || [];
}

function countOccurrences(haystack, needle) {
  if (!needle) return 0;
  let count = 0;
  let idx = haystack.indexOf(needle);
  while (idx !== -1) {
    count += 1;
    idx = haystack.indexOf(needle, idx + needle.length);
  }
  return count;
}

export function keywordPlacement(input = {}) {
  const text = String(input.text || '');
  const keyword = clean(input.keyword).toLowerCase();
  const city = clean(input.city).toLowerCase();
  const lowerText = text.toLowerCase();
  const words = wordList(text);
  const wordCount = words.length;

  const keywordCount = keyword ? countOccurrences(lowerText, keyword) : 0;
  const keywordWords = keyword ? keyword.split(' ').length : 1;
  const density = wordCount
    ? Number((((keywordCount * keywordWords) / wordCount) * 100).toFixed(2))
    : 0;
  const cityCount = city ? countOccurrences(lowerText, city) : 0;
  const comboCount = keyword && city
    ? countOccurrences(lowerText, `${keyword} in ${city}`) +
      countOccurrences(lowerText, `${keyword} ${city}`)
    : 0;
  const firstHundred = words.slice(0, 100).join(' ');
  const inIntro = keyword ? firstHundred.includes(keyword) : false;
  const headingLines = text.split('\n').filter((l) => /^#{1,6}\s/.test(l.trim()));
  const inHeading = keyword
    ? headingLines.some((l) => l.toLowerCase().includes(keyword))
    : false;

  const checks = [
    {
      name: 'Keyword appears in the content',
      pass: keywordCount > 0,
      detail: keyword
        ? `"${keyword}" appears ${keywordCount} time${keywordCount === 1 ? '' : 's'}.`
        : 'No keyword provided.',
    },
    {
      name: 'Keyword in first 100 words',
      pass: inIntro,
      detail: inIntro
        ? 'The keyword appears early, which helps readers and search engines understand the page.'
        : 'Add the keyword naturally in the opening paragraph.',
    },
    {
      name: 'Keyword density in a healthy range (0.5%-2.5%)',
      pass: density >= 0.5 && density <= 2.5,
      detail: `Density is ${density}% across ${wordCount} words.` +
        (density > 2.5 ? ' This looks like keyword stuffing; use natural variations.' : ''),
    },
    {
      name: 'City mentioned',
      pass: city ? cityCount > 0 : true,
      detail: city
        ? `"${titleCase(city)}" appears ${cityCount} time${cityCount === 1 ? '' : 's'}.`
        : 'No city provided, check skipped.',
    },
    {
      name: 'Keyword + city combination used',
      pass: city ? comboCount > 0 : true,
      detail: city
        ? `"${keyword} in ${titleCase(city)}" style combinations appear ${comboCount} time${comboCount === 1 ? '' : 's'}.`
        : 'No city provided, check skipped.',
    },
    {
      name: 'Keyword in a heading',
      pass: headingLines.length ? inHeading : false,
      detail: headingLines.length
        ? (inHeading ? 'A heading contains the keyword.' : 'Add the keyword to an H1/H2 heading.')
        : 'No markdown headings (#) found in the pasted text; check your H1/H2 in the page editor.',
    },
    {
      name: 'Content length at least 300 words',
      pass: wordCount >= 300,
      detail: `${wordCount} words. Service/location pages usually need 600+ words of useful content to compete.`,
    },
    {
      name: 'No keyword stuffing',
      pass: density <= 3,
      detail: density <= 3
        ? 'Keyword usage looks natural.'
        : 'Keyword is repeated too often; replace some mentions with synonyms and pronouns.',
    },
  ];

  const score = Math.round((checks.filter((c) => c.pass).length / checks.length) * 100);
  return { checks, density, score, keywordCount, cityCount, wordCount };
}

function countSyllables(word) {
  const w = word.toLowerCase().replace(/[^a-z]/g, '');
  if (!w) return 0;
  if (w.length <= 3) return 1;
  const groups = w
    .replace(/(?:[^laeiouy]e|ed|es)$/, '')
    .replace(/^y/, '')
    .match(/[aeiouy]{1,2}/g);
  return Math.max(1, groups ? groups.length : 1);
}

export function readability(text) {
  const raw = String(text || '');
  const words = wordList(raw);
  const sentences = raw
    .split(/[.!?]+/)
    .map((s) => s.trim())
    .filter((s) => wordList(s).length > 0);
  const wordCount = words.length;
  const sentenceCount = Math.max(1, sentences.length);
  const syllables = words.reduce((sum, w) => sum + countSyllables(w), 0);

  if (!wordCount) {
    return {
      flesch: 0, grade: 0, words: 0, sentences: 0,
      avgSentenceLength: 0, longSentences: 0,
      verdict: 'No text provided.',
    };
  }

  const avgSentenceLength = Number((wordCount / sentenceCount).toFixed(1));
  const syllablesPerWord = syllables / wordCount;
  const flesch = Math.max(0, Math.min(100, Math.round(
    206.835 - 1.015 * (wordCount / sentenceCount) - 84.6 * syllablesPerWord,
  )));
  const grade = Math.max(0, Number((
    0.39 * (wordCount / sentenceCount) + 11.8 * syllablesPerWord - 15.59
  ).toFixed(1)));
  const longSentences = sentences.filter((s) => wordList(s).length > 25).length;

  let verdict;
  if (flesch >= 80) verdict = 'Very easy to read. Great for a general local audience.';
  else if (flesch >= 70) verdict = 'Easy to read. Suitable for most customers.';
  else if (flesch >= 60) verdict = 'Plain English. Fine for service pages.';
  else if (flesch >= 50) verdict = 'Fairly difficult. Consider shorter sentences.';
  else if (flesch >= 30) verdict = 'Difficult. Simplify wording and break up long sentences.';
  else verdict = 'Very difficult. Rewrite in shorter, simpler sentences.';

  return {
    flesch,
    grade,
    words: wordCount,
    sentences: sentences.length,
    avgSentenceLength,
    longSentences,
    verdict,
  };
}

export function contentSuggestions(input = {}) {
  const text = String(input.text || '');
  const keyword = clean(input.keyword);
  const city = clean(input.city);
  const placement = keywordPlacement(input);
  const read = readability(text);
  const suggestions = [];

  for (const check of placement.checks) {
    if (!check.pass) suggestions.push(`${check.name}: ${check.detail}`);
  }
  if (read.words > 0 && read.words < 600) {
    suggestions.push(`Expand the content: ${read.words} words is thin for a competitive local page. Add sub-service details, pricing guidance, process steps and FAQs.`);
  }
  if (read.flesch > 0 && read.flesch < 60) {
    suggestions.push(`Improve readability (Flesch ${read.flesch}): shorten sentences, use plain words and break text up with subheadings and bullet lists.`);
  }
  if (read.longSentences > 0) {
    suggestions.push(`${read.longSentences} sentence${read.longSentences === 1 ? ' is' : 's are'} longer than 25 words. Split them for easier scanning.`);
  }
  if (keyword && !text.toLowerCase().includes('near me')) {
    suggestions.push(`Consider adding a natural "near me" phrase, e.g. "${keyword.toLowerCase()} near me", in a heading or the introduction.`);
  }
  if (city && placement.cityCount > 0 && placement.cityCount < 3) {
    suggestions.push(`Mention ${titleCase(city)} a few more times in natural places (headings, service area section, FAQs) without forcing it.`);
  }
  if (!/\b(call|book|quote|contact|phone)\b/i.test(text)) {
    suggestions.push('Add a clear call to action: click-to-call phone number and a free-quote/booking prompt.');
  }
  if (!/\b(review|rated|testimonial|customers say)\b/i.test(text)) {
    suggestions.push('Add real customer reviews or testimonials to build trust (never invent ratings).');
  }
  if (!suggestions.length) {
    suggestions.push('Content looks solid. Keep it updated with fresh reviews, photos and seasonal service details.');
  }
  return suggestions;
}

/* ------------------------------------------------------------------ */
/* Review response templates                                           */
/* ------------------------------------------------------------------ */

export function reviewResponseTemplates(input = {}) {
  const business = clean(input.businessName || input.name) || '[Business Name]';
  const tone = clean(input.tone || 'professional').toLowerCase();
  const signOff = tone === 'friendly'
    ? `Thanks again from all of us at ${business}!`
    : tone === 'formal'
      ? `Kind regards, ${business}`
      : `Thank you, the ${business} team`;
  const warm = tone === 'friendly' ? 'We really appreciate you taking the time' : 'Thank you for taking the time';

  return [
    {
      label: '5-star review',
      template: `Hi [Customer Name], ${warm.toLowerCase()} to leave such a kind review. We are delighted you were happy with [service/detail they mentioned], and we will pass your words on to the team. We look forward to helping you again. ${signOff}`,
    },
    {
      label: '5-star review (short)',
      template: `Thank you, [Customer Name]! Reviews like yours mean a lot to a local business. Glad we could help with [service]. ${signOff}`,
    },
    {
      label: '4-star review',
      template: `Hi [Customer Name], thank you for the 4-star review and for choosing ${business}. We are glad [positive detail] went well. If there is anything we could have done to earn that fifth star, please tell us at [phone/email] — we genuinely want to improve. ${signOff}`,
    },
    {
      label: '4-star review (short)',
      template: `Thanks for your review, [Customer Name]. Happy to hear you were pleased overall — and we would love to know how we can make it a 5-star experience next time. ${signOff}`,
    },
    {
      label: 'Negative review',
      template: `Hi [Customer Name], we are very sorry your experience with ${business} fell short of the standard we aim for. This is not the service we want to be known for. Please contact us directly at [phone/email] so we can understand what happened and put it right. ${signOff}`,
    },
    {
      label: 'Negative review (specific complaint)',
      template: `Hello [Customer Name], thank you for your honest feedback about [issue they raised]. We take this seriously and have [action taken, e.g. reviewed the job with the team]. We would welcome the chance to make this right — please call us on [phone]. ${signOff}`,
    },
    {
      label: 'Rating with no comment (positive)',
      template: `Thank you for the [4/5]-star rating, [Customer Name]! We appreciate your support of a local business and hope to see you again soon. ${signOff}`,
    },
    {
      label: 'Rating with no comment (negative)',
      template: `Hi [Customer Name], we are sorry to see a low rating and would like to understand what went wrong. Please contact ${business} at [phone/email] so we can help. ${signOff}`,
    },
  ];
}

/* ------------------------------------------------------------------ */
/* Google Business Profile checklist score (manual data only)          */
/* ------------------------------------------------------------------ */

function countOf(v) {
  if (Array.isArray(v)) return v.filter(Boolean).length;
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string') {
    const n = Number(v.replace(/[^0-9.]/g, ''));
    if (v.trim() && Number.isFinite(n) && /^[0-9.,\s]+$/.test(v.trim())) return n;
    return listOf(v).length;
  }
  if (v === true) return 1;
  return 0;
}

function boolOf(v) {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'string') return /^(yes|true|y|done|active|sometimes|some)$/i.test(v.trim());
  return Boolean(v);
}

/**
 * Score a Google Business Profile from manually entered details.
 * This does NOT connect to Google: the score only reflects the completeness
 * and quality of the data the user typed in.
 */
export function gbpChecklistScore(input = {}) {
  const checks = [];
  const add = (name, status, detail, recommendation, weight = 1) => {
    const labels = labelsForName(name);
    const title = labels
      ? titleForOutcome(labels.id, status === 'pass' ? 'passed' : status)
      : name;
    checks.push({ name: title, checkId: labels && labels.id, status, detail, recommendation, weight });
  };

  const name = clean(input.name || input.businessName);
  add(
    'Business name',
    name ? 'pass' : 'fail',
    name ? `Name set: "${name}".` : 'No business name entered.',
    'Use your real-world business name exactly as it appears on signage — no keyword stuffing.',
  );

  const primary = clean(input.primaryCategory || input.category);
  add(
    'Primary category',
    primary ? 'pass' : 'fail',
    primary ? `Primary category: "${primary}".` : 'No primary category entered.',
    'Pick the most specific category that describes what the business IS (not what it sells).',
    2,
  );

  const additional = countOf(input.additionalCategories);
  add(
    'Additional categories',
    additional >= 2 ? 'pass' : additional === 1 ? 'warning' : 'fail',
    `${additional} additional categor${additional === 1 ? 'y' : 'ies'} entered.`,
    'Add relevant secondary categories for other core services (only ones that truly apply).',
  );

  const description = clean(input.description);
  const targetKeyword = clean(input.targetKeyword || input.keyword).toLowerCase();
  const descHasKeyword = targetKeyword
    ? description.toLowerCase().includes(targetKeyword)
    : null;
  let descStatus = 'fail';
  let descDetail = 'No business description entered.';
  if (description.length >= 250 && description.length <= 750) {
    descStatus = descHasKeyword === false ? 'warning' : 'pass';
    descDetail = `Description is ${description.length} characters (ideal 250-750).` +
      (descHasKeyword === false ? ` It does not mention "${targetKeyword}".` : '');
  } else if (description.length > 0) {
    descStatus = 'warning';
    descDetail = `Description is ${description.length} characters; Google allows up to 750, and 250+ reads as complete.`;
  }
  add(
    'Business description',
    descStatus,
    descDetail,
    'Write 250-750 characters: what you do, who for, where, and what makes you different. Mention core services naturally.',
    2,
  );

  const hours = input.hours;
  const hasHours = boolOf(hours) || countOf(hours) > 0 || clean(hours).length > 0;
  add(
    'Opening hours',
    hasHours ? 'pass' : 'fail',
    hasHours ? 'Opening hours entered.' : 'No opening hours entered.',
    'Set accurate regular hours and add special hours for holidays.',
    2,
  );

  const services = countOf(input.services);
  add(
    'Services listed',
    services >= 5 ? 'pass' : services >= 1 ? 'warning' : 'fail',
    `${services} service${services === 1 ? '' : 's'} entered.`,
    'List your core services with short descriptions (and prices where you can).',
    2,
  );

  const products = countOf(input.products);
  add(
    'Products listed',
    products >= 3 ? 'pass' : products >= 1 ? 'warning' : 'warning',
    `${products} product${products === 1 ? '' : 's'} entered.`,
    'Products are optional for service businesses, but adding key offers with photos helps clicks.',
  );

  const website = clean(input.website || input.url);
  add(
    'Website link',
    website ? 'pass' : 'fail',
    website ? `Website: ${website}` : 'No website entered.',
    'Link to the most relevant page (often the homepage or location page) with UTM tracking.',
    2,
  );

  const phone = clean(input.phone || input.telephone);
  add(
    'Phone number',
    phone ? 'pass' : 'fail',
    phone ? `Phone: ${phone}` : 'No phone number entered.',
    'Use a local number that matches your website exactly (NAP consistency).',
    2,
  );

  const address = clean(input.address);
  const serviceArea = boolOf(input.serviceAreaBusiness) || countOf(input.serviceAreas) > 0;
  add(
    'Address / service area',
    address || serviceArea ? 'pass' : 'fail',
    address
      ? `Address entered: ${address}`
      : serviceArea
        ? 'Service areas entered (no public address).'
        : 'No address or service area entered.',
    'Show your address if customers visit you; otherwise set service areas and hide the address.',
    2,
  );

  const photos = countOf(input.photos ?? input.photosCount);
  add(
    'Photos',
    photos >= 10 ? 'pass' : photos >= 3 ? 'warning' : 'fail',
    `${photos} photo${photos === 1 ? '' : 's'} entered.`,
    'Add at least 10 real photos: exterior, interior, team, and recent work. Keep adding new ones monthly.',
    2,
  );

  const reviews = countOf(input.reviews ?? input.reviewsCount ?? input.reviewCount);
  add(
    'Review count',
    reviews >= 25 ? 'pass' : reviews >= 10 ? 'warning' : reviews >= 1 ? 'warning' : 'fail',
    `${reviews} review${reviews === 1 ? '' : 's'} entered.`,
    'Ask every happy customer for a review and make it easy with a short review link. Never buy reviews.',
    2,
  );

  const rating = Number(input.avgRating ?? input.rating ?? input.averageRating);
  add(
    'Average rating',
    !Number.isFinite(rating) || rating <= 0
      ? 'fail'
      : rating >= 4.5 ? 'pass' : rating >= 4 ? 'warning' : 'fail',
    Number.isFinite(rating) && rating > 0
      ? `Average rating: ${rating} stars.`
      : 'No average rating entered.',
    'Aim for 4.5+ by fixing the issues raised in low reviews and earning more genuine reviews.',
    2,
  );

  const responds = boolOf(input.respondsToReviews ?? input.reviewResponses);
  add(
    'Responds to reviews',
    responds ? 'pass' : 'fail',
    responds ? 'You respond to reviews.' : 'No review responses recorded.',
    'Respond to every review — positive and negative — promptly and personally.',
  );

  const attributes = countOf(input.attributes);
  add(
    'Attributes',
    attributes >= 5 ? 'pass' : attributes >= 1 ? 'warning' : 'fail',
    `${attributes} attribute${attributes === 1 ? '' : 's'} entered.`,
    'Enable every attribute that applies (accessibility, payments, amenities, identity attributes).',
  );

  const postsRaw = input.postsFrequency ?? input.posts;
  const postsText = clean(postsRaw).toLowerCase();
  const postsPerMonth = typeof postsRaw === 'number' ? postsRaw : null;
  let postsStatus = 'fail';
  if (postsPerMonth !== null) {
    postsStatus = postsPerMonth >= 4 ? 'pass' : postsPerMonth >= 1 ? 'warning' : 'fail';
  } else if (/week/.test(postsText)) postsStatus = 'pass';
  else if (/month/.test(postsText)) postsStatus = 'warning';
  else if (/rare|never|none|no/.test(postsText)) postsStatus = 'fail';
  add(
    'Google Posts activity',
    postsStatus,
    postsText || postsPerMonth !== null
      ? `Posting frequency: ${postsText || `${postsPerMonth} per month`}.`
      : 'No posting activity entered.',
    'Publish a Google Post at least weekly: offers, updates, events and recent work.',
  );

  const qna = boolOf(input.qna ?? input.questionsAnswered) || countOf(input.qna) > 0;
  add(
    'Q&A section',
    qna ? 'pass' : 'fail',
    qna ? 'Q&A has questions/answers.' : 'No Q&A activity entered.',
    'Seed common questions yourself and answer them; monitor for new customer questions.',
  );

  const totalWeight = checks.reduce((sum, c) => sum + c.weight, 0);
  const earned = checks.reduce(
    (sum, c) => sum + (c.status === 'pass' ? c.weight : c.status === 'warning' ? c.weight / 2 : 0),
    0,
  );
  const score = totalWeight ? Math.round((earned / totalWeight) * 100) : 0;

  return {
    score,
    checks: checks.map(({ weight, ...rest }) => rest),
    note: 'Score is based only on the details entered manually in this tool. It is not live Google data.',
  };
}
