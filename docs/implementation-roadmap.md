# Implementation Roadmap — Master SEO Audit 2026 Transformation (2026-12-26)

Spec: Muhammad, 2026-12-26 10:11 PKT. Templates analysis: `docs/audit-templates-analysis.md`.
Baseline: master ec3c27f, live https://local-seo-toolkit-saas.vercel.app, Supabase Cloud Mode (RLS, migrations 0001–0004 applied).

## Existing (already implemented, preserve)
- Crawler BFS ≤50 pages, SSRF-safe, robots/sitemap/redirect/canonical/broken-vs-unverified links, duplicate URL/content, heading hierarchy, JSON-LD validity, LocalBusiness/NAP, GBP evidence presence check, score explanation per category.
- Scoring: Overall = 30% Technical + 30% On-Page + 20% Content + 20% Local, earned/possible over tested checks, Not Tested excluded. UNCHANGED by this transformation.
- Issue-labels registry (~90 checks, pass/fail wording, legacy resolution), PDF (cover-ish header, exec summary, score explanation, partial-crawl banner, coverage, not-tested links), CSV 17 cols.
- GBP manual checklist (17), Local audit, keyword research, competitor, schema generator/validator (6 types), 12 tools, content tools, clients/projects/issue tracker/history/compare, Admin, auth/RLS/cloud-sync (10 collections, data jsonb), white-label settings.

## Partially implemented → expand
- GBP checklist 17 → 24 GMB factors + 11 metrics (manual YES/NO + notes).
- Schema generator → @graph (WebSite/WebPage/LocalBusiness/Service + nested), multi-city/ZIP/offers, validation.
- PDF → Master format (cover, prepared-for block, top-9 exec summary, 32-element scorecard /10 RAG, Analysis/Recommendations/Guidelines sections, 90-day roadmap, conclusion) keeping honesty sections.
- Competitor → manual authority/social/link-gap fields.
- Audit checks → +~30 automated checks (see Phase 1).

## Missing → build
1. 32-element scorecard model (Content 12 / Technical 10 / AI-GEO-AEO-Local 5 / Linking 5) derived from checks; unavailable elements = Unavailable/Manual, no fake /10.
2. Extra checks: title=H1, brand/keyword in title/H1/URL/first-100 (optional inputs), multiple meta descriptions, URL length/uppercase/underscore/params, generic anchors, links/page, generic image filenames, image >150KB (HEAD content-length, bounded), WebP/AVIF, lazy-load, dimensions, nofollow/sponsored counts, crawl depth, orphans, sitemap noindex/redirect URLs, image sitemap, 301 vs 302, mixed content, GA4/GTM, SSL validity+expiry (TLS), schema inventory 9+ types.
3. E-E-A-T/GEO/AEO evidence: author/byline+Person schema, About/Contact/Privacy/Terms pages, FAQ sections, question headings, word counts, freshness dates, external citations, credentials signals, direct-answer structure.
4. Citations directory (500 sheet → JSON seed, dedupe, DA labelled unverified-as-listed, dead-platform bounded check, flagged not recommended) + client tracker (status/date/live URL/NAP/notes).
5. Off-page tracker 9 categories, client-wise.
6. Manual-entry authority/social/AI-visibility (backlinks, ref domains, DR/DA/AS, toxic, lost/gained, social, link gap, AI citations) with source+date, Unavailable labels.
7. Manual audit data per client/audit feeding scorecard elements 3.1/3.6/4.x when entered (labelled Manual).

## Manual-only / paid-data (never fake)
Backlinks/DR/DA/AS/toxic/link-gap (Ahrefs/Semrush/Moz), rankings/volume/cannibalization ranking data, SERP features owned, AI Overview/ChatGPT/Perplexity citations, social stats, GBP private data, citation submission itself. → Manual Entry / Unavailable fields only.

## Database
NO new migration planned. New data rides existing cloud-sync collections:
- audits.data jsonb: scorecard, manualData, gbpFactors/metrics (type gbp), eeat signals.
- businessProfiles.data: citations tracker, offPage tracker, authority/social manual data per client/business (keyed rows).
- schemas.data: @graph output.
Backward-compatible: old rows lack new fields → UI/PDF derive or show Not Tested/Unavailable.
Risk avoided: no RLS/auth/admin changes.

## Risks & mitigations
- Score drift from new checks → new checks join existing buckets with modest weights; formula unchanged; fixture tests pin rodent/example ranges; report score changes honestly.
- Crawl time (image HEAD, SSL, sitemap URL checks) → bounded concurrency/timeouts, caps, Not Tested on timeout; Vercel 60s.
- PDF length → Master sections compact; sample PDF page-count verified.
- Dead citation platforms → bounded check, flag, never recommend unverified.
- Regression → full suites each phase, old-audit PDF/CSV test, deploy each phase, browser click-through by parent (NOT TESTED here).

## Phases (commit+push+deploy each)
0. This roadmap.
1. Audit engine: new checks + E-E-A-T/GEO/AEO + schema inventory + keyword/brand inputs + 32-element scorecard model (lib) + GBP embed double-count fix. Tests.
2. Audit UI: scorecard /10 RAG + element detail, manual data entry (AI/authority/social/competitor gap), subsection numbering incl gaps (1.10/3.4/4.4/05 shown as template-gap notes, not omitted silently).
3. GBP 24 factors + 11 metrics UI; Schema @graph generator upgrade.
4. Citations seed + tracker; Off-page tracker; client integration (projects page sections / new dashboard pages in existing nav style).
5. PDF Master format + sample rodent PDF verify; CSV intact. DONE 2026-12-26:
   cover (Prepared For/Industry/Location/Prepared By/Audit+Report Date/
   confidentiality), exec top-9, 32-element /10 RAG scorecard by 4 groups
   (group averages scored-only, gap notes 1.10/3.4/4.4/05/06, calculation
   note, old-audit derived scorecard labelled approximate), per-element
   Analysis/Recommendations/Guidelines, manual-data + GBP 24-factor sections
   labelled Manual with source/date (Unavailable otherwise), 90-day roadmap
   (Fix Foundation / Build Authority / Scale & Measure), conclusion + 90-day
   revisit; honesty sections kept. Reports page gained Prepared For /
   Industry / Location inputs (client defaults, persisted in report row).
   Sample: `sample-reports/rodent-master-audit-2026-12-26.pdf` (fresh live
   audit, limit 15, partial crawl labelled).
6. Final regression: all suites, real sites, build, deploy, health, old reports.
   DONE 2026-12-26 (see commit; browser/visual click-through NOT TESTED here).
