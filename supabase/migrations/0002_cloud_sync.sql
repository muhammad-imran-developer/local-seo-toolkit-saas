-- ============================================================================
-- Local SEO Toolkit SaaS — cloud sync contract (0002_cloud_sync)
-- ----------------------------------------------------------------------------
-- Run AFTER 0001_init.sql in the Supabase SQL editor (or `supabase db push`).
-- Safe to run once on a fresh project; statements are idempotent where
-- feasible so re-running does not break anything.
--
-- Why this migration exists:
--   The app's local rows use client-generated text ids (e.g. "x8f3ka91m2")
--   while table primary keys are uuid. To sync inserts/updates/deletes
--   idempotently across devices, every synced table gets:
--     * client_id text  — the app's stable row id, unique per owner
--     * data jsonb      — the full app row, so no field is ever lost
--   Typed columns (name, url, scores, ...) are still filled by the app for
--   querying/reporting; `data` is the lossless source the UI reads back.
--   Foreign-key columns (client_id/project_id/... on child tables) are left
--   null by the sync layer because app relationships use client ids; the
--   relationships themselves are preserved inside `data`.
--
--   profiles.settings jsonb holds per-user settings (report branding
--   defaults, crawl preference) so they follow the user across devices.
--
--   Suspended users lose data access at the RLS level too (not just in the
--   UI): owner policies now require an active profile.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- client_id + data on every synced collection table
-- ----------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'clients', 'projects', 'websites', 'audits', 'keyword_research',
    'competitor_analyses', 'business_profiles', 'generated_schemas',
    'seo_reports', 'activity_logs'
  ]
  loop
    execute format('alter table public.%I add column if not exists client_id text', t);
    execute format('alter table public.%I add column if not exists data jsonb not null default ''{}''::jsonb', t);
    -- One cloud row per (owner, client id): makes upserts idempotent and
    -- prevents duplicate imports of the same local row.
    execute format(
      'create unique index if not exists %I on public.%I (user_id, client_id) where client_id is not null',
      'uq_' || t || '_user_client', t);
    execute format(
      'create index if not exists %I on public.%I (client_id)',
      'idx_' || t || '_client_id', t);
  end loop;
end;
$$;

-- Per-user settings (report branding defaults, preferences) follow the user.
alter table public.profiles
  add column if not exists settings jsonb not null default '{}'::jsonb;

comment on column public.profiles.settings is
  'Per-user app settings (report branding defaults, crawl preference). No secrets.';

-- ----------------------------------------------------------------------------
-- Suspended users: no data access through the API either.
-- is_active_user() is SECURITY DEFINER to avoid RLS recursion on profiles.
-- ----------------------------------------------------------------------------
create or replace function public.is_active_user()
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
      and status = 'active'
  );
$$;

grant execute on function public.is_active_user() to authenticated;
grant execute on function public.is_admin() to authenticated;

-- Replace owner policies with active-owner policies. Admin policies from
-- 0001 are unchanged (is_admin() already requires status = 'active').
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
         using (auth.uid() = user_id and public.is_active_user())
         with check (auth.uid() = user_id and public.is_active_user())',
      t || '_owner_all', t);
  end loop;
end;
$$;

-- ----------------------------------------------------------------------------
-- Notes for the operator (see SUPABASE_SETUP.md for the full guide):
--   * Public signup can never create an admin: handle_new_user() forces
--     role to 'seo'/'business', profiles_self_insert restricts role, and
--     protect_profile_fields() blocks self-promotion / self-unsuspension.
--   * Promote the first admin AFTER that user signs up:
--       update public.profiles set role = 'admin' where email = 'you@example.com';
--   * The app needs only the Project URL + publishable/anon key in the
--     frontend. The service-role/secret key is NOT used by the app.
-- ============================================================================
