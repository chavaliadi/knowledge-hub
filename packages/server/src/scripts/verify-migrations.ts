/**
 * scripts/verify-migrations.ts — Verify all KnowledgeHub DB migrations are applied.
 *
 * Uses the Supabase JS client (service role key) to probe for every table,
 * column, and RPC function that the schema_v*.sql files create.
 *
 * Fails loudly on HTTP, network, auth, or non-JSON (e.g. Cloudflare HTML) errors.
 * Only a genuine 2xx PostgREST success response counts as OK.
 *
 * Usage:
 *   bun run src/scripts/verify-migrations.ts
 *
 * Exit codes:
 *   0 — All migrations verified
 *   1 — One or more migrations are missing, or Supabase could not be reached
 */
import { createClient } from '@supabase/supabase-js';
import '../lib/env';

const supabaseUrl = process.env.SUPABASE_URL || '';
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

if (!supabaseUrl || !supabaseServiceKey) {
  console.error('❌ SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in .env');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseServiceKey, {
  auth: { autoRefreshToken: false, persistSession: false }
});

interface CheckResult {
  name: string;
  migration: string;
  exists: boolean;
}

const MISSING_CODES = new Set([
  '42P01',    // undefined_table
  '42703',    // undefined_column
  '42883',    // undefined_function
  'PGRST202', // schema cache missing RPC
  'PGRST204', // schema cache missing column
  'PGRST205', // schema cache missing table
]);

function assertNotTransportOrHtmlError(
  probeLabel: string,
  status: number,
  error: { message?: string; code?: string; details?: string } | null
): void {
  if (!error) {
    if (status < 200 || status >= 300) {
      throw new Error(`Unexpected HTTP status ${status} while checking ${probeLabel}`);
    }
    return;
  }

  const msg = error.message || '';
  const code = error.code || '';
  const isHtml = /<!doctype|<html/i.test(msg);

  if (isHtml) {
    throw new Error(
      `Supabase returned a non-JSON HTML error (HTTP ${status || 'unknown'}) while checking ${probeLabel}. Check if the Supabase project is paused/hibernating or unreachable.`
    );
  }

  const isMissingSchemaObject =
    MISSING_CODES.has(code) ||
    /does not exist|could not find the (table|function|column)/i.test(msg);

  if (!isMissingSchemaObject) {
    throw new Error(
      `Database check failed for ${probeLabel} (HTTP ${status || 'network'}, code=${code || 'none'}): ${msg.slice(0, 200)}`
    );
  }
}

async function checkTable(name: string): Promise<boolean> {
  // Use select('*') not select('id') — some tables (e.g. entry_tags) have no 'id' column
  const { error, status } = await supabase.from(name).select('*').limit(0);
  if (!error && status >= 200 && status < 300) return true;
  assertNotTransportOrHtmlError(`table:${name}`, status, error);
  return false;
}

async function checkColumn(table: string, col: string): Promise<boolean> {
  const { error, status } = await supabase.from(table).select(col).limit(0);
  if (!error && status >= 200 && status < 300) return true;
  assertNotTransportOrHtmlError(`column:${table}.${col}`, status, error);
  return false;
}

async function checkRpc(name: string, args: Record<string, any>): Promise<boolean> {
  const { error, status } = await supabase.rpc(name, args);
  if (!error && status >= 200 && status < 300) return true;
  assertNotTransportOrHtmlError(`rpc:${name}`, status, error);
  return false;
}

async function verify() {
  const results: CheckResult[] = [];

  const check = (name: string, migration: string, exists: boolean) => {
    results.push({ name, migration, exists });
  };

  // schema.sql
  check('entries', 'schema.sql', await checkTable('entries'));
  check('tags', 'schema.sql', await checkTable('tags'));
  check('entry_tags', 'schema.sql', await checkTable('entry_tags'));

  // schema_v2.sql
  check('collections', 'schema_v2.sql', await checkTable('collections'));
  check('entries.collection_id', 'schema_v2.sql', await checkColumn('entries', 'collection_id'));
  check('entries.is_pinned', 'schema_v2.sql', await checkColumn('entries', 'is_pinned'));

  // schema_v3.sql
  check('attachments', 'schema_v3.sql', await checkTable('attachments'));

  // schema_v4.sql
  check('entries.embedding', 'schema_v4.sql', await checkColumn('entries', 'embedding'));
  check('match_entries()', 'schema_v4.sql', await checkRpc('match_entries', {
    query_embedding: JSON.stringify(new Array(768).fill(0)),
    match_threshold: 0.5,
    match_count: 1,
  }));

  // schema_v5.sql
  check('entries.summary', 'schema_v5.sql', await checkColumn('entries', 'summary'));
  check('entries.ai_tags', 'schema_v5.sql', await checkColumn('entries', 'ai_tags'));

  // schema_v6.sql
  check('entries.domains', 'schema_v6.sql', await checkColumn('entries', 'domains'));
  check('knowledge_reports', 'schema_v6.sql', await checkTable('knowledge_reports'));

  // schema_v7.sql
  check('entry_chunks', 'schema_v7.sql', await checkTable('entry_chunks'));
  check('match_chunks()', 'schema_v7.sql', await checkRpc('match_chunks', {
    query_embedding: JSON.stringify(new Array(768).fill(0)),
    match_threshold: 0.5,
    match_count: 1,
  }));

  // schema_v8.sql
  check('concept_links', 'schema_v8.sql', await checkTable('concept_links'));

  // schema_v10_url_ingestion.sql
  check('entries.source_content', 'schema_v10_url_ingestion.sql', await checkColumn('entries', 'source_content'));
  check('entries.source_hash', 'schema_v10_url_ingestion.sql', await checkColumn('entries', 'source_hash'));
  check('entries.source_fetched_at', 'schema_v10_url_ingestion.sql', await checkColumn('entries', 'source_fetched_at'));
  check('entries.source_status', 'schema_v10_url_ingestion.sql', await checkColumn('entries', 'source_status'));
  check('entries.source_error', 'schema_v10_url_ingestion.sql', await checkColumn('entries', 'source_error'));
  check('entries.source_truncated', 'schema_v10_url_ingestion.sql', await checkColumn('entries', 'source_truncated'));

  // Print results
  console.log('╔══════════════════════════════════════════════════════╗');
  console.log('║      KnowledgeHub Database Migration Status         ║');
  console.log('╠══════════════════════════════════════════════════════╣');

  let allOk = true;
  let currentMigration = '';
  for (const r of results) {
    if (r.migration !== currentMigration) {
      currentMigration = r.migration;
      console.log(`║  ${r.migration.padEnd(50)} ║`);
    }
    const icon = r.exists ? '✅' : '❌';
    const status = r.exists ? 'OK' : 'MISSING';
    console.log(`║    ${icon} ${r.name.padEnd(30)} ${status.padEnd(14)} ║`);
    if (!r.exists) allOk = false;
  }

  console.log('╠══════════════════════════════════════════════════════╣');
  if (allOk) {
    console.log('║  ✅ All migrations verified successfully!            ║');
  } else {
    console.log('║  ❌ Some migrations are MISSING — apply them first!  ║');
  }
  console.log('╚══════════════════════════════════════════════════════╝');

  process.exit(allOk ? 0 : 1);
}

verify().catch((err: any) => {
  console.error('❌ Verification failed:', err?.message || err);
  process.exit(1);
});
