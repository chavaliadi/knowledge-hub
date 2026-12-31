import http from 'node:http';
import https from 'node:https';
import tls from 'node:tls';
import dns from 'node:dns/promises';
import net from 'node:net';
import { logger } from '../logger';

export const MAX_FETCH_BYTES = 2 * 1024 * 1024;
export const DEFAULT_FETCH_TIMEOUT_MS = 10_000;
export const DEFAULT_MAX_REDIRECTS = 4;
export const DEFAULT_MAX_CONCURRENT = 3;
export const USER_AGENT = 'KnowledgeHubBot/1.0 (personal knowledge tool)';

const ALLOWED_CONTENT_TYPES = new Set([
  'text/html',
  'application/xhtml+xml',
  'text/plain',
]);

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

export type SafeFetchFailureReason =
  | 'blocked_url'
  | 'blocked_address'
  | 'dns_failed'
  | 'too_many_redirects'
  | 'timeout'
  | 'too_large'
  | 'unsupported_type'
  | `http_${number}`
  | 'network_error';

export type SafeFetchResult =
  | {
      ok: true;
      finalUrl: string;
      contentType: string;
      html: string;
    }
  | {
      ok: false;
      reason: SafeFetchFailureReason;
    };

export interface ResolvedAddress {
  address: string;
  family: 4 | 6;
}

export interface TransportRequest {
  url: URL;
  address: ResolvedAddress;
  headers: Record<string, string>;
  signal: AbortSignal;
  maxBytes: number;
}

export interface TransportResponse {
  statusCode: number;
  headers: Record<string, string | string[] | undefined>;
  body: Buffer;
}

export interface SafeFetchDeps {
  resolveHost?: (hostname: string) => Promise<ResolvedAddress[]>;
  transport?: (req: TransportRequest) => Promise<TransportResponse>;
  now?: () => number;
  timeoutMs?: number;
  maxBytes?: number;
  maxRedirects?: number;
  maxConcurrent?: number;
}

export class TransportError extends Error {
  constructor(
    public readonly reason: 'too_large' | 'timeout' | 'network_error',
    message?: string
  ) {
    super(message || reason);
  }
}

function parseIpv4Octets(ip: string): number[] | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  const nums: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    if (part.length > 1 && part.startsWith('0')) return null;
    const n = Number(part);
    if (n < 0 || n > 255) return null;
    nums.push(n);
  }
  return nums;
}

function isBlockedIpv4Octets(octets: number[]): boolean {
  const a = octets[0] ?? 0;
  const b = octets[1] ?? 0;

  // 0.0.0.0/8 (unspecified / current network)
  if (a === 0) return true;
  // 10.0.0.0/8 (RFC 1918 private)
  if (a === 10) return true;
  // 100.64.0.0/10 (CGNAT)
  if (a === 100 && b >= 64 && b <= 127) return true;
  // 127.0.0.0/8 (loopback)
  if (a === 127) return true;
  // 169.254.0.0/16 (link-local, includes cloud metadata 169.254.169.254)
  if (a === 169 && b === 254) return true;
  // 172.16.0.0/12 (RFC 1918 private)
  if (a === 172 && b >= 16 && b <= 31) return true;
  // 192.168.0.0/16 (RFC 1918 private)
  if (a === 192 && b === 168) return true;
  // 224.0.0.0/4 (multicast) and 240.0.0.0/4 (reserved/broadcast)
  if (a >= 224) return true;

  return false;
}

function expandIpv6(ip: string): number[] | null {
  const zoneIdx = ip.indexOf('%');
  const clean = zoneIdx === -1 ? ip : ip.slice(0, zoneIdx);

  const halves = clean.split('::');
  if (halves.length > 2) return null;

  const parseGroups = (segment: string): number[] | null => {
    if (!segment) return [];
    const tokens = segment.split(':');
    const out: number[] = [];
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i] ?? '';
      if (tok.includes('.')) {
        if (i !== tokens.length - 1) return null;
        const octets = parseIpv4Octets(tok);
        if (!octets) return null;
        out.push(((octets[0] ?? 0) << 8) | (octets[1] ?? 0));
        out.push(((octets[2] ?? 0) << 8) | (octets[3] ?? 0));
      } else {
        if (!/^[0-9a-fA-F]{1,4}$/.test(tok)) return null;
        out.push(Number.parseInt(tok, 16));
      }
    }
    return out;
  };

  if (halves.length === 1) {
    const groups = parseGroups(halves[0] ?? '');
    return groups && groups.length === 8 ? groups : null;
  }

  const left = parseGroups(halves[0] ?? '');
  const right = parseGroups(halves[1] ?? '');
  if (!left || !right) return null;
  const missing = 8 - left.length - right.length;
  if (missing < 1) return null;
  return [...left, ...new Array<number>(missing).fill(0), ...right];
}

