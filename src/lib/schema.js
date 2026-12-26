// JSON-LD schema generation + validation (schema.org).
// Generators omit empty fields so the output never contains blank values,
// and never invent data (ratings, prices, hours) that was not supplied.

const clean = (v) => String(v ?? '').trim();
const isEmpty = (v) =>
  v === undefined || v === null || v === '' ||
  (Array.isArray(v) && v.length === 0) ||
  (typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === 0);

// Recursively strip empty values from an object/array.
function prune(value) {
  if (Array.isArray(value)) {
    const arr = value.map(prune).filter((v) => !isEmpty(v));
    return arr;
  }
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      const pv = prune(v);
      if (!isEmpty(pv)) out[k] = pv;
    }
    return out;
  }
  return typeof value === 'string' ? value.trim() : value;
}

function toArray(v) {
  if (Array.isArray(v)) return v.map(clean).filter(Boolean);
  if (typeof v === 'string') return v.split(/[\n,]+/).map(clean).filter(Boolean);
  return [];
}

function postalAddress(data = {}) {
  const a = (data.address && typeof data.address === 'object') ? data.address : {};
  const street = clean(a.streetAddress || data.streetAddress || data.street ||
    (typeof data.address === 'string' ? data.address : ''));
  const address = {
    '@type': 'PostalAddress',
    streetAddress: street,
    addressLocality: clean(a.addressLocality || data.addressLocality || data.city),
    addressRegion: clean(a.addressRegion || data.addressRegion || data.state || data.region),
    postalCode: clean(a.postalCode || data.postalCode || data.zip || data.zipCode),
    addressCountry: clean(a.addressCountry || data.addressCountry || data.country),
  };
  // Only emit an address when at least one real field was provided.
  const hasField = Object.entries(address).some(([k, v]) => k !== '@type' && v);
  return hasField ? address : undefined;
}

