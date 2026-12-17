# 004. Primary Text LLM: Groq First, Gemini Fallback

## Problem
KnowledgeHub relied on Google Gemini (`gemini-2.5-flash`) as the primary text provider for summaries, domain classification, concept link extraction, intelligence insights, and RAG chat streaming, with Groq (`openai/gpt-oss-120b`) as fallback. Under local and free-tier usage, routing all text tasks through Gemini shares quota with Gemini embeddings (`gemini-embedding-001`) and multimodal image OCR, increasing rate-limit pressure on a single provider key.

## Options considered

### Option A: Keep Gemini Primary for Text, Embeddings, and OCR
* **Pros**:
  - Single vendor for most calls under normal traffic.
  - Native `responseMimeType: 'application/json'` support on `gemini-2.5-flash`.
* **Cons**:
  - Text generation shares free-tier Gemini API quota with `gemini-embedding-001` (every entry chunk) and image OCR.
  - Slower time-to-first-token on conversational RAG chat compared to Groq's inference hardware.

### Option B: Groq (`openai/gpt-oss-120b`) Primary for Text, Gemini Fallback + Embeddings/OCR
* **Pros**:
  - Offloads all text generation (RAG chat streaming, summaries, auto-tags, domains, intelligence suggestions, concept links) to Groq's fast inference while preserving Gemini 2.5 Flash as an automatic pre-stream/request fallback on 429, 5xx, network errors, and empty 200 responses.
  - Isolates Gemini free-tier quota for the two capabilities Groq cannot trivially drop in for without breaking compatibility: 768-dim `gemini-embedding-001` vectors and multimodal diagram/image OCR.
  - Client/config errors (`400` / `403`) still throw immediately so bugs are not hidden.
* **Cons**:
  - **Free-tier rate limits**: Groq free-tier RPM/TPM limits can still be reached under heavy bursts, triggering fallback to Gemini.
  - **No strict schema enforcement in Groq JSON mode**: `response_format: { type: 'json_object' }` guarantees valid JSON syntax, not specific field names (for example, returning `topic`/`description` instead of `name`/`rationale`). Mitigated via markdown-fence stripping (`parseLlmJson`) and Zod schema validation with one retry (`LlmOutputValidationError`).
  - **Embeddings & OCR lock-in**: `GEMINI_API_KEY` remains required for vector search, RAG query embeddings, chunk indexing, and image OCR (`attachments.ts`).

## Decision
We chose **Option B (Groq `openai/gpt-oss-120b` Primary for Text, Gemini 2.5 Flash Fallback; Gemini Locked for Embeddings & OCR)**.

## Trade-offs
* We trade strict provider-side JSON schema enforcement for faster text generation and separated quota pressure; Zod validation (`intelligenceSchema.ts` and `gemini.ts`) is therefore mandatory on all JSON-producing LLM calls.
* Mid-stream chat failures after tokens have started flushing remain unrecoverable (truncating the response) to preserve streaming latency.
* Replacing Gemini embeddings later still requires a full database vector reindex (`reindex.ts`) per ADR 001.
