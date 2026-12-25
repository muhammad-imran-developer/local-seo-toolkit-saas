-- ============================================================================
-- Local SEO Toolkit SaaS — initial schema (0001_init)
-- ----------------------------------------------------------------------------
-- Run this once in the Supabase SQL editor (or via the Supabase CLI:
-- `supabase db push`) on a fresh project.
--
-- Design notes:
--   * Every user-owned table carries `user_id` referencing public.profiles,
--     and Row Level Security (RLS) restricts rows to their owner.
--   * Admins (profiles.role = 'admin') get full access via public.is_admin().
--   * Audit payloads (scores / issues / crawled data) are stored as JSONB so
--     the audit engine can evolve without a migration for every new check.
--   * A trigger on auth.users creates the matching profile row on signup,
--     reading name / role / company from the signup metadata.
--   * platform_settings holds a single row (id = 1) of platform-wide config:
--     publicly readable (branding etc.), writable by admins only.
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- Helper functions
-- ----------------------------------------------------------------------------

-- Keep updated_at current on every UPDATE.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- profiles — one row per auth user
-- ----------------------------------------------------------------------------
create table if not exists public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  email       text not null unique,
  name        text not null default '',
  role        text not null default 'seo'
              check (role in ('admin', 'seo', 'business')),
  company     text not null default '',
  phone       text not null default '',
  status      text not null default 'active'
              check (status in ('active', 'suspended')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

comment on table public.profiles is
  'One row per Supabase Auth user. role: admin (platform), seo (specialist/agency), business (business owner).';

-- True when the signed-in user is a platform admin.
-- SECURITY DEFINER so it can read profiles without triggering RLS recursion
-- (profiles policies themselves call this function).
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role = 'admin'
      and status = 'active'
  );
$$;