function geoCoordinates(data = {}) {
  const g = (data.geo && typeof data.geo === 'object') ? data.geo : {};
  const lat = Number(g.latitude ?? data.latitude ?? data.lat);
  const lng = Number(g.longitude ?? data.longitude ?? data.lng ?? data.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return undefined;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return undefined;
  return { '@type': 'GeoCoordinates', latitude: lat, longitude: lng };
}

function openingHours(data = {}) {
  // Preferred: openingHoursSpecification: [{dayOfWeek, opens, closes}]
  // (dayOfWeek may be a string, an array, or a full schema.org URL).
  const spec = data.openingHoursSpecification || data.hoursSpecification;
  if (Array.isArray(spec) && spec.length) {
    const rows = spec
      .map((row) => {
        if (!row || typeof row !== 'object') return null;
        const days = toArray(row.dayOfWeek || row.days || row.day).map((d) =>
          d.startsWith('http') ? d : `https://schema.org/${d.replace(/\s+/g, '')}`);
        return prune({
          '@type': 'OpeningHoursSpecification',
          dayOfWeek: days.length === 1 ? days[0] : days,
          opens: clean(row.opens || row.open),
          closes: clean(row.closes || row.close),
        });
      })
      .filter((r) => r && r.dayOfWeek && (r.opens || r.closes));
    if (rows.length) return { openingHoursSpecification: rows };
  }
  // Fallback: simple openingHours strings, e.g. "Mo-Fr 09:00-17:00".
  const simple = toArray(data.openingHours || data.hours);
  if (simple.length) return { openingHours: simple };
  return {};
}

function areaServed(data = {}) {
  // Structured (Phase 3 @graph): { cities, postalCodes, places, county }
  // or flat fields areaCities / areaPostalCodes / areaPlaces.
  const src = (data.areaServed && typeof data.areaServed === 'object' && !Array.isArray(data.areaServed))
    ? data.areaServed : {};
  const cities = toArray(src.cities || data.areaCities);
  const postalCodes = toArray(src.postalCodes || src.postalCode || data.areaPostalCodes);
  const places = toArray(src.places || data.areaPlaces);
  const county = clean(src.county || data.areaCounty);
  const structured = [
    ...(county ? [{ '@type': 'AdministrativeArea', name: county }] : []),
    ...cities.map((name) => ({ '@type': 'City', name })),
    ...places.map((name) => ({ '@type': 'Place', name })),
    ...postalCodes.map((postalCode) => ({ '@type': 'PostalCodeRangeSpecification', postalCode })),
  ];
  if (structured.length) return structured.length === 1 ? structured[0] : structured;
  const areas = toArray(Array.isArray(data.areaServed) ? data.areaServed : (data.areas || data.serviceAreas));
  if (!areas.length) return undefined;
  const mapped = areas.map((name) => ({ '@type': 'City', name }));
  return mapped.length === 1 ? mapped[0] : mapped;
}

function contactPoint(data = {}) {
  const c = (data.contactPoint && typeof data.contactPoint === 'object') ? data.contactPoint : {};
  const telephone = clean(c.telephone || data.contactTelephone);
  const email = clean(c.email || data.contactEmail);
  if (!telephone && !email) return undefined;
  return prune({
    '@type': 'ContactPoint',
    telephone,
    email,
    contactType: clean(c.contactType || data.contactType) || 'customer service',
    areaServed: clean(c.areaServed || data.contactAreaServed),
    availableLanguage: toArray(c.availableLanguage || data.availableLanguage || data.languages),
  });
}

function offerCatalog(data = {}) {
  const offers = Array.isArray(data.offers) ? data.offers : [];
  const items = offers
    .map((o) => {
      if (!o || typeof o !== 'object') return null;
      const name = clean(o.name);
      if (!name) return null;
      return {
        '@type': 'Offer',
        itemOffered: prune({
          '@type': 'Service',
          name,
          description: clean(o.description),
        }),
      };
    })
    .filter(Boolean);
  if (!items.length) return undefined;
  return { '@type': 'OfferCatalog', name: clean(data.offerCatalogName) || 'Services', itemListElement: items };
}

function aggregateRating(data = {}) {
  const r = (data.aggregateRating && typeof data.aggregateRating === 'object')
    ? data.aggregateRating : {};
  const ratingValue = Number(r.ratingValue ?? data.ratingValue ?? data.rating);
  const reviewCount = Number(r.reviewCount ?? data.reviewCount ?? data.reviewsCount);
  if (!Number.isFinite(ratingValue) || !Number.isFinite(reviewCount) || reviewCount <= 0) {
    return undefined;
  }
  return { '@type': 'AggregateRating', ratingValue, reviewCount };
}

function localBusiness(data) {
  return prune({
    '@context': 'https://schema.org',
    // Allow a more specific subtype, e.g. Plumber, Dentist, Restaurant.
    '@type': clean(data.subtype || data.businessType) || 'LocalBusiness',
    '@id': clean(data.id || (data.url ? `${clean(data.url).replace(/\/?$/, '/')}#localbusiness` : '')),
    name: clean(data.name || data.businessName),
    description: clean(data.description),
    url: clean(data.url || data.website),
    telephone: clean(data.telephone || data.phone),
    email: clean(data.email),
    image: clean(data.image),
    logo: clean(data.logo),
    priceRange: clean(data.priceRange),
    additionalType: clean(data.additionalType),
    address: postalAddress(data),
    geo: geoCoordinates(data),
    ...openingHours(data),
    contactPoint: contactPoint(data),
    areaServed: areaServed(data),
    serviceType: toArray(data.serviceTypes || data.serviceTypeList),
    knowsAbout: toArray(data.knowsAbout),
    hasOfferCatalog: offerCatalog(data),
    sameAs: toArray(data.sameAs || data.socialLinks || data.socialProfiles),
    aggregateRating: aggregateRating(data),
    hasMap: clean(data.hasMap || data.mapUrl || data.googleMapsUrl),
    currenciesAccepted: clean(data.currenciesAccepted),
    paymentAccepted: clean(data.paymentAccepted),
  });
}

function organization(data) {
  const contact = prune({
    '@type': 'ContactPoint',
    telephone: clean(data.telephone || data.phone),
    email: clean(data.email),
    contactType: clean(data.contactType) || 'customer service',
    areaServed: clean(data.contactAreaServed),
    availableLanguage: toArray(data.availableLanguage || data.languages),
  });
  const hasContact = contact.telephone || contact.email;
  return prune({
    '@context': 'https://schema.org',
    '@type': 'Organization',
    '@id': clean(data.id || (data.url ? `${clean(data.url).replace(/\/?$/, '/')}#organization` : '')),
    name: clean(data.name || data.businessName),
    legalName: clean(data.legalName),
    description: clean(data.description),
    url: clean(data.url || data.website),
    logo: clean(data.logo),
    image: clean(data.image),
    email: clean(data.email),
    telephone: clean(data.telephone || data.phone),
    foundingDate: clean(data.foundingDate),
    address: postalAddress(data),
    contactPoint: hasContact ? contact : undefined,
    sameAs: toArray(data.sameAs || data.socialLinks || data.socialProfiles),
  });
}

function service(data) {
  const providerName = clean(data.providerName || data.businessName || data.provider?.name);
  const provider = providerName
    ? prune({
        '@type': clean(data.providerType) || 'LocalBusiness',
        name: providerName,
        url: clean(data.providerUrl || data.url || data.website),
        telephone: clean(data.telephone || data.phone),
        address: postalAddress(data),
      })
    : undefined;
  const price = clean(data.price);
  const offers = price
    ? prune({
        '@type': 'Offer',
        price,
        priceCurrency: clean(data.priceCurrency || data.currency),
        url: clean(data.url || data.website),
        availability: clean(data.availability),
      })
    : undefined;
  return prune({
    '@context': 'https://schema.org',
    '@type': 'Service',
    name: clean(data.name || data.serviceName),
    serviceType: clean(data.serviceType || data.name || data.serviceName),
    description: clean(data.description),
    url: clean(data.url || data.website),
    image: clean(data.image),
    provider,
    areaServed: areaServed(data),
    offers,
    aggregateRating: aggregateRating(data),
  });
}

function faqPage(data) {
  const faqs = Array.isArray(data.faqs) ? data.faqs
    : Array.isArray(data.questions) ? data.questions
    : Array.isArray(data.mainEntity) ? data.mainEntity : [];
  const mainEntity = faqs
    .map((f) => {
      if (!f || typeof f !== 'object') return null;
      const q = clean(f.q || f.question || f.name);
      const a = clean(f.a || f.answer || f.acceptedAnswer?.text);
      if (!q || !a) return null;
      return {
        '@type': 'Question',
        name: q,
        acceptedAnswer: { '@type': 'Answer', text: a },
      };
    })
    .filter(Boolean);
  return prune({
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity,
  });
}

function breadcrumbList(data) {
  const items = Array.isArray(data.items) ? data.items
    : Array.isArray(data.breadcrumbs) ? data.breadcrumbs
    : Array.isArray(data.itemListElement) ? data.itemListElement : [];
  const itemListElement = items
    .map((item, i) => {
      if (!item || typeof item !== 'object') return null;
      const name = clean(item.name || item.label || item.title);
      const url = clean(item.url || item.item || item.href || item.link);
      if (!name) return null;
      return prune({
        '@type': 'ListItem',
        position: i + 1,
        name,
        item: url || undefined,
      });
    })
    .filter(Boolean)
    // Re-number after filtering so positions stay sequential from 1.
    .map((item, i) => ({ ...item, position: i + 1 }));
  return prune({
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement,
  });
}

function webSite(data) {
  const searchTemplate = clean(data.searchUrlTemplate || data.searchTemplate);
  const potentialAction = searchTemplate
    ? {
        '@type': 'SearchAction',
        target: { '@type': 'EntryPoint', urlTemplate: searchTemplate },
        'query-input': 'required name=search_term_string',
      }
    : undefined;
  const publisherName = clean(data.publisherName || data.businessName);
  return prune({
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': clean(data.id || (data.url ? `${clean(data.url).replace(/\/?$/, '/')}#website` : '')),
    name: clean(data.name || data.siteName),
    alternateName: clean(data.alternateName),
    description: clean(data.description),
    url: clean(data.url || data.website),
    inLanguage: clean(data.inLanguage || data.language),
    publisher: publisherName
      ? prune({ '@type': 'Organization', name: publisherName, url: clean(data.url || data.website) })
      : undefined,
    potentialAction,
  });
}

// ---- @graph generator (Phase 3): WebSite + WebPage + LocalBusiness + Service ----
// Empty fields are omitted, never filled with placeholder/fake values.
export function generateGraphSchema(data = {}) {
  const d = data || {};
  const url = clean(d.url || d.website);
  const base = url ? url.replace(/\/?$/, '/') : '';
  const name = clean(d.name || d.businessName);
  const searchTemplate = clean(d.searchUrlTemplate || d.searchTemplate || d.searchUrl);
  const hasSearch = searchTemplate.includes('{search_term_string}');

  const website = prune({
    '@type': 'WebSite',
    '@id': base ? `${base}#website` : '',
    url,
    name: clean(d.siteName) || name,
    description: clean(d.siteDescription),
    inLanguage: clean(d.inLanguage || d.language),
    publisher: base ? { '@id': `${base}#localbusiness` } : undefined,
    potentialAction: hasSearch ? {
      '@type': 'SearchAction',
      target: { '@type': 'EntryPoint', urlTemplate: searchTemplate },
      'query-input': 'required name=search_term_string',
    } : undefined,
  });

  const webpage = prune({
    '@type': 'WebPage',
    '@id': base ? `${base}#webpage` : '',
    url: clean(d.pageUrl) || url,
    name: clean(d.pageName) || name,
    description: clean(d.pageDescription) || clean(d.description),
    isPartOf: base ? { '@id': `${base}#website` } : undefined,
    about: base ? { '@id': `${base}#localbusiness` } : undefined,
    inLanguage: clean(d.inLanguage || d.language),
  });

  const business = localBusiness(d);
  delete business['@context'];
  if (base) business['@id'] = `${base}#localbusiness`;

  const serviceName = clean(d.serviceName || d.service?.name);
  const serviceNode = serviceName ? prune({
    '@type': 'Service',
    '@id': base ? `${base}#service` : '',
    name: serviceName,
    description: clean(d.serviceDescription || d.service?.description),
    serviceType: clean(d.serviceNodeType || d.serviceType) || serviceName,
    provider: base ? { '@id': `${base}#localbusiness` }
      : (name ? { '@type': clean(d.subtype || d.businessType) || 'LocalBusiness', name } : undefined),
    areaServed: areaServed(d),
    offers: clean(d.priceCurrency || d.currency) ? {
      '@type': 'Offer',
      priceCurrency: clean(d.priceCurrency || d.currency),
      ...(clean(d.servicePrice) ? { price: clean(d.servicePrice) } : {}),
    } : undefined,
  }) : null;

  const graph = [website, webpage, business, serviceNode]
    .filter((n) => n && Object.keys(n).length > 1);
  return { '@context': 'https://schema.org', '@graph': graph };
}

const DAY_NAMES = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday',
  'mo', 'tu', 'we', 'th', 'fr', 'sa', 'su'];
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;

