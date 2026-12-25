# Local SEO Toolkit SaaS

A free local SEO platform for SEO specialists, agencies and local business
owners — website audits, local SEO audits, a Google Business Profile (GBP)
checker, keyword research, competitor analysis, schema tools, content
helpers, client/project management and white-label PDF reports.

Built with **Next.js 14 (App Router, plain JavaScript)** and **Tailwind CSS**.
No paid AI APIs are used anywhere: audits are rule-based checks on real
crawled pages, and content tools are template/pattern generators.

> **Honesty rules baked into the product**
>
> - Search volume, keyword difficulty and CPC are **never invented**. The
>   keyword tool generates ideas only and reports those metrics as
>   "Unavailable" until a real data source is connected.
> - The GBP checker scores **details you type in manually**. It does not
>   connect to Google and does not fetch live profile data.
> - Ratings, reviews and prices are never fabricated in generated copy or
>   schema. Missing facts become `[placeholders]` you must replace.

---

## Features

| Feature | What it does | Status |
| --- | --- | --- |
| Website SEO audit | Crawls a site (bounded page limit), checks titles, meta, headings, images/alt, links, canonical, robots, sitemap, HTTPS, schema, speed signals; scores overall/technical/on-page/content/local | Implemented (rule-based) |
| Local SEO audit | Local signals: NAP consistency hints, location pages, LocalBusiness schema, map embeds, city keywords, review links | Implemented (rule-based) |
| GBP checker | Scores a Google Business Profile from manually entered details (categories, description, hours, services, photos, reviews, posts, Q&A…) | Implemented (manual data only — no Google API) |
| Keyword research | Grouped local keyword ideas: Service+City, Near Me, Emergency, Commercial, Transactional, Informational, Question, Long-tail, Related — with intent + suggested page + CSV export | Implemented (ideas only; volume/difficulty/CPC = Unavailable) |
| Competitor analysis | Runs the same audit checks against competitor URLs and compares scores side by side | Implemented |
| Schema generator | LocalBusiness, Organization, Service, FAQPage, BreadcrumbList, WebSite JSON-LD | Implemented |
| Schema validator | JSON syntax, `@context`/`@type`, recommended properties, structural checks | Implemented |
| SEO mini-tools | Meta title/description generators, slug, word counter, keyword density, readability, etc. | Implemented |
| Content tools | Business descriptions, location-page outlines, FAQs + FAQ schema, service-page checklists, keyword placement, readability, review-response templates | Implemented (rule-based templates) |
| Clients & projects | Manage clients, projects and websites; attach audits/reports | Implemented |
| Audit history & issue tracking | Saved audits, issue list with pending / in-progress / fixed status | Implemented |
| White-label PDF reports | Multi-page A4 report with your company name/logo/contact, score boxes, issues, actions, competitor table | Implemented (jsPDF, in-browser) |
| Auth & roles | Admin / SEO specialist / business owner accounts | Implemented (Local Mode or Supabase Auth) |
| Admin panel | Users, platform settings/branding, tool toggles, usage limits, activity | Implemented |
| PageSpeed data | Optional Google PageSpeed Insights scores when an API key is provided (works keyless with lower quota) | Optional |
| Live GBP / Maps data, rank tracking, keyword metrics | Would require paid Google/third-party APIs | **Not included** (by design — no fake data) |

---

## Architecture

```
Browser (Next.js App Router pages, Tailwind UI)
   │
   ├── src/lib/store.js      Data layer: Local Mode (localStorage) or
   │                         Supabase Auth + table sync, behind one API
   ├── src/lib/supabase.js   Supabase client (only when env vars are set)
   ├── src/lib/keywords.js   Rule-based keyword idea generator + CSV
   ├── src/lib/schema.js     JSON-LD generators + validator
   ├── src/lib/content.js    Content generators, readability, GBP scoring
   ├── src/lib/pdf.js        White-label PDF reports (jsPDF, dynamic import)
   │
   └── Next.js API routes    Server-side crawler/audit endpoints
                             (fetch + HTML parsing, SSRF-guarded)

Optional backend: Supabase (Postgres + Auth + Row Level Security)
   └── supabase/migrations/0001_init.sql
```

