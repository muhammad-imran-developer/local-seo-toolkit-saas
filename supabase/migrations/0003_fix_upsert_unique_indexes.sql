-- ============================================================================
-- 0003_fix_upsert_unique_indexes
-- ----------------------------------------------------------------------------
-- Bug: 0002 created PARTIAL unique indexes
--   (user_id, client_id) WHERE client_id IS NOT NULL
-- PostgREST/Supabase upsert with onConflict 'user_id,client_id' generates
-- ON CONFLICT (user_id, client_id) with no predicate, which cannot match a
-- partial index -> "there is no unique or exclusion constraint matching the
-- ON CONFLICT specification" on every cloud sync upsert.
-- Fix: replace partial indexes with full unique indexes. NULL client_id rows
-- remain allowed multiple times (NULLs are distinct by default).
-- Idempotent.
-- ============================================================================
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
    execute format('drop index if exists public.%I', 'uq_' || t || '_user_client');
    execute format(
      'create unique index if not exists %I on public.%I (user_id, client_id)',
      'uq_' || t || '_user_client', t);
  end loop;
end;
$$;