// Field-level warnings for the @graph form (missing + invalid). Never blocks
// generation — empty fields are simply omitted from the output.
export function validateGraphInput(data = {}) {
  const d = data || {};
  const warnings = [];
  const url = clean(d.url || d.website);
  if (!clean(d.name || d.businessName)) warnings.push('Missing: business name.');
  if (!url) warnings.push('Missing: website URL (needed for @id links between graph nodes).');
  else if (!isValidUrl(url)) warnings.push('Website URL is not a valid absolute http(s) URL.');
  for (const [field, label] of [['logo', 'Logo URL'], ['image', 'Image URL'], ['pageUrl', 'Page URL']]) {
    if (clean(d[field]) && !isValidUrl(d[field])) warnings.push(`${label} is not a valid absolute http(s) URL.`);
  }
  toArray(d.sameAs).forEach((u, i) => {
    if (!isValidUrl(u)) warnings.push(`sameAs[${i + 1}] "${u}" is not a valid absolute URL.`);
  });
  if (clean(d.additionalType) && !isValidUrl(d.additionalType)) {
    warnings.push('additionalType should be a schema.org / Wikidata URL (e.g. https://en.wikipedia.org/wiki/Plumber).');
  }
  if (clean(d.email) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean(d.email))) {
    warnings.push('Email does not look like a valid email address.');
  }
  const phone = clean(d.telephone || d.phone);
  if (!phone) warnings.push('Missing: phone number.');
  else if (!/^\+?[\d\s\-()]{7,}$/.test(phone)) warnings.push('Phone does not look like a phone number; use international format, e.g. +1-555-123-4567.');
  const latRaw = d.latitude ?? d.lat; const lngRaw = d.longitude ?? d.lng;
  const hasLat = latRaw !== undefined && latRaw !== null && String(latRaw).trim() !== '';
  const hasLng = lngRaw !== undefined && lngRaw !== null && String(lngRaw).trim() !== '';
  if (hasLat !== hasLng) warnings.push('Geo: latitude and longitude must both be given — geo will be omitted.');
  if (hasLat && hasLng) {
    const lat = Number(latRaw); const lng = Number(lngRaw);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) warnings.push('Geo latitude must be a number between -90 and 90 — geo will be omitted.');
    if (!Number.isFinite(lng) || lng < -180 || lng > 180) warnings.push('Geo longitude must be a number between -180 and 180 — geo will be omitted.');
  }
  const spec = Array.isArray(d.openingHoursSpecification) ? d.openingHoursSpecification : [];
  spec.forEach((row, i) => {
    if (!row || typeof row !== 'object') return;
    const days = toArray(row.dayOfWeek || row.days || row.day);
    if (!days.length && !clean(row.opens) && !clean(row.closes)) return;
    days.forEach((day) => {
      const bare = day.replace(/^https?:\/\/schema\.org\//i, '').toLowerCase();
      if (!DAY_NAMES.includes(bare)) warnings.push(`Opening hours row ${i + 1}: "${day}" is not a valid day name.`);
    });
    if (clean(row.opens) && !TIME_RE.test(clean(row.opens))) warnings.push(`Opening hours row ${i + 1}: opens "${row.opens}" should be HH:MM (24h), e.g. 09:00.`);
    if (clean(row.closes) && !TIME_RE.test(clean(row.closes))) warnings.push(`Opening hours row ${i + 1}: closes "${row.closes}" should be HH:MM (24h), e.g. 17:00.`);
    if (days.length && !clean(row.opens) && !clean(row.closes)) warnings.push(`Opening hours row ${i + 1}: add opens/closes times.`);
  });
  const searchTemplate = clean(d.searchUrlTemplate || d.searchTemplate || d.searchUrl);
  if (searchTemplate && !searchTemplate.includes('{search_term_string}')) {
    warnings.push('Search URL has no {search_term_string} placeholder — SearchAction will be omitted.');
  } else if (searchTemplate && !isValidUrl(searchTemplate.replace('{search_term_string}', 'test'))) {
    warnings.push('Search URL template is not a valid absolute URL.');
  }
  if (!clean(d.serviceName)) warnings.push('Missing: Service name — the Service node will be omitted from the graph.');
  (Array.isArray(d.offers) ? d.offers : []).forEach((o, i) => {
    if (o && (clean(o.description)) && !clean(o.name)) warnings.push(`Offer row ${i + 1} has a description but no name — it will be omitted.`);
  });
  if (!postalAddress(d)) warnings.push('Missing: address (street / city / region / postal code / country).');
  // Parse check on the generated output.
  try { JSON.parse(JSON.stringify(generateGraphSchema(d))); }
  catch (e) { warnings.push(`Generated JSON-LD failed parse check: ${e.message}`); }
  return warnings;
}

