# Audit Templates Analysis (Muhammad ke uploaded files, 2026-12-26)

Muhammad ka instruction: "yeh dekho is k mutabiq hum ne audits rakhny h" — audits in templates ke mutabiq hon.
Yeh read-only inspection hai; koi app code change nahi hua. Headings/checklist item names structure ke liye
record kiye gaye hain, lambi prose copy nahi ki gayi.

Files inspected (`~/workspace/user/files/`):
1. `https-rodentcontrolrenton-com-seo-report-2026-12-26__3.pdf` — toolkit ki apni rodent PDF (comparison)
2. `DemoSEOAuditRawFile.docx` — filled demo audit (nkfi.org)
3. `1798182836613-Master_20SEO_20Audit_202026_20Khuram_20Malik.docx` — Master SEO Audit 2026 template
4. `1798182836613-Master_SEO_Audit_2026_Khuram_Malik.odt` — wahi Master template, ODT version (content same)
5. `1798182785330-Local_20Business_20Schema_20_1.docx` — LocalBusiness schema template
6. `1798182882623-500LocalBusinessCitations.xlsx` — citations list
7. `1798182854663-OffpageStrategySheet.xlsx` — off-page strategy sheet
8. `1798182264606-GMB_20audit.xlsx` — GMB/GBP audit sheet (filled example)

---

## 1. Toolkit ki apni rodent PDF (comparison baseline)

- 5 pages A4. Header: brand + date, client email + "WEBSITE".
- Page 1: "Local SEO Audit Report", website, audit date, report generated date, crawl limit / pages crawled /
  coverage %; 5 score boxes (Overall 87, Local 34, Technical 100, On-Page 99, Content 100);
  counts strip (1 critical / 6 warnings / 34 passed / 2 not tested); Local score + critical strip;
  PARTIAL CRAWL amber banner + uncrawled queued URLs (20 listed + "…and 14 more").
- Phir: coverage definition note, verified broken links count.
- Sections: Critical Issues → Warnings & Improvements → Passed Checks → Not Tested →
  Not Tested Links complete list (reason per link) → Recommended Actions (priority order) → Next Steps.
- Har issue: title [SEVERITY], affected URL, explanation, "Why it matters", "Fix".
- Scoring: Overall = 30% Technical + 30% On-Page + 20% Content + 20% Local; category = earned/possible
  sirf run hue checks par; Not Tested score se bahar.
- (Note: repo ke current `src/lib/pdf.js` mein Executive Summary aur "Why This Score? How to Reach 100"
  sections bhi hain — dusra agent score-explanation par kaam kar raha hai, yeh PDF us se pehle ki hai.)

## 2. DemoSEOAuditRawFile.docx — filled demo audit (nkfi.org)

Purpose: classic agency-style full SEO audit report ki misaal (bhara hua). ~37 pages structure.
Format: har topic par Analysis / Recommendations / Guidelines, har section ke sath SCORE x/10 box,
red/yellow/green color coding (1–3 major, 4–7 some, 8–10 minor).

Sections in order:
1. SEO Executive Summary — Top Content / Top Indexing / Top Linking-Social Action Items (prioritized)
2. SEO Scorecard — har element /10, group scores % mein
3. Content Overview (+ Content Score)
4. Keyword Focus
5. URL Structure (counts: >115 chars, uppercase, underscores, duplicates; example URL table)
6. Title Tags (too long / same as H1 / duplicates / too short / missing counts + example table)
7. Meta Description Tags (duplicate / too long / too short / missing counts)
8. Meta Keywords
9. Heading Tags
10. Content
11. Internal Linking & Anchor Text
12. Image Names & ALT Tags (missing ALT count, huge size count, file names)
13. NoFollow Anchor Tags
14. Indexing Overview (+ Indexing Score)
15. Indexing Optimization Analysis
16. Page Exclusions (robots/noindex)
17. Page Inclusions (sitemap)
18. URL Redirects
19. Duplicate Content
20. Broken Links
21. Code Validation
22. Page Load Speed (seconds + file size + requests)
23. Linking Analysis Overview (+ Linking Score)
24. Inbound Followed Links
25. Linking Root Domains (count, domain diversity %)
26. Authority & Trust (DA, mozRank, mozTrust)
27. Social Media Mentions & Visibility (per platform followers/likes/subscribers)
28. Competitive Link Comparison
29. Conclusion + List of Supporting Documents

