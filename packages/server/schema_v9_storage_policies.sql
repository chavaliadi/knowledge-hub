-- =============================================================================
-- schema_v9_storage_policies.sql
-- STATUS: NOT APPLIED. Review carefully before executing in Supabase SQL Editor.
--
-- Purpose:
--   1. Enforce bucket-level upload restrictions on the `Knowledge-Hub` bucket:
--      - private bucket (public = false)
--      - file_size_limit = 10485760 bytes (10 MB)
--      - allowed_mime_types = PDF, PNG, JPEG, WebP
--   2. Add idempotent RLS policies on `storage.objects` so authenticated users
--      can only SELECT, INSERT, UPDATE, and DELETE objects whose first path
--      segment equals `auth.uid()::text` (matching client uploads at
--      `<user_id>/<timestamp>_<rand>.<ext>`).
--
-- Notes before applying:
--   - Any existing objects stored outside `<user_id>/...` will become
--     inaccessible to normal authenticated users once these policies apply.
--   - Any existing files larger than 10 MB remain stored, but new uploads
--     above 10 MB or with disallowed MIME types will be rejected by Storage.
--   - Service-role operations bypass RLS as usual.
-- =============================================================================

-- 1. Ensure the bucket exists and enforce privacy, size, and MIME limits
update storage.buckets
set
  public = false,
  file_size_limit = 10485760,
  allowed_mime_types = array[
    'application/pdf',
    'image/png',
    'image/jpeg',
    'image/webp'
  ]
where id = 'Knowledge-Hub';

-- 2. Idempotent RLS policies on storage.objects scoped to user folder prefix
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'Knowledge-Hub users can read own files'
  ) then
    create policy "Knowledge-Hub users can read own files"
      on storage.objects for select
      to authenticated
      using (
        bucket_id = 'Knowledge-Hub'
        and (storage.foldername(name))[1] = auth.uid()::text
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'Knowledge-Hub users can upload own files'
  ) then
    create policy "Knowledge-Hub users can upload own files"
      on storage.objects for insert
      to authenticated
      with check (
        bucket_id = 'Knowledge-Hub'
        and (storage.foldername(name))[1] = auth.uid()::text
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'Knowledge-Hub users can update own files'
  ) then
    create policy "Knowledge-Hub users can update own files"
      on storage.objects for update
      to authenticated
      using (
        bucket_id = 'Knowledge-Hub'
        and (storage.foldername(name))[1] = auth.uid()::text
      )
      with check (
        bucket_id = 'Knowledge-Hub'
        and (storage.foldername(name))[1] = auth.uid()::text
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'Knowledge-Hub users can delete own files'
  ) then
    create policy "Knowledge-Hub users can delete own files"
      on storage.objects for delete
      to authenticated
      using (
        bucket_id = 'Knowledge-Hub'
        and (storage.foldername(name))[1] = auth.uid()::text
      );
  end if;
end $$;