const GENERATORS = {
  localbusiness: localBusiness,
  organization,
  organisation: organization,
  service,
  faqpage: faqPage,
  faq: faqPage,
  breadcrumblist: breadcrumbList,
  breadcrumb: breadcrumbList,
  breadcrumbs: breadcrumbList,
  website: webSite,
  graph: generateGraphSchema,
  localbusinessgraph: generateGraphSchema,
};

export const SCHEMA_TYPES = [
  'LocalBusiness', 'Organization', 'Service', 'FAQPage', 'BreadcrumbList', 'WebSite',
];

/**
 * Generate a JSON-LD object for one of the supported schema.org types.
 * Unknown types fall back to a minimal object carrying the given fields.
 */
export function generateSchema(type, data = {}) {
  const key = clean(type).toLowerCase().replace(/[^a-z]/g, '');
  const generator = GENERATORS[key];
  if (generator) return generator(data || {});
  return prune({
    '@context': 'https://schema.org',
    '@type': clean(type) || 'Thing',
    name: clean(data?.name),
    description: clean(data?.description),
    url: clean(data?.url || data?.website),
  });
}

export function schemaToString(obj) {
  if (typeof obj === 'string') {
    try {
      return JSON.stringify(JSON.parse(obj), null, 2);
    } catch {
      return obj;
    }
  }
  return JSON.stringify(obj ?? {}, null, 2);
}

