const SENSITIVE_KEY_PATTERN = /(key|token|secret|authorization|password|cookie)/i;
const MAX_STRING_LENGTH = 200;
const REDACTED = '[REDACTED]';

function getLogLevel(): string {
  return (process.env.LOG_LEVEL || 'info').trim().toLowerCase();
}

function isDebugEnabled(): boolean {
  return getLogLevel() === 'debug';
}

function truncateString(value: string): string {
  if (value.length <= MAX_STRING_LENGTH) return value;
  return `${value.slice(0, MAX_STRING_LENGTH)}...[truncated ${value.length - MAX_STRING_LENGTH} chars]`;
}

function formatError(err: Error, includeStack: boolean): Record<string, unknown> {
  const out: Record<string, unknown> = {
    name: err.name,
    message: truncateString(err.message),
  };
  if (includeStack && err.stack) {
    out.stack = err.stack;
  }
  return out;
}

/**
 * Recursively redacts sensitive object keys, Bearer tokens, long strings, and Errors
 * so secrets and user content are never emitted to logs.
 */
export function redact(
  value: unknown,
  options: { includeStack?: boolean; seen?: WeakSet<object> } = {}
): unknown {
  const includeStack = options.includeStack ?? isDebugEnabled();
  const seen = options.seen ?? new WeakSet<object>();

  if (value === null || value === undefined) return value;
  if (typeof value === 'boolean' || typeof value === 'number') return value;
  if (typeof value === 'bigint') return value.toString();

  if (typeof value === 'string') {
    if (/^Bearer\s+\S+/i.test(value)) {
      return 'Bearer [REDACTED]';
    }
    return truncateString(value);
  }

  if (value instanceof Error) {
    return formatError(value, includeStack);
  }

  if (typeof value !== 'object') {
    return String(value);
  }

  if (seen.has(value)) {
    return '[Circular]';
  }
  seen.add(value);

  if (Array.isArray(value)) {
    return value.map((item) => redact(item, { includeStack, seen }));
  }

  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (SENSITIVE_KEY_PATTERN.test(k)) {
      out[k] = REDACTED;
    } else {
      out[k] = redact(v, { includeStack, seen });
    }
  }
  return out;
}

type LogLevel = 'info' | 'warn' | 'error' | 'debug';

function emit(level: LogLevel, message: string, meta?: unknown): void {
  if (level === 'debug' && !isDebugEnabled()) {
    return;
  }

  const timestamp = new Date().toISOString();
  const safeMessage = redact(message, { includeStack: level === 'debug' }) as string;
  let line = `${timestamp} ${level.toUpperCase()} ${safeMessage}`;

  if (meta !== undefined) {
    const safeMeta = redact(meta, { includeStack: isDebugEnabled() });
    try {
      line += ` ${JSON.stringify(safeMeta)}`;
    } catch {
      line += ' [Unserializable meta]';
    }
  }

  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.log(line);
  }
}

export const logger = {
  info(message: string, meta?: unknown): void {
    emit('info', message, meta);
  },
  warn(message: string, meta?: unknown): void {
    emit('warn', message, meta);
  },
  error(message: string, meta?: unknown): void {
    emit('error', message, meta);
  },
  debug(message: string, meta?: unknown): void {
    emit('debug', message, meta);
  },
};