Key design decision: **the app is fully functional without any backend**
(Local Mode), and the same UI works against Supabase when configured. The
data-access layer (`src/lib/store.js`) is the single seam between the two, so
moving from local to hosted data does not require rewriting pages.

---

## Running locally

Requirements: Node.js 18.17+ (Node 20 LTS recommended) and npm.

```bash
npm install
npm run dev
```

Open <http://localhost:3000>.

### Seed admin (Local Mode)

On first run in Local Mode the app seeds a platform admin account:

| Email | Password |
| --- | --- |
| `admin@localseotoolkit.app` | `Admin@12345` |

Use it to explore the admin panel and platform settings. **Change this
password before any public deployment**, and never use the seed credentials
on a production Supabase project (see Security notes).

Production build:

```bash
npm run build
npm run start
```

---

## Local Mode vs Supabase Mode

The app decides its mode from environment variables. This is shown honestly
in the UI (a "Local Mode" indicator) so nobody mistakes demo storage for a
real backend.

### Local Mode (default, no env vars)

- Accounts, clients, projects, audits, reports and settings are stored in
  the **browser's localStorage** on that one device/browser.
- Passwords are salted and hashed (SHA-256 via WebCrypto) before storage,
  but this is **not** a substitute for real server-side auth.
- Data does **not** sync between devices or users, and clearing browser
  storage deletes it.
- Perfect for demos, evaluation and single-user local use. **Not suitable
  as a multi-user production SaaS.**

### Supabase Mode (`NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_ANON_KEY` set)

- Authentication is handled by **Supabase Auth** (email + password).
- A `profiles` row is created automatically on signup (role `seo` or
  `business`; self-registration can never create an admin).
- User data is stored in Postgres tables protected by **Row Level Security**:
  each user can only access their own rows; admins can access everything.
  Suspended users lose data access at the RLS level too.
- On login/session restore, profile, collections and platform settings are
  pulled from Supabase; every insert/update/delete is pushed back through a
  persistent retry queue (sync failures are shown, never silently dropped).
- Data syncs across devices and survives browser-storage clears.
- Existing Local Mode data is never deleted: **Settings → Import my local
  data into my cloud account** uploads it (duplicates skipped). JSON
  export/import also works in both modes.
- The seeded `admin@localseotoolkit.app` account exists **only in Local
  Mode**; in Cloud Mode the admin is a real Supabase user promoted by SQL.

**Full step-by-step guide: [SUPABASE_SETUP.md](SUPABASE_SETUP.md)**

---

## Supabase setup

1. **Create a project** at <https://supabase.com> (the free tier is enough
   to start). Pick a region close to your users and save the database
   password somewhere safe.
2. **Run the migrations in order.** In the Supabase dashboard open
   **SQL Editor → New query**, paste and run
   [`supabase/migrations/0001_init.sql`](supabase/migrations/0001_init.sql)
   (tables, indexes, RLS policies, signup trigger, platform-settings seed),
   then paste and run
   [`supabase/migrations/0002_cloud_sync.sql`](supabase/migrations/0002_cloud_sync.sql)
   (sync `client_id`/`data` columns, per-user settings, suspended-user RLS).
   (With the Supabase CLI instead: `supabase link --project-ref <ref>` then
   `supabase db push`.)
3. **Configure Auth.** Dashboard → **Authentication → Providers**: make sure
   **Email** is enabled. Decide whether "Confirm email" is on (recommended
   for production; turning it off makes testing faster).
4. **Set URLs.** Dashboard → **Authentication → URL Configuration**:
   - **Site URL**: your production URL, e.g. `https://your-domain.com`
     (use `http://localhost:3000` while developing).
   - **Redirect URLs**: add both your local and production origins, e.g.
     `http://localhost:3000/**` and `https://your-domain.com/**`.