// Recommended properties per type (Google rich-result guidance + schema.org).
// Missing recommended properties are warnings, not hard errors.
const RECOMMENDED = {
  LocalBusiness: ['name', 'address', 'telephone', 'url', 'openingHoursSpecification', 'geo', 'priceRange', 'image'],
  Organization: ['name', 'url', 'logo', 'sameAs', 'contactPoint'],
  Service: ['name', 'description', 'provider', 'areaServed'],
  FAQPage: ['mainEntity'],
  BreadcrumbList: ['itemListElement'],
  WebSite: ['name', 'url'],
  WebPage: ['name', 'url'],
};

const KNOWN_TYPES = new Set([
  ...Object.keys(RECOMMENDED),
  // Common LocalBusiness subtypes are validated with LocalBusiness rules.
  'Plumber', 'Dentist', 'Restaurant', 'Electrician', 'HVACBusiness', 'Locksmith',
  'RealEstateAgent', 'Attorney', 'LegalService', 'RoofingContractor', 'AutoRepair',
  'BeautySalon', 'HairSalon', 'Store', 'MedicalClinic', 'HealthAndBeautyBusiness',
  'HomeAndConstructionBusiness', 'ProfessionalService', 'FoodEstablishment',
  'GeneralContractor', 'HousePainter', 'MovingCompany', 'TravelAgency',
]);

