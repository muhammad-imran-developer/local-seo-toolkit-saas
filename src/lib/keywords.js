// Rule-based local keyword research.
//
// IMPORTANT (honesty): this module generates keyword *ideas* from patterns
// only. It has no keyword database behind it, so it never invents search
// volume, keyword difficulty or CPC. Those metrics are reported as
// "Unavailable" in the CSV export until a real data source is connected.

const clean = (v) => String(v ?? '').trim().replace(/\s+/g, ' ');
const lower = (v) => clean(v).toLowerCase();

function slugify(v) {
  return lower(v).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

// Synonym / related-service maps for common local trades. `terms` are the
// ways people name the business itself; `services` are the individual
// services that become related-service and long-tail combinations.
const TRADE_MAP = [
  {
    match: ['plumb', 'drain'],
    terms: ['plumber', 'plumbing', 'plumbing services', 'plumbing company'],
    services: [
      'drain cleaning', 'blocked drain repair', 'leak repair', 'water heater installation',
      'water heater repair', 'pipe repair', 'burst pipe repair', 'bathroom plumbing',
      'kitchen plumbing', 'toilet repair', 'sewer line repair', 'faucet repair',
    ],
  },
  {
    match: ['dent', 'orthodont'],
    terms: ['dentist', 'dental clinic', 'dental care', 'dental services'],
    services: [
      'teeth cleaning', 'teeth whitening', 'dental implants', 'root canal treatment',
      'braces', 'invisalign', 'tooth extraction', 'dental crowns', 'cosmetic dentistry',
      'kids dentist', 'emergency dental care', 'dentures',
    ],
  },
  {
    match: ['lawyer', 'attorney', 'legal', 'law firm'],
    terms: ['lawyer', 'attorney', 'law firm', 'legal services'],
    services: [
      'family lawyer', 'divorce lawyer', 'personal injury lawyer', 'criminal defense lawyer',
      'immigration lawyer', 'business lawyer', 'property lawyer', 'legal consultation',
      'car accident lawyer', 'estate planning lawyer',
    ],
  },
  {
    match: ['roof'],
    terms: ['roofer', 'roofing', 'roofing company', 'roofing services'],
    services: [
      'roof repair', 'roof replacement', 'roof installation', 'roof inspection',
      'leaking roof repair', 'shingle roofing', 'metal roofing', 'flat roof repair',
      'gutter installation', 'storm damage roof repair',
    ],
  },
  {
    match: ['electric'],
    terms: ['electrician', 'electrical services', 'electrical contractor', 'electrician services'],
    services: [
      'electrical repair', 'wiring installation', 'circuit breaker repair', 'lighting installation',
      'ceiling fan installation', 'generator installation', 'panel upgrade', 'outlet repair',
      'home rewiring', 'electrical inspection',
    ],
  },
  {
    match: ['hvac', 'heating', 'air condition', 'furnace', 'ac repair'],
    terms: ['hvac', 'hvac services', 'heating and cooling', 'air conditioning services'],
    services: [
      'ac repair', 'ac installation', 'furnace repair', 'furnace installation',
      'heating repair', 'duct cleaning', 'hvac maintenance', 'thermostat installation',
      'heat pump repair', 'air conditioner service',
    ],
  },
  {
    match: ['clean', 'maid', 'janitorial'],
    terms: ['cleaning services', 'house cleaning', 'cleaning company', 'maid service'],
    services: [
      'deep cleaning', 'move out cleaning', 'move in cleaning', 'office cleaning',
      'carpet cleaning', 'window cleaning', 'post construction cleaning',
      'recurring house cleaning', 'kitchen deep cleaning', 'bathroom cleaning',
    ],
  },
  {
    match: ['salon', 'barber', 'hair', 'beauty', 'spa'],
    terms: ['hair salon', 'salon', 'beauty salon', 'hairdresser'],
    services: [
      'haircut', 'hair coloring', 'balayage', 'hair styling', 'bridal makeup',
      'manicure and pedicure', 'facial treatment', 'hair treatment', 'beard trim',
      'keratin treatment',
    ],
  },
  {
    match: ['restaurant', 'cafe', 'food', 'pizza', 'bakery'],
    terms: ['restaurant', 'cafe', 'food delivery', 'dining'],
    services: [
      'family restaurant', 'breakfast', 'lunch specials', 'dinner', 'takeaway food',
      'food delivery', 'catering services', 'birthday party venue', 'outdoor seating',
      'halal restaurant',
    ],
  },
  {
    match: ['mechanic', 'auto repair', 'car repair', 'garage', 'tyre', 'tire'],
    terms: ['mechanic', 'auto repair', 'car repair', 'auto repair shop'],
    services: [
      'brake repair', 'oil change', 'car diagnostics', 'engine repair',
      'transmission repair', 'car battery replacement', 'tire replacement',
      'air conditioning repair', 'suspension repair', 'mobile mechanic',
    ],
  },
  {
    match: ['real estate', 'realtor', 'property', 'estate agent'],
    terms: ['real estate agent', 'realtor', 'real estate agency', 'property dealer'],
    services: [
      'homes for sale', 'houses for sale', 'apartments for rent', 'property valuation',
      'sell my house', 'buy a house', 'commercial property', 'luxury homes',
      'first time home buyer help', 'property management',
    ],
  },
];

function tradeProfile(keyword, businessType) {
  const haystack = `${lower(businessType)} ${lower(keyword)}`;
  const hit = TRADE_MAP.find((t) => t.match.some((m) => haystack.includes(m)));
  if (hit) {
    // Keep the user's own keyword first so their exact wording is covered.
    const terms = [...new Set([lower(keyword), ...hit.terms].filter(Boolean))];
    return { terms, services: hit.services };
  }
  const base = lower(keyword) || lower(businessType) || 'local service';
  const terms = [...new Set([
    base,
    base.endsWith('services') ? base : `${base} services`,
    `${base} company`,
    `${base} specialist`,
  ])];
  return { terms, services: [] };
}

// Intent classification for a single keyword. Order matters: a question is
// informational even if it mentions price ("how much does a plumber cost").
export function classifyIntent(keyword, fallback = 'local') {
  const k = ` ${lower(keyword)} `;
  if (/^\s*(how|what|why|when|where|who|which|can|do|does|should|is|are)\b/.test(k)) {
    return 'informational';
  }
  if (/\b(cost|price|prices|pricing|quote|hire|book|booking|buy|order|cheap|cheapest|affordable|discount|deal|offer|free estimate)\b/.test(k)) {
    return 'transactional';
  }
  if (/\b(best|top rated|top|reviews?|rated|compare|comparison|vs|versus|recommended|trusted|professional)\b/.test(k)) {
    return 'commercial';
  }
  if (/\b(near me|nearby|emergency|24 hour|24\/7|same day|open now|in my area|local)\b/.test(k)) {
    return 'local';
  }
  if (/\b(how to|guide|tips|signs|causes|problems|diy)\b/.test(k)) return 'informational';
  return fallback;
}

const PAGE_LABEL = {
  location: 'Location page',
  service: 'Service page',
  landing: 'Landing page',
  blog: 'Blog post',
};

function pageFor(groupKey, keyword, city) {
  switch (groupKey) {
    case 'service-city':
      return { pageType: 'location', suggestedPage: `/${slugify(keyword)}/` };
    case 'near-me':
    case 'emergency':
    case 'transactional':
      return { pageType: 'landing', suggestedPage: city ? `/${slugify(keyword)}/` : 'Homepage / landing page' };
    case 'informational':
    case 'question':
      return { pageType: 'blog', suggestedPage: `/blog/${slugify(keyword)}/` };
    case 'related':
      return { pageType: 'service', suggestedPage: `/${slugify(keyword.replace(new RegExp(`\\s+in\\s+${city}$`, 'i'), ''))}/` };
    default:
      return { pageType: 'service', suggestedPage: city ? `/${slugify(keyword)}/` : 'Service page' };
  }
}

/**
 * Generate grouped local keyword ideas.
 * @param {{keyword?:string, city?:string, country?:string, businessType?:string}} input
 * @returns {{groups:Array<{name:string,intent:string,keywords:Array<{keyword:string,intent:string,pageType:string,suggestedPage:string}>}>, total:number}}
 */
export function generateKeywords(input = {}) {
  const keyword = lower(input.keyword) || lower(input.businessType);
  const city = lower(input.city);
  const country = lower(input.country);
  const businessType = clean(input.businessType);
  if (!keyword) return { groups: [], total: 0 };

  const { terms, services } = tradeProfile(keyword, businessType);
  const main = terms[0];
  const inCity = city ? `in ${city}` : '';
  const citySuffix = city ? ` ${city}` : '';

  const rawGroups = [];
  const add = (key, name, intent, list) => rawGroups.push({ key, name, intent, list });

  // 1. Service + City
  const serviceCity = [];
  for (const term of terms) {
    if (city) {
      serviceCity.push(`${term} in ${city}`, `${term} ${city}`, `${city} ${term}`);
    }
    if (country && city) serviceCity.push(`${term} in ${city} ${country}`);
    if (!city && country) serviceCity.push(`${term} in ${country}`);
  }
  if (city) {
    serviceCity.push(
      `local ${main} in ${city}`,
      `${main} services in ${city}`,
      `professional ${main} in ${city}`,
      `trusted ${main} in ${city}`,
    );
  }
  add('service-city', 'Service + City', 'local', serviceCity);

  // 2. Near Me
  const nearMe = [];
  for (const term of terms.slice(0, 3)) {
    nearMe.push(`${term} near me`, `${term} near me open now`, `best ${term} near me`);
  }
  nearMe.push(
    `${main} nearby`,
    `${main} in my area`,
    `local ${main} near me`,
    `${main} near me with good reviews`,
    city ? `${main} near ${city}` : `${main} close to me`,
  );
  add('near-me', 'Near Me', 'local', nearMe);

  // 3. Emergency
  const emergency = [
    `emergency ${main}${citySuffix}`,
    city ? `emergency ${main} in ${city}` : `emergency ${main} near me`,
    `24 hour ${main}${citySuffix}`,
    `24/7 ${main}${citySuffix}`,
    `same day ${main}${citySuffix}`,
    `urgent ${main}${citySuffix}`,
    `${main} open now${citySuffix}`,
    `${main} emergency service${citySuffix}`,
  ];
  if (services.length) emergency.push(`emergency ${services[0]}${citySuffix}`);
  add('emergency', 'Emergency', 'local', emergency);

  // 4. Commercial (comparison / quality research)
  const commercial = [];
  for (const term of terms.slice(0, 2)) {
    commercial.push(
      `best ${term}${citySuffix}`,
      city ? `best ${term} in ${city}` : `best ${term} near me`,
      `top rated ${term}${citySuffix}`,
      `${term} reviews${citySuffix}`,
      `trusted ${term}${citySuffix}`,
      `professional ${term}${citySuffix}`,
      `recommended ${term}${citySuffix}`,
      `licensed ${term}${citySuffix}`,
    );
  }
  commercial.push(`best rated ${main} near me`, `${main} with good reviews${citySuffix}`);
  add('commercial', 'Commercial', 'commercial', commercial);

  // 5. Transactional (hire / cost / price / quote / book)
  const transactional = [
    `hire ${main}${citySuffix}`,
    city ? `hire a ${main} in ${city}` : `hire a ${main} near me`,
    `${main} cost${citySuffix}`,
    `how much does a ${main} cost${citySuffix}`,
    `${main} price${citySuffix}`,
    `${main} prices${citySuffix}`,
    `${main} pricing${citySuffix}`,
    `get a ${main} quote${citySuffix}`,
    `${main} free quote${citySuffix}`,
    `${main} free estimate${citySuffix}`,
    `book ${main}${citySuffix}`,
    `book a ${main} online${citySuffix}`,
    `affordable ${main}${citySuffix}`,
    `cheap ${main}${citySuffix}`,
    `cheapest ${main}${citySuffix}`,
    `${main} offers${citySuffix}`,
    `${main} discount${citySuffix}`,
  ];
  if (services.length) {
    transactional.push(`${services[0]} cost${citySuffix}`, `${services[0]} price${citySuffix}`);
  }
  add('transactional', 'Transactional', 'transactional', transactional);

  // 6. Informational
  const informational = [
    `how to choose a ${main}`,
    `how to find a good ${main}${citySuffix}`,
    `what does a ${main} do`,
    `when to call a ${main}`,
    `why hire a professional ${main}`,
    `best time to book a ${main}`,
    `${main} tips`,
    `common ${main} problems`,
    `signs you need a ${main}`,
    `${main} checklist`,
    `questions to ask a ${main}`,
    `how often should you book a ${main}`,
  ];
  if (services.length) {
    informational.push(
      `how much does ${services[0]} cost`,
      `what is ${services[0]}`,
      `benefits of ${services[0]}`,
    );
  }
  add('informational', 'Informational', 'informational', informational);

  // 7. Question-based
  const questions = [
    `how much does a ${main} charge${citySuffix}`,
    `how do i find a ${main} near me`,
    `what should i look for in a ${main}`,
    `can a ${main} come the same day`,
    `do ${main}s offer free quotes`,
    `how long does a ${main} visit take`,
    `why is my ${main} bill so high`,
    `when should i call an emergency ${main}`,
    `what qualifications should a ${main} have`,
    `how to compare ${main} quotes`,
  ];
  if (services.length) {
    questions.push(
      `how much does ${services[0]} cost${citySuffix}`,
      `how long does ${services[0]} take`,
    );
  }
  add('question', 'Question-Based', 'informational', questions);

  // 8. Long-tail
  const modifiers = [
    'residential', 'commercial', 'affordable', 'top rated', 'best', 'cheap',
    '24 hour', 'same day', 'licensed', 'professional', 'experienced', 'local',
  ];
  const longTail = [];
  for (const mod of modifiers) {
    if (city) {
      longTail.push(`${mod} ${main} in ${city}`, `${mod} ${main} near ${city}`);
    } else {
      longTail.push(`${mod} ${main} near me`);
    }
  }
  longTail.push(
    city ? `${main} for homes in ${city}` : `${main} for homes near me`,
    city ? `${main} for businesses in ${city}` : `${main} for businesses near me`,
    city ? `same day ${main} service in ${city}` : 'same day service near me',
    city ? `24 hour emergency ${main} in ${city}` : `24 hour emergency ${main} near me`,
    `affordable ${main} with free quote${citySuffix}`,
    `best cheap ${main}${citySuffix}`,
  );
  add('long-tail', 'Long-Tail', 'commercial', longTail);

  // 9. Related service combinations
  const related = [];
  for (const service of services) {
    if (city) {
      related.push(`${service} in ${city}`, `${service} ${city}`, `best ${service} in ${city}`);
    } else {
      related.push(`${service} near me`, `best ${service} near me`);
    }
  }
  if (!services.length) {
    for (const term of terms.slice(1)) {
      related.push(city ? `${term} in ${city}` : `${term} near me`);
    }
    related.push(
      city ? `${main} consultation in ${city}` : `${main} consultation near me`,
      city ? `${main} maintenance in ${city}` : `${main} maintenance near me`,
    );
  }
  add('related', 'Related Services', 'local', related);

  // Dedupe globally (first occurrence wins, so a keyword keeps the group
  // where it fits best) and attach intent + page mapping.
  const seen = new Set();
  const groups = [];
  let total = 0;
  for (const group of rawGroups) {
    const keywords = [];
    for (const raw of group.list) {
      const kw = lower(raw);
      if (!kw || seen.has(kw)) continue;
      seen.add(kw);
      const intent = classifyIntent(kw, group.intent);
      const { pageType, suggestedPage } = pageFor(group.key, kw, city);
      keywords.push({ keyword: kw, intent, pageType, suggestedPage });
    }
    if (keywords.length) {
      groups.push({ name: group.name, intent: group.intent, keywords });
      total += keywords.length;
    }
  }

  return { groups, total };
}

function csvCell(value) {
  const s = String(value ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * CSV export. Search volume / difficulty / CPC are always "Unavailable":
 * this tool has no keyword-metrics data source and must not invent numbers.
 */
export function keywordsToCsv(result) {
  const header = 'Keyword,Group,Intent,Suggested Page,Search Volume,Keyword Difficulty,CPC';
  const rows = [header];
  const groups = Array.isArray(result?.groups) ? result.groups : [];
  for (const group of groups) {
    for (const item of group.keywords || []) {
      rows.push([
        csvCell(item.keyword),
        csvCell(group.name),
        csvCell(item.intent),
        csvCell(item.suggestedPage || PAGE_LABEL[item.pageType] || ''),
        'Unavailable',
        'Unavailable',
        'Unavailable',
      ].join(','));
    }
  }
  return rows.join('\n');
}
