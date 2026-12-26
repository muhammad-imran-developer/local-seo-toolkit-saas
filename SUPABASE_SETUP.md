# Supabase Cloud Mode — Setup Guide

Local SEO Toolkit runs in two modes:

| Mode | When | Where accounts/data live |
|---|---|---|
| **Local Mode** | Supabase env vars not set | This browser only (localStorage), clearly labelled in the UI |
| **Cloud Mode** | `NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_ANON_KEY` set | Supabase Auth + PostgreSQL, available on any device after login |

Cloud Mode activates automatically once the two env vars exist — no code
change, no feature rebuild. Existing Local Mode data is **never deleted**:
after your first cloud login, go to **Settings → "Import my local data into
my cloud account"** to upload records created in that browser (duplicates
are skipped automatically).

> **Security in one line:** the app only ever uses the public
> publishable/anon key. Row Level Security (RLS) makes every user see only
> their own rows. The **service-role / secret key is not used by the app** —
> do not add it to Vercel or share it anywhere.

---

## 1. Create the Supabase project (free)

1. Go to [supabase.com](https://supabase.com) → **New project**.
2. Name: `local-seo-toolkit` (any name works).
3. Database password: generate a strong one and save it in your password
   manager (the app never needs it).
4. Region: **Southeast Asia (Singapore)** `ap-southeast-1` — closest to
   Pakistan, same as your other projects.
5. Plan: **Free**. Wait ~2 minutes for provisioning.

> Free-plan note: Supabase allows 2 free projects per organisation. If you
> already have 2, you must pause one (e.g. an old demo) or use another
> account — pausing does not delete data, and a paused project can be
> restored later.

## 2. Run the database migrations (in order)

In the Supabase dashboard open **SQL Editor → New query**, then run each
file **once, in this exact order**:

1. [`supabase/migrations/0001_init.sql`](supabase/migrations/0001_init.sql) —
   14 tables (profiles, clients, projects, websites, audits, audit_pages,
   seo_issues, keyword_research, competitor_analyses, business_profiles,
   generated_schemas, seo_reports, activity_logs, platform_settings),
   indexes, RLS policies, signup trigger, platform-settings seed.
2. [`supabase/migrations/0002_cloud_sync.sql`](supabase/migrations/0002_cloud_sync.sql) —
   `client_id` + `data` sync columns with per-owner unique indexes,
   `profiles.settings`, and RLS hardening (suspended users lose data
   access at the database level too).

3. [`supabase/migrations/0003_fix_upsert_unique_indexes.sql`](supabase/migrations/0003_fix_upsert_unique_indexes.sql) —
   full (non-partial) unique indexes so upserts match ON CONFLICT.
4. [`supabase/migrations/0004_fix_client_id_text.sql`](supabase/migrations/0004_fix_client_id_text.sql) —
   converts pre-existing uuid `client_id` FK columns (projects, websites,
   business_profiles, seo_reports) to text; without it report/project sync
   fails with "invalid input syntax for type uuid". Idempotent.

Expected result for each: **Success. No rows returned.**

Quick check afterwards (SQL Editor):

```sql
select tablename, rowsecurity from pg_tables
where schemaname = 'public' order by tablename;
-- every table must show rowsecurity = true
```

## 3. Configure Supabase Auth

Dashboard → **Authentication**:

1. **URL Configuration**
   - **Site URL:** `https://local-seo-toolkit-saas.vercel.app`
   - **Redirect URLs** (add all):
     - `https://local-seo-toolkit-saas.vercel.app/reset-password`
     - `https://local-seo-toolkit-saas.vercel.app/login`
     - `http://localhost:3000/reset-password`
     - `http://localhost:3000/login`
   - If you later connect a custom domain, add its `/reset-password` and
     `/login` URLs too and update the Site URL.
2. **Providers → Email** — keep enabled.
   - **Confirm email ON** (recommended for a public product): new users
     must click the confirmation link before first login; the app tells
     them this. Free-tier email sending is rate-limited (a few per hour)
     and uses Supabase's shared sender.
   - **Confirm email OFF** (easier while testing / for your own agency
     use): registration logs the user in immediately. You can turn
     confirmation on later; existing users are unaffected.
3. Leave other providers off unless you add them later.

## 4. Copy the two public values

Dashboard → **Project Settings → API**:

- **Project URL** → `NEXT_PUBLIC_SUPABASE_URL`
  (looks like `https://abcdefghijklm.supabase.co`)
- **Publishable key** (new dashboards) / **anon public key** (older) →
  `NEXT_PUBLIC_SUPABASE_ANON_KEY`

These two are **public** — safe to share and safe in frontend code, because
RLS protects the data. Do **not** copy the service-role/secret key anywhere.

## 5. Add environment variables on Vercel

Vercel dashboard → project **local-seo-toolkit-saas** → **Settings →
Environment Variables**. Add:

| Name | Value | Environments |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | your Project URL | Production + Preview |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | your publishable/anon key | Production + Preview |
| `NEXT_PUBLIC_SITE_URL` | `https://local-seo-toolkit-saas.vercel.app` | Production |
| `PAGESPEED_API_KEY` | *(optional, free Google key)* | Production + Preview |

Then **Deployments → ⋯ → Redeploy** (env vars only apply to new
deployments). For local development, put the same values in `.env.local`
(see [`.env.example`](.env.example)) and restart `npm run dev`.

## 6. Create your account and promote yourself to admin

1. Open https://local-seo-toolkit-saas.vercel.app/register and register
   with your real email (SEO Specialist role). Confirm the email if
   confirmation is on, then log in.
2. In Supabase **SQL Editor**, run (with your email):

   ```sql
   update public.profiles
   set role = 'admin'
   where email = 'you@example.com';
   ```

3. Log out and back in. You now have the **Admin Panel** (users, roles,
   suspend/activate, tool toggles, limits, platform settings — all stored
   in Supabase).

Why this step exists: public signup can **never** create an admin. The
database trigger forces new profiles to `seo`/`business`, the insert policy
rejects `admin`, and a protect-trigger blocks self-promotion. The seeded
`admin@localseotoolkit.app` account exists **only in Local Mode**.

## 7. Verify Cloud Mode

- Homepage/login shows the green **"Cloud Mode · Supabase connected"**
  badge (not the amber Local Mode banner).
- Register a second test account in a private/incognito window, run an
  audit, then log in as that user in your normal browser — the audit is
  there (different-session/device access).
- Log in as a different user — you must **not** see the first user's
  clients/audits (RLS isolation).
- Settings → if local records exist in that browser, use
  **Import my local data into my cloud account**.
- Supabase dashboard → **Table Editor → audits** shows your audit rows.

## Troubleshooting

| Symptom | Fix |
|---|---|
| Still shows Local Mode | Env vars missing/misnamed, or you didn't redeploy after adding them. Names must be exactly `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY`. |
| "Account created. Please confirm your email" | Email confirmation is ON — click the link in the inbox (check spam), or turn confirmation off in Authentication → Providers → Email for testing. |
| Password-reset link opens the site but reset fails | Add `https://local-seo-toolkit-saas.vercel.app/reset-password` to Authentication → URL Configuration → Redirect URLs. |
| Data saves in browser but not in Supabase tables | Check you ran **both** migrations; a toast + Settings sync status shows pending changes and a Retry button. |
| Admin Panel missing after promotion | Log out/in so the new role is loaded; verify with `select email, role, status from public.profiles;` |
| User suspended but still logged in | They are blocked on next login/session restore and RLS denies their data immediately. |
| Free project limit reached | Pause an unused free project or use another Supabase account (see step 1 note). |

## What is stored where (Cloud Mode)

- **profiles** — name, email, role (`admin`/`seo`/`business`), company,
  phone, status (`active`/`suspended`), per-user settings (report
  branding, crawl preference).
- **clients / projects / websites / audits / keyword_research /
  competitor_analyses / business_profiles / generated_schemas /
  seo_reports / activity_logs** — one row per app record, owned by
  `user_id`, synced by `client_id`, full record in `data` jsonb plus typed
  columns for reporting.
- **platform_settings** — single row: platform name, logo, colours, tool
  toggles, crawl/usage limits. Publicly readable, admin-writable.
- Passwords are handled only by Supabase Auth (hashed by Supabase); the app
  never sees or stores them in Cloud Mode.