function isValidUrl(v) {
  try {
    const u = new URL(String(v));
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Validate JSON-LD text or an already-parsed object.
 * @returns {{valid:boolean, errors:string[], warnings:string[], type:string|null, missingRecommended:string[]}}
 */
export function validateSchema(input) {
  const errors = [];
  const warnings = [];
  let obj = input;

  if (typeof input === 'string') {
    const text = input.trim();
    if (!text) {
      return { valid: false, errors: ['Schema is empty.'], warnings, type: null, missingRecommended: [] };
    }
    // Tolerate a pasted <script type="application/ld+json"> wrapper.
    const unwrapped = text
      .replace(/^<script[^>]*>/i, '')
      .replace(/<\/script>\s*$/i, '')
      .trim();
    try {
      obj = JSON.parse(unwrapped);
    } catch (err) {
      return {
        valid: false,
        errors: [`Invalid JSON: ${err.message}`],
        warnings,
        type: null,
        missingRecommended: [],
      };
    }
  }

  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    return {
      valid: false,
      errors: ['Schema must be a single JSON object.'],
      warnings,
      type: null,
      missingRecommended: [],
    };
  }

  const context = obj['@context'];
  if (!context) {
    errors.push('Missing "@context". Add "@context": "https://schema.org".');
  } else if (!String(context).includes('schema.org')) {
    warnings.push('"@context" does not reference schema.org.');
  }

  // @graph: validate every node, aggregate results.
  if (Array.isArray(obj['@graph'])) {
    if (!obj['@graph'].length) errors.push('"@graph" is empty.');
    const nodeTypes = [];
    obj['@graph'].forEach((node, i) => {
      if (!node || typeof node !== 'object') { errors.push(`@graph[${i}] is not an object.`); return; }
      nodeTypes.push(clean(node['@type']) || '?');
      const r = validateSchema({ '@context': context || 'https://schema.org', ...node });
      r.errors.forEach((e) => errors.push(`@graph[${i}] (${clean(node['@type']) || 'no type'}): ${e}`));
      r.warnings.forEach((w) => warnings.push(`@graph[${i}] (${clean(node['@type']) || 'no type'}): ${w}`));
    });
    return { valid: errors.length === 0, errors, warnings, type: '@graph', nodeTypes, missingRecommended: [] };
  }

  const type = clean(obj['@type']) || null;
  if (!type) {
    errors.push('Missing "@type".');
  } else if (!KNOWN_TYPES.has(type)) {
    warnings.push(`"@type" "${type}" is not one of the types this validator checks in detail; only basic checks were applied.`);
  }

  // Type-specific structural checks.
  if (type === 'FAQPage') {
    const main = obj.mainEntity;
    if (!Array.isArray(main) || main.length === 0) {
      errors.push('FAQPage needs a non-empty "mainEntity" array of Question items.');
    } else {
      main.forEach((q, i) => {
        if (q?.['@type'] !== 'Question') warnings.push(`mainEntity[${i}] should have "@type": "Question".`);
        if (!clean(q?.name)) errors.push(`mainEntity[${i}] is missing the question text ("name").`);
        if (!clean(q?.acceptedAnswer?.text)) errors.push(`mainEntity[${i}] is missing "acceptedAnswer.text".`);
      });
    }
  }

  if (type === 'BreadcrumbList') {
    const items = obj.itemListElement;
    if (!Array.isArray(items) || items.length === 0) {
      errors.push('BreadcrumbList needs a non-empty "itemListElement" array.');
    } else {
      items.forEach((item, i) => {
        if (item?.position !== i + 1) {
          warnings.push(`itemListElement[${i}] position should be ${i + 1} (found ${item?.position ?? 'none'}).`);
        }
        if (!clean(item?.name)) errors.push(`itemListElement[${i}] is missing "name".`);
        if (i < items.length - 1 && !clean(item?.item)) {
          warnings.push(`itemListElement[${i}] ("${item?.name || ''}") has no "item" URL.`);
        }
      });
    }
  }

  const isLocal = type === 'LocalBusiness' ||
    (type && KNOWN_TYPES.has(type) && !RECOMMENDED[type]);
  if (isLocal) {
    if (!clean(obj.name)) errors.push('LocalBusiness is missing "name".');
    if (!obj.address) warnings.push('LocalBusiness has no "address" — Google uses it for local results.');
    else if (typeof obj.address === 'object' && !clean(obj.address.addressLocality)) {
      warnings.push('Address is missing "addressLocality" (city).');
    }
    if (!clean(obj.telephone)) warnings.push('LocalBusiness has no "telephone".');
    if (obj.geo) {
      const lat = Number(obj.geo.latitude);
      const lng = Number(obj.geo.longitude);
      if (!Number.isFinite(lat) || lat < -90 || lat > 90) errors.push('"geo.latitude" must be a number between -90 and 90.');
      if (!Number.isFinite(lng) || lng < -180 || lng > 180) errors.push('"geo.longitude" must be a number between -180 and 180.');
    }
  }

  if (type === 'Service' && !clean(obj.name)) errors.push('Service is missing "name".');
  if (type === 'Organization' && !clean(obj.name)) errors.push('Organization is missing "name".');
  if (type === 'WebSite' && !clean(obj.name)) warnings.push('WebSite has no "name" (site name).');

  // Generic value checks.
  if (obj.url && !isValidUrl(obj.url)) warnings.push('"url" is not a valid absolute http(s) URL.');
  if (obj.telephone && !/^\+?[\d\s\-()]{7,}$/.test(String(obj.telephone))) {
    warnings.push('"telephone" does not look like a phone number; use international format, e.g. +1-555-123-4567.');
  }
  if (obj.sameAs !== undefined) {
    if (!Array.isArray(obj.sameAs)) {
      warnings.push('"sameAs" should be an array of profile URLs.');
    } else {
      obj.sameAs.forEach((u, i) => {
        if (!isValidUrl(u)) warnings.push(`sameAs[${i}] is not a valid absolute URL.`);
      });
    }
  }
  if (obj.aggregateRating) {
    const rv = Number(obj.aggregateRating.ratingValue);
    const rc = Number(obj.aggregateRating.reviewCount);
    if (!Number.isFinite(rv) || rv < 1 || rv > 5) warnings.push('"aggregateRating.ratingValue" should be between 1 and 5.');
    if (!Number.isFinite(rc) || rc <= 0) warnings.push('"aggregateRating.reviewCount" should be a positive number. Only add ratings you really have.');
  }

  // Recommended-property coverage. openingHours satisfies the
  // openingHoursSpecification recommendation and vice versa.
  const ruleKey = isLocal ? 'LocalBusiness' : type;
  const recommended = RECOMMENDED[ruleKey] || [];
  const missingRecommended = recommended.filter((prop) => {
    if (prop === 'openingHoursSpecification') {
      return isEmpty(obj.openingHoursSpecification) && isEmpty(obj.openingHours);
    }
    return isEmpty(obj[prop]);
  });
  for (const prop of missingRecommended) {
    if (!errors.some((e) => e.includes(`"${prop}"`))) {
      warnings.push(`Recommended property "${prop}" is missing for ${ruleKey}.`);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    type,
    missingRecommended,
  };
}
