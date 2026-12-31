-- schema_v10_url_ingestion.sql
-- NOT applied; review then run in the Supabase SQL editor.
-- Adds page-text storage and fetch-status metadata for URL ingestion on entries.

ALTER TABLE public.entries
  ADD COLUMN IF NOT EXISTS source_content text,
  ADD COLUMN IF NOT EXISTS source_hash text,
  ADD COLUMN IF NOT EXISTS source_fetched_at timestamptz,
  ADD COLUMN IF NOT EXISTS source_status text
    CHECK (source_status IN ('ok', 'partial', 'failed')),
  ADD COLUMN IF NOT EXISTS source_error text,
  ADD COLUMN IF NOT EXISTS source_truncated boolean NOT NULL DEFAULT false;