-- Create a profile automatically when a user signs up.
-- Metadata comes from supabase.auth.signUp({ options: { data: {...} } }).
-- Self-registration can never create an admin: the role is forced to
-- 'seo'/'business' here regardless of what the client sends.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, name, role, company)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'name', ''),
    case
      when new.raw_user_meta_data ->> 'role' = 'business' then 'business'
      else 'seo'
    end,
    coalesce(new.raw_user_meta_data ->> 'company', '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Non-admins can never change their own role or status through the API
-- (e.g. un-suspending themselves). Direct SQL / service-role access
-- (auth.uid() is null) is allowed so the first admin can be promoted.
create or replace function public.protect_profile_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    new.role := old.role;
    new.status := old.status;
  end if;
  return new;
end;
$$;

drop trigger if exists protect_profile_fields on public.profiles;
create trigger protect_profile_fields
  before update on public.profiles
  for each row execute function public.protect_profile_fields();

-- ----------------------------------------------------------------------------
-- clients / projects / websites
-- ----------------------------------------------------------------------------
create table if not exists public.clients (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  name        text not null,
  company     text not null default '',
  email       text not null default '',
  phone       text not null default '',
  website     text not null default '',
  address     text not null default '',
  city        text not null default '',
  country     text not null default '',
  notes       text not null default '',
  status      text not null default 'active'
              check (status in ('active', 'archived')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.projects (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  client_id   uuid references public.clients (id) on delete set null,
  name        text not null,
  description text not null default '',
  status      text not null default 'active'
              check (status in ('active', 'paused', 'completed', 'archived')),
  start_date  date,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.websites (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles (id) on delete cascade,
  project_id      uuid references public.projects (id) on delete set null,
  client_id       uuid references public.clients (id) on delete set null,
  name            text not null default '',
  url             text not null,
  domain          text not null default '',
  platform        text not null default '',
  city            text not null default '',
  country         text not null default '',
  category        text not null default '',
  status          text not null default 'active'
                  check (status in ('active', 'archived')),
  last_audited_at timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- audits / audit_pages / seo_issues
-- ----------------------------------------------------------------------------
create table if not exists public.audits (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles (id) on delete cascade,
  website_id    uuid references public.websites (id) on delete set null,
  project_id    uuid references public.projects (id) on delete set null,
  url           text not null,
  type          text not null default 'website'
                check (type in ('website', 'local', 'gbp', 'competitor', 'page')),
  status        text not null default 'completed'
                check (status in ('running', 'completed', 'failed')),
  overall_score numeric,
  -- scores: { overall, technical, onPage, content, local }
  scores        jsonb not null default '{}'::jsonb,
  -- issues: [{ name, url, priority, explanation, solution }, ...]
  issues        jsonb not null default '[]'::jsonb,
  summary       text not null default '',
  -- Full audit payload (crawl data, checks, metadata) for future use.
  data          jsonb not null default '{}'::jsonb,
  started_at    timestamptz,
  completed_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table if not exists public.audit_pages (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references public.profiles (id) on delete cascade,
  audit_id         uuid not null references public.audits (id) on delete cascade,
  url              text not null,
  status_code      integer,
  title            text not null default '',
  meta_description text not null default '',
  h1               text not null default '',
  word_count       integer,
  scores           jsonb not null default '{}'::jsonb,
  issues           jsonb not null default '[]'::jsonb,
  data             jsonb not null default '{}'::jsonb,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create table if not exists public.seo_issues (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles (id) on delete cascade,
  audit_id      uuid references public.audits (id) on delete cascade,
  audit_page_id uuid references public.audit_pages (id) on delete set null,
  name          text not null,
  category      text not null default '',
  url           text not null default '',
  priority      text not null default 'medium'
                check (priority in ('critical', 'high', 'medium', 'low')),
  status        text not null default 'pending'
                check (status in ('pending', 'in_progress', 'fixed')),
  explanation   text not null default '',
  solution      text not null default '',
  data          jsonb not null default '{}'::jsonb,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- keyword research / competitor analyses / business profiles / schemas
-- ----------------------------------------------------------------------------
create table if not exists public.keyword_research (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles (id) on delete cascade,
  project_id    uuid references public.projects (id) on delete set null,
  website_id    uuid references public.websites (id) on delete set null,
  keyword       text not null,
  city          text not null default '',
  country       text not null default '',
  business_type text not null default '',
  -- results: { groups: [{ name, intent, keywords: [...] }], total }
  -- NOTE: no volume/difficulty/CPC columns — the tool has no metrics source
  -- and must never store invented numbers.
  results       jsonb not null default '{}'::jsonb,
  data          jsonb not null default '{}'::jsonb,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table if not exists public.competitor_analyses (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles (id) on delete cascade,
  project_id      uuid references public.projects (id) on delete set null,
  website_id      uuid references public.websites (id) on delete set null,
  own_url         text not null default '',
  competitor_name text not null default '',
  competitor_url  text not null default '',
  scores          jsonb not null default '{}'::jsonb,
  data            jsonb not null default '{}'::jsonb,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table if not exists public.business_profiles (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles (id) on delete cascade,
  client_id     uuid references public.clients (id) on delete set null,
  project_id    uuid references public.projects (id) on delete set null,
  name          text not null,
  category      text not null default '',
  phone         text not null default '',
  email         text not null default '',
  website       text not null default '',
  address       text not null default '',
  city          text not null default '',
  state         text not null default '',
  postal_code   text not null default '',
  country       text not null default '',
  latitude      numeric,
  longitude     numeric,
  hours         jsonb not null default '{}'::jsonb,
  services      jsonb not null default '[]'::jsonb,
  social_links  jsonb not null default '[]'::jsonb,
  -- GBP checklist inputs / score and any extra fields.
  data          jsonb not null default '{}'::jsonb,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table if not exists public.generated_schemas (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.profiles (id) on delete cascade,
  project_id   uuid references public.projects (id) on delete set null,
  website_id   uuid references public.websites (id) on delete set null,
  type         text not null,
  name         text not null default '',
  schema_json  jsonb not null default '{}'::jsonb,
  data         jsonb not null default '{}'::jsonb,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- reports / activity logs / platform settings
-- ----------------------------------------------------------------------------
create table if not exists public.seo_reports (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.profiles (id) on delete cascade,
  audit_id     uuid references public.audits (id) on delete set null,
  project_id   uuid references public.projects (id) on delete set null,
  client_id    uuid references public.clients (id) on delete set null,
  title        text not null default 'Local SEO Audit Report',
  client_name  text not null default '',
  website_url  text not null default '',
  company_name text not null default '',
  scores       jsonb not null default '{}'::jsonb,
  data         jsonb not null default '{}'::jsonb,
  file_url     text not null default '',
  status       text not null default 'generated'
               check (status in ('draft', 'generated', 'sent')),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table if not exists public.activity_logs (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  action      text not null,
  entity_type text not null default '',
  entity_id   uuid,
  details     jsonb not null default '{}'::jsonb,
  ip_address  inet,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- Single-row platform configuration (branding, tool toggles, limits).
create table if not exists public.platform_settings (
  id         integer primary key default 1 check (id = 1),
  settings   jsonb not null default '{}'::jsonb,
  updated_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.platform_settings is
  'Single-row platform config. Publicly readable (branding), admin-writable. Never store secrets here.';

insert into public.platform_settings (id, settings)
values (
  1,
  jsonb_build_object(
    'platformName', 'Local SEO Toolkit',
    'logoUrl', '',
    'faviconUrl', '',
    'primaryColor', '#2563eb',
    'homepageTitle', 'Local SEO Toolkit — Free Local SEO Audit Tools',
    'metaDescription', 'Free local SEO toolkit: website audit, local SEO audit, GBP checker, keyword research, competitor analysis and white-label PDF reports.',
    'crawlLimit', 50,
    'usageLimitPerDay', 100,
    'toolsEnabled', jsonb_build_object(
      'audit', true, 'local-audit', true, 'gbp-audit', true, 'keywords', true,
      'competitors', true, 'schema', true, 'tools', true, 'content-tools', true,
      'projects', true, 'reports', true
    )
  )
)
on conflict (id) do nothing;

-- ----------------------------------------------------------------------------
-- updated_at triggers
-- ----------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'profiles', 'clients', 'projects', 'websites', 'audits', 'audit_pages',
    'seo_issues', 'keyword_research', 'competitor_analyses',
    'business_profiles', 'generated_schemas', 'seo_reports',
    'activity_logs', 'platform_settings'
  ]
  loop
    execute format('drop trigger if exists set_updated_at on public.%I', t);
    execute format(
      'create trigger set_updated_at before update on public.%I
         for each row execute function public.set_updated_at()', t);
  end loop;
end;
$$;

-- ----------------------------------------------------------------------------
-- Indexes (owner lookups, foreign keys, recent-first listing)
-- ----------------------------------------------------------------------------
create index if not exists idx_clients_user_created        on public.clients (user_id, created_at desc);
create index if not exists idx_projects_user_created       on public.projects (user_id, created_at desc);
create index if not exists idx_projects_client             on public.projects (client_id);
create index if not exists idx_websites_user_created       on public.websites (user_id, created_at desc);
create index if not exists idx_websites_project            on public.websites (project_id);
create index if not exists idx_websites_client             on public.websites (client_id);
create index if not exists idx_audits_user_created         on public.audits (user_id, created_at desc);
create index if not exists idx_audits_website              on public.audits (website_id);
create index if not exists idx_audits_project              on public.audits (project_id);
create index if not exists idx_audit_pages_audit           on public.audit_pages (audit_id);
create index if not exists idx_audit_pages_user            on public.audit_pages (user_id);
create index if not exists idx_seo_issues_audit            on public.seo_issues (audit_id);
create index if not exists idx_seo_issues_user_status      on public.seo_issues (user_id, status);
create index if not exists idx_keyword_research_user       on public.keyword_research (user_id, created_at desc);
create index if not exists idx_keyword_research_project    on public.keyword_research (project_id);
create index if not exists idx_competitor_user             on public.competitor_analyses (user_id, created_at desc);
create index if not exists idx_competitor_project          on public.competitor_analyses (project_id);
create index if not exists idx_business_profiles_user      on public.business_profiles (user_id, created_at desc);
create index if not exists idx_business_profiles_client    on public.business_profiles (client_id);
create index if not exists idx_generated_schemas_user      on public.generated_schemas (user_id, created_at desc);
create index if not exists idx_generated_schemas_project   on public.generated_schemas (project_id);
create index if not exists idx_seo_reports_user_created    on public.seo_reports (user_id, created_at desc);
create index if not exists idx_seo_reports_audit           on public.seo_reports (audit_id);
create index if not exists idx_activity_logs_user_created  on public.activity_logs (user_id, created_at desc);
create index if not exists idx_profiles_role               on public.profiles (role);

-- ----------------------------------------------------------------------------
-- Row Level Security
-- ----------------------------------------------------------------------------
alter table public.profiles             enable row level security;
alter table public.clients              enable row level security;
alter table public.projects             enable row level security;
alter table public.websites             enable row level security;
alter table public.audits               enable row level security;
alter table public.audit_pages          enable row level security;
alter table public.seo_issues           enable row level security;
alter table public.keyword_research     enable row level security;
alter table public.competitor_analyses  enable row level security;
alter table public.business_profiles    enable row level security;
alter table public.generated_schemas    enable row level security;
alter table public.seo_reports          enable row level security;
alter table public.activity_logs        enable row level security;
alter table public.platform_settings    enable row level security;

-- profiles: users read/update their own row; admins manage everyone.
-- (Inserts happen via the signup trigger; the self-insert policy below is a
-- safety net and still cannot grant the admin role.)
drop policy if exists profiles_self_select on public.profiles;
create policy profiles_self_select on public.profiles
  for select to authenticated
  using (auth.uid() = id);

drop policy if exists profiles_self_insert on public.profiles;
create policy profiles_self_insert on public.profiles
  for insert to authenticated
  with check (auth.uid() = id and role in ('seo', 'business'));

drop policy if exists profiles_self_update on public.profiles;
create policy profiles_self_update on public.profiles
  for update to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id and role in ('seo', 'business'));

drop policy if exists profiles_admin_all on public.profiles;
create policy profiles_admin_all on public.profiles
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Owner tables: full access for the row owner, full access for admins.
do $$
declare
  t text;
begin
  foreach t in array array[
    'clients', 'projects', 'websites', 'audits', 'audit_pages', 'seo_issues',
    'keyword_research', 'competitor_analyses', 'business_profiles',
    'generated_schemas', 'seo_reports', 'activity_logs'
  ]
  loop
    execute format('drop policy if exists %I on public.%I', t || '_owner_all', t);
    execute format(
      'create policy %I on public.%I
         for all to authenticated
         using (auth.uid() = user_id)
         with check (auth.uid() = user_id)',
      t || '_owner_all', t);

    execute format('drop policy if exists %I on public.%I', t || '_admin_all', t);
    execute format(
      'create policy %I on public.%I
         for all to authenticated
         using (public.is_admin())
         with check (public.is_admin())',
      t || '_admin_all', t);
  end loop;
end;
$$;

-- platform_settings: anyone may read branding/config; only admins write.
drop policy if exists platform_settings_public_read on public.platform_settings;
create policy platform_settings_public_read on public.platform_settings
  for select to anon, authenticated
  using (true);

drop policy if exists platform_settings_admin_write on public.platform_settings;
create policy platform_settings_admin_write on public.platform_settings
  for insert to authenticated
  with check (public.is_admin());

drop policy if exists platform_settings_admin_update on public.platform_settings;
create policy platform_settings_admin_update on public.platform_settings
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists platform_settings_admin_delete on public.platform_settings;
create policy platform_settings_admin_delete on public.platform_settings
  for delete to authenticated
  using (public.is_admin());

-- ----------------------------------------------------------------------------
-- Grants (RLS still applies on top of these)
-- ----------------------------------------------------------------------------
grant select, insert, update, delete on
  public.profiles, public.clients, public.projects, public.websites,
  public.audits, public.audit_pages, public.seo_issues,
  public.keyword_research, public.competitor_analyses,
  public.business_profiles, public.generated_schemas, public.seo_reports,
  public.activity_logs
to authenticated;

grant select on public.platform_settings to anon, authenticated;
grant insert, update, delete on public.platform_settings to authenticated;

-- ----------------------------------------------------------------------------
-- Making the first admin (run manually AFTER that user has signed up):
--
--   update public.profiles
--   set role = 'admin'
--   where email = 'you@example.com';
--
-- Self-registration can never create an admin (see handle_new_user and the
-- profiles_self_insert / profiles_self_update policies).
-- ----------------------------------------------------------------------------