5. **Copy the API keys.** Dashboard → **Project Settings → API**: copy the
   **Project URL** and the **publishable/anon public** key into your
   environment variables (see table below). Both are public values; the
   **service-role/secret key is not used by this app at all** — never add
   it to Vercel or expose it anywhere.
6. **Create your admin.** Sign up through the app with your real email, then
   promote that account in the SQL editor:

   ```sql
   update public.profiles
   set role = 'admin'
   where email = 'you@example.com';
   ```

7. Restart/redeploy the app so the new env vars take effect, and confirm
   the UI no longer shows Local Mode.

### Database schema overview

`profiles`, `clients`, `projects`, `websites`, `audits`, `audit_pages`,
`seo_issues` (status: `pending` / `in_progress` / `fixed`),
`keyword_research`, `competitor_analyses`, `business_profiles`,
`generated_schemas`, `seo_reports`, `activity_logs`, `platform_settings`.
Audit scores/issues are stored as JSONB so new checks don't need migrations.
Every user-owned table has `user_id`, timestamps, indexes and owner+admin
RLS policies; `platform_settings` is publicly readable and admin-writable.

---

## Environment variables

Copy `.env.example` to `.env.local` for local development. All variables are
optional — with none set, the app runs in Local Mode.

| Variable | Required | Where to get it | Notes |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | For Supabase Mode | Supabase → Project Settings → API | Project URL, e.g. `https://xxxx.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | For Supabase Mode | Supabase → Project Settings → API | Anon/public key. Safe in the browser **only because RLS is enabled** |
| `PAGESPEED_API_KEY` | No | Google Cloud Console → PageSpeed Insights API | PageSpeed works keyless; a key raises the quota |
| `NEXT_PUBLIC_SITE_URL` | Recommended | Your deployment URL | e.g. `http://localhost:3000` locally, `https://your-domain.com` in production |

---

## Deploying to Vercel

### Option A — Git import (recommended)

1. Push this project to a GitHub/GitLab/Bitbucket repository.
2. Go to <https://vercel.com/new> and import the repository.
3. Framework preset: **Next.js** (auto-detected). Leave build/output
   settings at their defaults (`npm run build`).
4. Add the environment variables from the table above (at minimum the two
   `NEXT_PUBLIC_SUPABASE_*` vars for Supabase Mode, plus
   `NEXT_PUBLIC_SITE_URL` set to your final domain).
5. Click **Deploy**. Every push to the production branch redeploys
   automatically.

### Option B — Vercel CLI

```bash
npm i -g vercel
vercel          # first run: link/create the project, preview deploy
vercel --prod   # production deploy
```

Add env vars with `vercel env add <NAME> production` (and `preview` /
`development` as needed), then redeploy.

> Deploying with **no env vars** gives you a working Local Mode demo. That
> is fine for showing the product, but each visitor's data lives only in
> their own browser. Configure Supabase before onboarding real users.

### Custom domain

1. Vercel project → **Settings → Domains → Add** your domain
   (e.g. `app.your-domain.com` or the apex `your-domain.com`).
2. At your DNS provider, add the records Vercel shows you — typically a
   `CNAME` for a subdomain (`app` → `cname.vercel-dns.com`) or an `A`
   record for the apex domain. If the domain's DNS is already on Vercel,
   this is automatic.
3. Wait for DNS propagation; Vercel issues the HTTPS certificate
   automatically.
4. Update `NEXT_PUBLIC_SITE_URL` to the new domain and redeploy.
5. In Supabase → **Authentication → URL Configuration**, set the Site URL
   and Redirect URLs to the new domain (keep localhost entries for dev).

---

## Crawler safety (SSRF) notes

The audit crawler fetches user-supplied URLs from the server, which is a
classic SSRF surface. The crawler is designed to:

- Accept only `http://` and `https://` URLs.
- Resolve the hostname and **block private, loopback, link-local and
  cloud-metadata addresses** (e.g. `127.0.0.1`, `10.0.0.0/8`,
  `172.16.0.0/12`, `192.168.0.0/16`, `169.254.169.254`, `::1`) — including
  after redirects, so a public URL cannot bounce the crawler into your
  internal network.