/**
 * Pure SSRF address guard. Fails closed (returns true) for malformed addresses.
 */
export function isBlockedAddress(rawIp: string): boolean {
  const trimmed = rawIp.trim();
  const ip = trimmed.startsWith('[') && trimmed.endsWith(']') ? trimmed.slice(1, -1) : trimmed;
  if (!ip) return true;

  const v4 = parseIpv4Octets(ip);
  if (v4) {
    return isBlockedIpv4Octets(v4);
  }

  if (net.isIPv6(ip)) {
    const groups = expandIpv6(ip);
    if (!groups) return true;

    const allZero = groups.every((g) => g === 0);
    // :: (unspecified)
    if (allZero) return true;

    const firstSevenZero = groups.slice(0, 7).every((g) => g === 0);
    const last = groups[7] ?? 0;
    // ::1 (loopback)
    if (firstSevenZero && last === 1) return true;

    const firstFiveZero = groups.slice(0, 5).every((g) => g === 0);
    // ::ffff:0:0/96 (IPv4-mapped IPv6)
    if (firstFiveZero && groups[5] === 0xffff) {
      const hi = groups[6] ?? 0;
      const lo = groups[7] ?? 0;
      return isBlockedIpv4Octets([(hi >> 8) & 0xff, hi & 0xff, (lo >> 8) & 0xff, lo & 0xff]);
    }

    // ::a.b.c.d (deprecated IPv4-compatible IPv6)
    if (groups.slice(0, 6).every((g) => g === 0)) {
      const hi = groups[6] ?? 0;
      const lo = groups[7] ?? 0;
      return isBlockedIpv4Octets([(hi >> 8) & 0xff, hi & 0xff, (lo >> 8) & 0xff, lo & 0xff]);
    }

    const first = groups[0] ?? 0;
    // fc00::/7 (unique local / private)
    if ((first & 0xfe00) === 0xfc00) return true;
    // fe80::/10 (link-local)
    if ((first & 0xffc0) === 0xfe80) return true;
    // ff00::/8 (multicast)
    if ((first & 0xff00) === 0xff00) return true;

    return false;
  }

  return true;
}

function normalizeHostname(raw: string): string {
  const unbracketed = raw.startsWith('[') && raw.endsWith(']') ? raw.slice(1, -1) : raw;
  return unbracketed.replace(/\.+$/, '').toLowerCase();
}

function isBlockedHostname(hostname: string): boolean {
  if (!hostname) return true;
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    return true;
  }
  return false;
}

export function validateFetchUrl(rawUrl: string): URL | null {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return null;
  }

  if (parsed.username || parsed.password) {
    return null;
  }

  const defaultPort = parsed.protocol === 'https:' ? '443' : '80';
  if (parsed.port && parsed.port !== defaultPort) {
    return null;
  }

  const hostname = normalizeHostname(parsed.hostname);
  if (isBlockedHostname(hostname)) {
    return null;
  }

  if (net.isIP(hostname) !== 0 && isBlockedAddress(hostname)) {
    return null;
  }

  return parsed;
}

function normalizeContentType(headerVal: string | string[] | undefined): string {
  const raw = Array.isArray(headerVal) ? headerVal[0] || '' : headerVal || '';
  return (raw.split(';')[0] ?? '').trim().toLowerCase();
}

function getHeaderString(
  headers: Record<string, string | string[] | undefined>,
  name: string
): string | undefined {
  const lower = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === lower) {
      return Array.isArray(v) ? v[0] : v;
    }
  }
  return undefined;
}

async function defaultResolveHost(hostname: string): Promise<ResolvedAddress[]> {
  const clean = normalizeHostname(hostname);
  const ipVersion = net.isIP(clean);
  if (ipVersion === 4 || ipVersion === 6) {
    return [{ address: clean, family: ipVersion }];
  }

  const records = await dns.lookup(clean, { all: true, verbatim: true });
  return records.map((r) => ({
    address: r.address,
    family: r.family === 6 ? 6 : 4,
  }));
}

/**
 * Connects directly to the pre-validated IP address to prevent DNS rebinding,
 * preserving the Host header and TLS SNI / certificate hostname verification.
 */
