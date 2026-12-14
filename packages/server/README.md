# KnowledgeHub Server

Express 5 API server running on Bun (`packages/server/index.ts`).

- Configure environment variables in the root `.env` (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `GROQ_API_KEY`, `PORT`).
- Install dependencies from the workspace root with `bun install`.
- Start in watch mode with `bun --cwd packages/server dev` (or `bun run dev:server` from the repo root).
- Run production server with `bun --cwd packages/server start` (listens on `http://localhost:3000` by default).