- Enforce timeouts, a maximum response size, a redirect limit and a bounded
  crawl page limit (platform setting `crawlLimit`, default 50).
- Send an identifiable User-Agent and only fetch HTML/text resources needed
  for the audit (no form submission, no login attempts, no POST crawling).
- Rate-limit audit requests per user/IP (`usageLimitPerDay` setting).

If you extend the crawler, keep these protections intact and re-check
redirect targets, not just the initial URL. DNS-rebinding is a residual
risk on any fetch-by-hostname design; for high-risk deployments, route
crawl traffic through an egress proxy with an allowlist policy.

---

## PageSpeed API key (optional)

PageSpeed Insights works **without** a key, but Google applies a low shared
quota to keyless requests. For regular use:

1. Google Cloud Console → create/select a project.
2. **APIs & Services → Library → PageSpeed Insights API → Enable**.
3. **Credentials → Create credentials → API key**, and restrict the key to
   the PageSpeed Insights API.
4. Set `PAGESPEED_API_KEY` in your environment (server-side only).

If PageSpeed is unavailable or rate-limited, audits still complete; the
speed section simply reports that data as unavailable rather than guessing.

---

## Free-tier limits to be aware of

- **Supabase free tier**: limited database size (500 MB at time of
  writing), limited monthly active auth users and bandwidth, and free
  projects are **paused after a period of inactivity** (you can restore
  them from the dashboard). Audit JSONB payloads add up — prune old audits
  if you approach the database limit.
- **Vercel Hobby tier**: bandwidth and serverless function duration limits
  apply. Large crawls (many pages, slow target sites) can hit function
  timeouts — keep `crawlLimit` modest (default 50) and prefer smaller,
  faster audits on the free tier.
- **PageSpeed API**: keyless quota is small; a free API key raises it but
  daily quotas still apply.
- Always check the providers' current pricing pages — free-tier terms
  change over time.

---

## Project structure

```
local-seo-toolkit-saas/
├── public/                     Static assets
├── src/
│   ├── app/                    Next.js App Router pages + API routes
│   │   ├── globals.css
│   │   └── layout.js
│   ├── components/             Shared UI (Shell, ui primitives)
│   └── lib/
│       ├── store.js            Data layer (Local Mode / Supabase)
│       ├── supabase.js         Supabase client factory
│       ├── keywords.js         Keyword idea generator + CSV export
│       ├── schema.js           JSON-LD generators + validator
│       ├── content.js          Content tools + GBP checklist scoring
│       └── pdf.js              White-label PDF report generator
├── supabase/
│   └── migrations/
│       └── 0001_init.sql       Full Postgres schema + RLS + triggers
├── .env.example                Environment variable template
├── jsconfig.json               Path alias: @/* -> src/*
├── next.config.js
├── tailwind.config.js
└── package.json
```

---

## Security notes

- **Change the seed admin password** (`Admin@12345`) immediately on any
  deployment other people can reach, and do not create a Supabase account
  with the seed credentials.
- **RLS is the security boundary** in Supabase Mode. The anon key is public
  by design; never disable RLS on user tables, and test policies with a
  second user account before launch.
- **The Supabase service-role/secret key is not used by this app** —
  never add it to Vercel. Never expose the PageSpeed key to the
  browser: no `NEXT_PUBLIC_` prefix, no committing `.env.local` to git.
- Self-registration cannot create admins — enforced in the signup trigger
  and in RLS policies. Promote admins manually via SQL (see setup step 6).
- Local Mode data is only as safe as the browser profile it lives in. Do
  not store real client data in Local Mode on shared computers.
- Keep dependencies updated (`npm outdated` / `npm audit`) and review the
  crawler protections before raising crawl limits.
- Generated reports and schema contain only data you entered or the audit
  measured. Review `[placeholder]` text in generated copy before sending
  anything to a client.

---

## License

Private project — all rights reserved unless a license file is added.
