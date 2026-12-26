-- 0004: fix client_id type on tables where 0001 already created it as a
-- uuid FK to clients(id). 0002's "add column if not exists client_id text"
-- was a no-op on those tables, so cloud sync upserts carrying the app's
-- text row id failed with: invalid input syntax for type uuid.
-- App relationships live inside `data` jsonb; client_id is the app's stable
-- text row id, unique per owner. Idempotent: safe to re-run.
do $$
declare
  t text;
  c record;
begin
  foreach t in array array['projects', 'websites', 'business_profiles', 'seo_reports']
  loop
    -- Drop FK constraints on client_id (it is not a clients FK anymore).
    for c in
      select con.conname
      from pg_constraint con
      join pg_class rel on rel.oid = con.conrelid
      join pg_namespace nsp on nsp.oid = rel.relnamespace
      join pg_attribute att on att.attrelid = rel.oid and att.attnum = any (con.conkey)
      where nsp.nspname = 'public' and rel.relname = t
        and con.contype = 'f' and att.attname = 'client_id'
    loop
      execute format('alter table public.%I drop constraint %I', t, c.conname);
    end loop;
    -- Convert uuid -> text (no-op if already text).
    if exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = t
        and column_name = 'client_id' and data_type = 'uuid'
    ) then
      execute format(
        'alter table public.%I alter column client_id type text using client_id::text', t);
    end if;
    execute format(
      'create unique index if not exists %I on public.%I (user_id, client_id)',
      'uq_' || t || '_user_client', t);
  end loop;
end;
$$;