function defaultTransport(req: TransportRequest): Promise<TransportResponse> {
  return new Promise((resolve, reject) => {
    if (req.signal.aborted) {
      reject(new TransportError('timeout', 'Request aborted before start'));
      return;
    }

    const isHttps = req.url.protocol === 'https:';
    const originalHostname = normalizeHostname(req.url.hostname);
    const port = isHttps ? 443 : 80;
    const path = `${req.url.pathname}${req.url.search}`;
    const lib = isHttps ? https : http;

    let settled = false;
    const finishError = (err: TransportError) => {
      if (settled) return;
      settled = true;
      reject(err);
    };

    const finishOk = (resp: TransportResponse) => {
      if (settled) return;
      settled = true;
      resolve(resp);
    };

    const requestOptions: https.RequestOptions = {
      hostname: req.address.address,
      family: req.address.family,
      port,
      path,
      method: 'GET',
      headers: req.headers,
      // Guard against any runtime attempting a fresh lookup.
      lookup: (_host, _opts, cb) => {
        cb(null, [{ address: req.address.address, family: req.address.family }] as unknown as string, req.address.family);
      },
    };

    if (isHttps) {
      requestOptions.servername = originalHostname;
      requestOptions.checkServerIdentity = (_host, cert) =>
        tls.checkServerIdentity(originalHostname, cert);
    }

    const clientReq = lib.request(requestOptions, (res) => {
      const statusCode = res.statusCode ?? 0;
      const chunks: Buffer[] = [];
      let totalBytes = 0;

      // For redirects we don't need to buffer the body.
      if (REDIRECT_STATUSES.has(statusCode)) {
        res.resume();
        finishOk({
          statusCode,
          headers: res.headers,
          body: Buffer.alloc(0),
        });
        return;
      }

      res.on('data', (chunk: Buffer) => {
        totalBytes += chunk.length;
        if (totalBytes > req.maxBytes) {
          clientReq.destroy();
          res.destroy();
          finishError(new TransportError('too_large', 'Response exceeded maximum byte limit'));
          return;
        }
        chunks.push(chunk);
      });

      res.on('end', () => {
        finishOk({
          statusCode,
          headers: res.headers,
          body: Buffer.concat(chunks),
        });
      });

      res.on('error', (err) => {
        if (req.signal.aborted) {
          finishError(new TransportError('timeout', 'Request timed out'));
          return;
        }
        finishError(new TransportError('network_error', err.message));
      });
    });

    const onAbort = () => {
      clientReq.destroy();
      finishError(new TransportError('timeout', 'Request timed out'));
    };
    req.signal.addEventListener('abort', onAbort, { once: true });

    clientReq.on('close', () => {
      req.signal.removeEventListener('abort', onAbort);
    });

    clientReq.on('error', (err) => {
      if (req.signal.aborted) {
        finishError(new TransportError('timeout', 'Request timed out'));
        return;
      }
      finishError(new TransportError('network_error', err.message));
    });

    clientReq.end();
  });
}

class Semaphore {
  private active = 0;
  private readonly waiters: (() => void)[] = [];

  constructor(private readonly maxConcurrent: number) {}

  async acquire(remainingMs: number): Promise<boolean> {
    if (this.active < this.maxConcurrent) {
      this.active += 1;
      return true;
    }
    if (remainingMs <= 0) {
      return false;
    }

    return new Promise<boolean>((resolve) => {
      let done = false;
      const grant = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        this.active += 1;
        resolve(true);
      };

      const timer = setTimeout(() => {
        if (done) return;
        done = true;
        const idx = this.waiters.indexOf(grant);
        if (idx !== -1) this.waiters.splice(idx, 1);
        resolve(false);
      }, remainingMs);

      this.waiters.push(grant);
    });
  }

  release(): void {
    this.active = Math.max(0, this.active - 1);
    const next = this.waiters.shift();
    if (next) next();
  }
}

const defaultSemaphore = new Semaphore(DEFAULT_MAX_CONCURRENT);
const semaphoresByLimit = new Map<number, Semaphore>([
  [DEFAULT_MAX_CONCURRENT, defaultSemaphore],
]);

function getSemaphore(limit: number): Semaphore {
  let sem = semaphoresByLimit.get(limit);
  if (!sem) {
    sem = new Semaphore(limit);
    semaphoresByLimit.set(limit, sem);
  }
  return sem;
}

function safeHost(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname;
  } catch {
    return 'invalid-url';
  }
}

function logFetchFailure(host: string, reason: SafeFetchFailureReason): void {
  logger.warn('URL fetch rejected or failed', { host, reason });
}