Scoring method: har element 0–10 manual score. Groups: On-site/Content 26% of algorithm,
Indexing 12%, Linking/Social 62%. Overall % (demo mein 45%). Group score elements ka average-type % hai.
Data sources jo assume kiye gaye: site crawl counts, SEOmoz/Open Site Explorer, Moz DA, social counts.

## 3. Master SEO Audit 2026 (Khuram Malik) — DOCX + ODT (same content)

Purpose: 2026 ka updated blank audit template (placeholders [CLIENT DOMAIN], [X]/10 — FILL IN).
Demo wale classic structure ka modern version: AI/GEO/AEO + Local + E-E-A-T add hai.
Har subsection: Analysis table (Finding | Detail/Count/Status placeholders) → Recommendations →
Guidelines → kabhi "2026 UPDATE" / "TOOL" / "HEADS UP" / "CRITICAL" callout boxes.
Tools assume: Semrush, Ahrefs, Screaming Frog, PageSpeed Insights, GSC, Rich Results Test.

Cover: Website / Prepared For / Industry | Audit Date / Prepared By / Location + confidentiality note.
Executive Summary: Top Priorities 3 groups mein — Fix These First (Content & On-Page) 1–3,
Fix These Next (Technical) 4–6, Build This Out (AI & Authority) 7–9.

Master Scorecard: 32 elements, har ek [X]/10, 4 groups, weight column:
- Content & On-Page (26%): Keyword Focus & Topical Authority, URL Structure, Title Tags,
  Meta Description Tags, Schema & Structured Data, Heading Tags (H1–H6), Content Quality & E-E-A-T,
  Internal Linking & Anchor Text, Image Optimisation & Alt Tags, NoFollow/Sponsored Tags,
  Keyword Cannibalization, SERP Feature Opportunities (12)
- Technical & Indexing (12%): Mobile SEO & Mobile-First Indexing, Site Architecture & Crawl Depth,
  Page Exclusions (robots/NoIndex), XML Sitemap & Page Inclusions, URL Redirects (301/302),
  Duplicate Content & Canonicals, Broken Links & Crawl Errors, Core Web Vitals (LCP/INP/CLS),
  Code Validation & Security, Analytics Setup GA4 (10)
- AI Search — GEO·AEO·Local ("Growing"): AI Overview Visibility (GEO), AEO, E-E-A-T & Author Signals,
  Google Business Profile (Local), Competitor Content Gap (5)
- Linking & Authority (40%): Inbound Followed Links, Linking Root Domains, Domain Authority & Trust,
  Social Media Signals, Competitive Link Gap (5)
Note: weight har element par group weight repeat hai (26/12/Growing/40) — saaf formula nahi diya gaya;
yeh manual judgement scorecard hai, computed score nahi.

Section 01 Content & On-Page (1.1–1.12, 1.10 missing hai template mein):
1.1 Keyword Focus & Topical Authority (clusters, cannibalization, intent, question keywords, AI queries)
1.2 URL Structure (>100 chars, uppercase, underscores, params, keyword in slug, HTTPS)
1.3 Title Tags (>60, <30, duplicate, missing, =H1, keyword missing, brand missing)
1.4 Meta Descriptions (missing, >155, <70, duplicate, 2+ tags, keyword)
1.5 Schema (9 types status table: Organization/LocalBusiness, WebPage/WebSite, FAQPage, HowTo,
    Article, Product/Service, Review/AggregateRating, Speakable, Person/Author)
1.6 Headings (missing/multiple/duplicate H1, =title, >70 chars, H2 missing, hierarchy, keyword)
1.7 Content Quality & E-E-A-T (avg words, <300 thin, named authors, author bios, original research,
    expert citations, freshness, thin/duplicate)
1.8 Internal Linking (orphans, >100 links/page, generic anchors, keyword anchors %, broken, external nofollow)
1.9 Images (missing alt, generic filenames, >150kb, WebP/AVIF, lazy loading)
1.11 Keyword Cannibalization (competing pages, keyword/URL pairs, impact)
1.12 SERP Features (Featured Snippets, PAA, Local Pack, AI Overview — available/owned/opportunity)

