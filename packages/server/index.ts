import express from "express";
import cors from "cors";
import rateLimit from "express-rate-limit";
import "./src/lib/env";
import { authMiddleware } from "./src/middleware/auth";
import { formatApiError } from "./src/lib/errors";
import entriesRouter from "./src/routes/entries";
import tagsRouter from "./src/routes/tags";
import searchRouter from "./src/routes/search";
import collectionsRouter from "./src/routes/collections";
import chatRouter from "./src/routes/chat";
import intelligenceRouter from "./src/routes/intelligence";
import graphRouter from "./src/routes/graph";
import { isRerankerEnabled, warmupReranker } from "./src/lib/reranker";
import { logger } from "./src/lib/logger";

function parsePositiveIntEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

const RATE_LIMIT_WINDOW_MS = parsePositiveIntEnv("RATE_LIMIT_WINDOW_MS", 15 * 60 * 1000);
const RATE_LIMIT_MAX = parsePositiveIntEnv("RATE_LIMIT_MAX", 300);
const RATE_LIMIT_WRITE_MAX = parsePositiveIntEnv("RATE_LIMIT_WRITE_MAX", 30);
const RATE_LIMIT_REFETCH_MAX = parsePositiveIntEnv("RATE_LIMIT_REFETCH_MAX", 10);

const generalLimiter = rateLimit({
  windowMs: RATE_LIMIT_WINDOW_MS,
  limit: RATE_LIMIT_MAX,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler: (req, res) => {
    logger.warn("Rate limit exceeded", { scope: "general", path: req.path });
    res.status(429).json(formatApiError("Too many requests, please try again later."));
  },
});

const strictLimiter = rateLimit({
  windowMs: RATE_LIMIT_WINDOW_MS,
  limit: RATE_LIMIT_WRITE_MAX,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler: (req, res) => {
    logger.warn("Rate limit exceeded", { scope: "write_or_chat", path: req.path });
    res.status(429).json(formatApiError("Too many write or chat requests, please try again later."));
  },
});

const refetchLimiter = rateLimit({
  windowMs: RATE_LIMIT_WINDOW_MS,
  limit: RATE_LIMIT_REFETCH_MAX,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler: (req, res) => {
    logger.warn("Rate limit exceeded", { scope: "refetch", path: req.path });
    res.status(429).json(formatApiError("Too many re-fetch requests, please try again later."));
  },
});

const app = express();
app.disable("x-powered-by");
const PORT = process.env.PORT || 3000;

// Enable CORS for frontend client
app.use(cors({
  origin: process.env.CLIENT_URL || "http://localhost:5173",
  credentials: true
}));

// Body parser with size limit
app.use(express.json({ limit: "1mb" }));

// General rate limiter across API routes
app.use(generalLimiter);

// Public healthcheck route
app.get('/', (_req, res) => {
  res.json({ status: 'ok', service: 'KnowledgeHub API Server' });
});

// Mount protected API routes (stricter limits on POST/PUT /entries and POST /chat)
app.use(
  '/entries',
  (req, res, next) => {
    if (req.method === 'POST' && /^\/[^/]+\/refetch\/?$/.test(req.path)) {
      return refetchLimiter(req, res, next);
    }
    return req.method === 'POST' || req.method === 'PUT' ? strictLimiter(req, res, next) : next();
  },
  authMiddleware,
  entriesRouter
);
app.use('/tags', authMiddleware, tagsRouter);
app.use('/search', authMiddleware, searchRouter);
app.use('/collections', authMiddleware, collectionsRouter);
app.use(
  '/chat',
  (req, res, next) => (req.method === 'POST' ? strictLimiter(req, res, next) : next()),
  authMiddleware,
  chatRouter
);
app.use('/intelligence', authMiddleware, intelligenceRouter);
app.use('/graph', authMiddleware, graphRouter);

// Global Error Handler
app.use((err: unknown, req: express.Request, res: express.Response, _next: express.NextFunction) => {
  const errObj = err && typeof err === 'object' ? (err as { type?: unknown; status?: unknown }) : null;
  if (errObj?.type === 'entity.too.large') {
    res.status(413).json(formatApiError('Request body exceeds the 1mb limit'));
    return;
  }
  if (err instanceof SyntaxError && errObj?.status === 400) {
    res.status(400).json(formatApiError('Invalid JSON request body'));
    return;
  }
  logger.error("Unhandled request error", { method: req.method, path: req.path, err });
  res.status(500).json(formatApiError('Internal server error occurred'));
});

app.listen(PORT, () => {
  logger.info(`Server running on http://localhost:${PORT}`);
  if (isRerankerEnabled()) {
    warmupReranker();
  } else {
    logger.info("Reranker disabled (RERANKER_ENABLED=false); skipping warmup.");
  }
});