export async function safeFetch(
  rawUrl: string,
  deps: SafeFetchDeps = {}
): Promise<SafeFetchResult> {
  const resolveHost = deps.resolveHost ?? defaultResolveHost;
  const transport = deps.transport ?? defaultTransport;
  const now = deps.now ?? Date.now;
  const timeoutMs = deps.timeoutMs ?? DEFAULT_FETCH_TIMEOUT_MS;
  const maxBytes = deps.maxBytes ?? MAX_FETCH_BYTES;
  const maxRedirects = deps.maxRedirects ?? DEFAULT_MAX_REDIRECTS;
  const maxConcurrent = deps.maxConcurrent ?? DEFAULT_MAX_CONCURRENT;

  const deadline = now() + timeoutMs;
  const initialHost = safeHost(rawUrl);

  const initialParsed = validateFetchUrl(rawUrl);
  if (!initialParsed) {
    logFetchFailure(initialHost, 'blocked_url');
    return { ok: false, reason: 'blocked_url' };
  }

  const semaphore = deps.maxConcurrent !== undefined ? getSemaphore(maxConcurrent) : defaultSemaphore;
  const acquired = await semaphore.acquire(deadline - now());
  if (!acquired) {
    logFetchFailure(initialParsed.hostname, 'timeout');
    return { ok: false, reason: 'timeout' };
  }

  const controller = new AbortController();
  const remainingAtStart = Math.max(0, deadline - now());
  const timer = setTimeout(() => controller.abort(), remainingAtStart);

  try {
    let currentUrl = initialParsed;

    for (let hop = 0; hop <= maxRedirects; hop++) {
      if (now() >= deadline || controller.signal.aborted) {
        logFetchFailure(currentUrl.hostname, 'timeout');
        return { ok: false, reason: 'timeout' };
      }

      const validatedUrl = hop === 0 ? currentUrl : validateFetchUrl(currentUrl.href);
      if (!validatedUrl) {
        logFetchFailure(currentUrl.hostname, 'blocked_url');
        return { ok: false, reason: 'blocked_url' };
      }

      const hostname = normalizeHostname(validatedUrl.hostname);
      let addresses: ResolvedAddress[];
      try {
        addresses = await resolveHost(hostname);
      } catch {
        logFetchFailure(hostname, 'dns_failed');
        return { ok: false, reason: 'dns_failed' };
      }

      if (!Array.isArray(addresses) || addresses.length === 0) {
        logFetchFailure(hostname, 'dns_failed');
        return { ok: false, reason: 'dns_failed' };
      }

      if (addresses.some((addr) => isBlockedAddress(addr.address))) {
        logFetchFailure(hostname, 'blocked_address');
        return { ok: false, reason: 'blocked_address' };
      }

      const pinnedAddress = addresses[0];
      if (!pinnedAddress) {
        logFetchFailure(hostname, 'dns_failed');
        return { ok: false, reason: 'dns_failed' };
      }

      let response: TransportResponse;
      try {
        response = await transport({
          url: validatedUrl,
          address: pinnedAddress,
          headers: {
            Host: validatedUrl.host,
            'User-Agent': USER_AGENT,
            Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.1',
            'Accept-Encoding': 'identity',
          },
          signal: controller.signal,
          maxBytes,
        });
      } catch (err: unknown) {
        if (controller.signal.aborted) {
          logFetchFailure(hostname, 'timeout');
          return { ok: false, reason: 'timeout' };
        }
        if (err instanceof TransportError) {
          logFetchFailure(hostname, err.reason);
          return { ok: false, reason: err.reason };
        }
        logFetchFailure(hostname, 'network_error');
        return { ok: false, reason: 'network_error' };
      }

      if (REDIRECT_STATUSES.has(response.statusCode)) {
        if (hop === maxRedirects) {
          logFetchFailure(hostname, 'too_many_redirects');
          return { ok: false, reason: 'too_many_redirects' };
        }

        const location = getHeaderString(response.headers, 'location');
        if (!location) {
          logFetchFailure(hostname, `http_${response.statusCode}`);
          return { ok: false, reason: `http_${response.statusCode}` };
        }

        let nextUrl: URL;
        try {
          nextUrl = new URL(location, validatedUrl.href);
        } catch {
          logFetchFailure(hostname, 'blocked_url');
          return { ok: false, reason: 'blocked_url' };
        }

        if (!validateFetchUrl(nextUrl.href)) {
          logFetchFailure(nextUrl.hostname || hostname, 'blocked_url');
          return { ok: false, reason: 'blocked_url' };
        }

        currentUrl = nextUrl;
        continue;
      }

      if (response.statusCode < 200 || response.statusCode >= 300) {
        const reason: SafeFetchFailureReason = `http_${response.statusCode}`;
        logFetchFailure(hostname, reason);
        return { ok: false, reason };
      }

      if (response.body.length > maxBytes) {
        logFetchFailure(hostname, 'too_large');
        return { ok: false, reason: 'too_large' };
      }

      const contentType = normalizeContentType(getHeaderString(response.headers, 'content-type'));
      if (!ALLOWED_CONTENT_TYPES.has(contentType)) {
        logFetchFailure(hostname, 'unsupported_type');
        return { ok: false, reason: 'unsupported_type' };
      }

      return {
        ok: true,
        finalUrl: validatedUrl.href,
        contentType,
        html: response.body.toString('utf8'),
      };
    }

    logFetchFailure(currentUrl.hostname, 'too_many_redirects');
    return { ok: false, reason: 'too_many_redirects' };
  } finally {
    clearTimeout(timer);
    semaphore.release();
  }
}