Section 02 Technical & Indexing (2.1–2.10):
2.1 Mobile (viewport, readable text, mobile=desktop content, mobile PSI, LCP, h-scroll, interstitials, font)
2.2 Architecture & Crawl Depth (max depth, >4 clicks, orphans, nav, silo)
2.3 Page Exclusions (robots valid, CSS/JS blocked, important blocked, noindex thin, crawl budget)
2.4 Sitemap (present, GSC submitted, noindex included, auto-update, image sitemap)
2.5 Redirects (301 count, 302 count, HTTP→HTTPS, www consistency)
2.6 Duplicate Content (exact, near-duplicate/thin)
2.7 Broken Links (internal 404, external broken, 5xx, orphans)
2.8 Core Web Vitals table (LCP/INP/CLS/TTFB/page size/requests/mobile PSI — score, good, needs work, status)
2.9 Code & Security (W3C errors, SSL valid/expiry, Safe Browsing, mixed content)
2.10 Analytics GA4 (installed/firing, conversions configured)

Section 03 AI Search Optimisation (3.1–3.6, 3.4 missing):
3.1 AI Overview Visibility GEO (Semrush tracking, pages in AI Overviews, ChatGPT/Perplexity/Claude citations)
3.2 AEO (snippets owned, PAA coverage, FAQ sections, FAQ schema, question headings, direct answer, HowTo, Speakable)
3.3 E-E-A-T Signals (identity, address, named team, credentials, awards, About page, contact, legal pages, reviews schema)
3.5 Local SEO & GBP (15 findings: verified, primary/secondary categories, description 750, attributes %,
    hours, special hours, photos count, Posts, Q&A, review count/rating, response rate, LocalBusiness schema,
    NAP consistency, citations count)
3.6 Competitor Content Gap (ranking keywords, top-10, gap keywords — you vs 2 competitors)

Section 04 Linking & Authority (4.1–4.6, 4.4 missing):
4.1 Inbound Followed Links (total, root domains, Ahrefs DR, toxic, lost/gained 90d)
4.2 Linking Root Domains (unique count vs 3 competitors)
4.3 Domain Authority & Trust (DR, DA, Semrush Authority, competitor avg, gap)
4.5 Social Signals table (LinkedIn/Facebook/Instagram/X/YouTube/TikTok: followers, engagement, frequency)
4.6 Competitive Link Gap table (DR, root domains, backlinks, est. traffic, brand mentions, AI presence)

Section 06 (05 missing) 90-Day Implementation Roadmap:
Days 1–30 Fix Foundation (10 actions), Days 31–60 Build Authority (9), Days 61–90 Scale & Measure (8).
Conclusion + sign-off (name/email/phone/website placeholders) + "revisit every 90 days" note.

## 4. Local Business Schema template (docx)

Purpose: ready-to-fill JSON-LD `@graph` template, placeholders {DOMAIN}, {BUSINESS_NAME} waghera.
Graph nodes: WebSite (SearchAction), WebPage, LocalBusiness, Service.
LocalBusiness fields: name, url, logo, image, description, telephone, email, priceRange, additionalType,
sameAs (3), PostalAddress, geo, openingHoursSpecification, contactPoint, areaServed (county + 5 City +
3 Place + 2 PostalCode), serviceType (8), knowsAbout (8), hasOfferCatalog (8 Service offers).
Service node: name, description, serviceType, provider, areaServed, offers priceCurrency.
Note: "Replace all placeholders before deployment."

## 5. 500 Local Business Citations (xlsx)

Purpose: citation submission list. 1 sheet "Local Citations".
Columns: Citation Site | Type of Site | Authority (DA) | Citation Value | Submission URL | Notes.
~500 rows DA descending (google.com 100 se low DA tak), types: General Directory / Social Media waghera,
Citation Value: Very High/High/Medium/Low. Aakhir mein authority tiers ki summary lists
(60–79, 40–59, <40) kuch duplicates ke sath. Koi status/date/login columns nahi — sirf reference list hai,
client-wise tracking sheet nahi.

## 6. Off-Page Strategy Sheet (xlsx)

