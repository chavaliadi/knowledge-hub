# 005. URL Ingestion: Synchronous Safe Fetch + Readability

## Problem
Saving a `bookmark` or `resource` entry only stored the URL string. Semantic search and RAG chat could not answer questions from the linked page's actual content unless the user manually copied text into the notes field.

## Decision
When `URL_INGEST_ENABLED` is not `false`, saving a `bookmark` or `resource` with a URL (or updating its URL) runs:
1. `safeFetch()` — SSRF-guarded `node:http`/`node:https` GET with DNS pinning, manual redirects (max 4 hops), 10 s total deadline, 2 MB raw byte cap (`Accept-Encoding: identity`), max 3 concurrent fetches, fixed honest User-Agent, and zero forwarded credentials/cookies.
2. `extractPage()` — `linkedom` + `@mozilla/readability` + `turndown` to Markdown, whitespace-normalized and capped at `80,000` characters (`source_truncated = true` when cut). Falls back to `<title>` + meta/OG description (`source_status = 'partial'`) if Readability yields fewer than 200 characters.
3. Persistence in `entries` (`source_content`, `source_hash`, `source_fetched_at`, `source_status`, `source_error`, `source_truncated`) via `schema_v10_url_ingestion.sql`. Fetch failures never fail the save.
4. Chunking — `rebuildEntryChunks` indexes `source_content` separately, prefixing each source chunk with the entry title.
5. Re-fetch — `POST /entries/:id/refetch` (strict rate limit `RATE_LIMIT_REFETCH_MAX`, default 10 / 15 min) compares SHA-256 `source_hash` and skips re-embedding when unchanged; failed re-fetches preserve prior `source_content`.

List and search endpoints explicitly exclude `source_content` so large pages do not bloat dashboard payloads. Only single-entry `GET /entries/:id` returns `source_content`.

## Alternatives considered
- **Headless browser (Playwright / Chromium)**: Handles JS-rendered pages, but adds hundreds of MB of disk/RAM overhead and slower cold starts; rejected for a local single-user setup.
- **Third-party scraping APIs**: Adds external vendor dependency, API keys, cost, and sends private reading URLs to a third party; rejected.
- **Queue-based async worker**: Improves save latency for large pages, but adds queue infrastructure and eventual-consistency UI state; deferred in favor of synchronous fetching with a hard 10 s deadline for v1.

## Security notes
- **SSRF controls**: Blocks non-`http(s)` schemes, embedded credentials, non-default ports, `localhost` / `*.localhost` / `*.local` / `*.internal`, private/loopback/link-local/metadata/CGNAT/unspecified/multicast/reserved IPv4, IPv6, and IPv4-mapped IPv6 addresses. Re-validates every redirect hop. Connects directly to the validated IP with explicit `Host` header, TLS `servername`, and `checkServerIdentity` (plus a `lookup` guard) to defend against DNS rebinding.
- **Prompt injection**: Retrieved chunks are wrapped inside `<untrusted_reference_data>` delimiters in `lib/prompts.ts` with explicit instructions to ignore commands inside source text. This reduces risk but does **not** eliminate prompt injection against LLMs.
- **XSS**: The client renders `source_content` strictly as plain text (`white-space: pre-wrap`), never as HTML.
- **Logging**: Logs only hostname and reason code, never page bodies or full URL query strings.

## Known limits
- JavaScript-heavy single-page apps, login-walled pages, and paywalled sites return either `partial` metadata or `extract_empty`.
- PDFs and non-HTML/text MIME types return `unsupported_type` (PDFs can still be uploaded as entry attachments).
- YouTube transcripts are not fetched (metadata fallback gives `partial` status).
- Extracted text is capped at `80,000` characters to bound storage and chunk/embedding work; longer pages set `source_truncated = true`.
- Keyword search (`ILIKE`) continues to match only `title`, `content`, and `url`; semantic search covers fetched page text through `entry_chunks`.