Purpose: off-page link-building targets ki list, 2 columns (site/URL | Domain Authority).
Categories in order: Foundational Links (12: Apple/Microsoft/Cloudflare/StackOverflow/Google support
forums waghera), Local Business Citations (13), Social Signals (20), Forum Backlinks (koi list nahi —
niche + forums search instruction, DA 40/50+ criteria), "Google Stack, Cloud, Podcast Links"
(Chrome Web Store, GitHub, Amazon author pages, podcast platforms ki lambi list — kisi specific
example project ke links lagtay hain), Blog Comments (5 examples), Guest Posts (criteria note only),
Article Marketing (7), Slides (4: Yumpu/SlideShare/Issuu/Scribd).
Koi status/date/anchor/URL-live columns nahi. Kuch purane/dead platforms bhi hain (del.icio.us, folkd,
Google Bookmarks) — list purani hai, verify kiye baghair use nahi karni chahiye.

## 7. GMB Audit (xlsx, filled example)

Purpose: ek GBP listing ka manual audit. Columns: Factors | Status (YES/NO) | Notes.
24 factors: Listing Verified & Live, Business Name, Business Description, Address, Phone Number,
Website Link, Appointment Link, Primary Category, Secondary Categories, Opening Date, Operating Hours,
Payments Accepted, Services Added, Service Areas Added, Products Added, NAP Added & Complete,
Attributes Added, Call History On, Messaging On, Cover Photo, Profile Photo, General Photos,
Real Photos, Geo-Tagged.
Phir "Other Important Aspects" metrics (11): Photos Quantity, Last Photo Updated, Total Posts,
Last Post Date, Total Reviews, Last Review Date, Response Rate, Last Response Date, Negative Reviews,
% Negative Reviews Responded, % Positive Reviews Responded.
Koi score formula nahi — YES/NO + notes + raw metrics. Example data 2023–2024 ka hai.

---

## GAP ANALYSIS — Templates vs current Local SEO Toolkit

Toolkit current state (repo inspection): crawler-based website audit (~85 checks registry
`src/lib/seo/issue-labels.mjs`), 4 category scores + overall weighted, Local SEO audit, GBP manual
checklist (17 checks), keyword research, competitor (main+3, 16 metrics), schema generator/validator
(6 types), 12 tools, content tools, clients/projects, PDF + CSV, issue tracker, compare/history.
GBP presence check + score explanation dusra agent add kar raha hai.

### A. Toolkit already covers (templates ke barabar ya behtar)
- Title/meta/heading/image-alt/internal-link/broken-link/duplicate/canonical/robots/sitemap/redirect/
  HTTPS/noindex checks — automated counts ke sath, templates mein manual [X] placeholders hain.
- LocalBusiness schema presence/completeness, NAP phone/address, maps embed, hours, service area,
  city in title/H1, service/location pages.
- GBP checklist ka bara hissa (name, categories, description, hours, phone, website, services, products,
  attributes, photos, posts, Q&A, reviews, response) — manual entry se.
- Schema generator LocalBusiness/Organization/Service/FAQ/Breadcrumb/WebSite + validator.
- Competitor comparison (website metrics), PDF report with priority actions, CSV export.
- Honesty features templates mein nahi: Not Tested alag, partial crawl banner, coverage %, broken vs
  unverified links, exact saved scores.

### B. Templates mein hai, toolkit mein nahi — automatable checks (add ho saktay hain)
Priority order:
1. **Report structure**: Master jaisa cover block (Prepared For / Industry / Location / Prepared By /
   confidentiality), Executive Summary top-9 priorities 3 groups mein, Master Scorecard table
   (element-wise /10 ya % RAG), 90-day roadmap (Days 1–30/31–60/61–90 actions from issues),
   har section Analysis → Recommendations → Guidelines format. Yeh sab existing audit data se generate ho sakta hai.
2. **Element scorecard /10**: har element (Title Tags, Schema, CWV…) ka alag score existing checks se
   derive karke RAG table — Muhammad ke "is k mutabiq" ka sab se visible hissa.
3. **On-page extra checks**: title = H1 same, brand in title, keyword in title/H1/URL/first-100-words
   (target keyword input chahiye), meta 2+ tags, URL >100 chars/uppercase/underscore/params counts,
   generic anchor text ("click here") count, >100 links/page, image filename generic, image size >150kb,
   WebP/AVIF format, lazy loading, width/height attributes, nofollow/sponsored link counts.
4. **Content/E-E-A-T signals**: named author/author schema, About page, contact page, privacy/terms pages,
   FAQ section presence, question-format H2s, avg word count, content freshness dates, external citations.
5. **Schema type inventory**: 9 types present/missing table (FAQ, HowTo, Article, Product, Review,
   Speakable, Person) — crawler already JSON-LD parse karta hai.
6. **Technical extra**: crawl depth (clicks from homepage — BFS already hai), orphan pages,
   sitemap contains noindex/redirected URLs, image sitemap, 302 vs 301 counts, mixed content,
   GA4/GTM tag presence, SSL expiry (cert check), breadcrumb schema, mobile tap-target/font (partial).
7. **CWV table format**: LCP/INP/CLS/TTFB/size/requests thresholds table — PageSpeed API se jab key ho;
   warna Not Tested (current honest behaviour).
8. **GBP sheet ke extra factors**: appointment link, opening date, payments accepted, call history,
   messaging, cover/profile/general/real/geo-tagged photos alag alag + metrics block (photos qty,
   last photo/post/review/response dates, response rates %, negative reviews) — manual checklist expand.
9. **LocalBusiness schema template upgrade**: generator mein @graph (WebSite+WebPage+LocalBusiness+Service),
   areaServed cities/ZIPs, serviceType/knowsAbout/hasOfferCatalog fields — template file se direct.
10. **Citations tracker**: 500 list ko built-in directory database bana kar per-client status
    (not started/submitted/live, date, live URL, NAP match) tracking — list import + CRUD, automated
    submission NAHI.
11. **Off-page tracker**: categories (foundational/citations/social/forum/guest/article/slides) ke
    sath per-client link log (target, DA manual, status, live URL, anchor, date) — planning/tracking only.

### C. Manual-only / honestly automate nahi ho sakta (paid data ya judgement chahiye)
- Backlinks, referring domains, DR/DA/Authority Score, toxic links, link gap — Ahrefs/Semrush/Moz data;
  toolkit mein "Unavailable / manual entry" fields ke tor par aa sakta hai, fake numbers kabhi nahi.
- Keyword rankings, search volume, cannibalization (ranking data), SERP features owned, AI Overview /
  ChatGPT / Perplexity citations, competitor keyword gap, brand mentions, est. traffic — paid tools.
- Social followers/engagement — manual entry table ban sakta hai.
- GBP asal data (reviews, photos, posts, response rate) — manual entry (presence check evidence-based hai,
  definitive nahi, jaisa pehle wazeh kiya gaya).
- Citations/off-page submission khud karna — manual kaam hai; tool sirf list + tracking de sakta hai.
  Purani list ke dead platforms (del.icio.us waghera) verify/clean karne honge.
- Topical authority / content quality judgement, E-E-A-T asal assessment — signals automated,
  final judgement manual.

### D. Scoring farq (decision chahiye)
Templates: element /10 manual scores, group weights Content 26% / Indexing 12% / Linking 62%
(demo) ya 26/12/Growing/40 (Master — formula inconsistent). Toolkit: computed % scores
Technical 30 / On-Page 30 / Content 20 / Local 20, sirf tested checks par.
Recommendation: toolkit ka computed score rakha jaye (honest, repeatable), lekin report mein
Master-style element scorecard (/10 derived from checks, RAG) + executive summary + roadmap add ho —
look/structure templates jaisa, numbers asal crawl se. Linking/Authority element manual-entry ya
Not Tested rahe jab tak data na ho, score mein fake weight na mile.

### E. Suggested implementation order
1. PDF/report restructure Master format mein (cover, exec summary top priorities, element scorecard RAG,
   section-wise Analysis/Recommendations/Guidelines, 90-day roadmap) — existing data se.
2. Extra automated checks (B.3–B.6) + schema inventory + E-E-A-T signals.
3. GBP checklist expand GMB sheet ke mutabiq (24 factors + metrics block).
4. Schema generator @graph upgrade template ke mutabiq.
5. Citations database + per-client tracker; off-page tracker.
6. Manual-entry authority/social/AI-visibility fields (Unavailable label ke sath) taake Master ke
   Section 03/04 report mein aa saken baghair fake data ke.
