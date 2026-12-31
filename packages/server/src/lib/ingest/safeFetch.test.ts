import { describe, expect, test } from 'bun:test';
import {
  isBlockedAddress,
  safeFetch,
  TransportError,
  USER_AGENT,
  type ResolvedAddress,
  type TransportRequest,
  type TransportResponse,
} from './safeFetch';

const PUBLIC_ADDR: ResolvedAddress[] = [{ address: '93.184.216.34', family: 4 }];
const PRIVATE_ADDR: ResolvedAddress[] = [{ address: '10.0.0.5', family: 4 }];

function okHtmlResponse(html = '<html><body>Hello</body></html>'): TransportResponse {
  return {
    statusCode: 200,
    headers: { 'content-type': 'text/html; charset=utf-8' },
    body: Buffer.from(html, 'utf8'),
  };
}

describe('isBlockedAddress', () => {
  const cases: { ip: string; blocked: boolean; label: string }[] = [
    // IPv4 blocked ranges
    { ip: '127.0.0.1', blocked: true, label: 'IPv4 loopback' },
    { ip: '127.255.255.254', blocked: true, label: 'IPv4 loopback upper' },
    { ip: '10.0.0.1', blocked: true, label: 'RFC1918 10/8 start' },
    { ip: '10.255.255.255', blocked: true, label: 'RFC1918 10/8 end' },
    { ip: '172.16.0.1', blocked: true, label: 'RFC1918 172.16/12 start' },
    { ip: '172.31.255.254', blocked: true, label: 'RFC1918 172.16/12 end' },
    { ip: '192.168.0.1', blocked: true, label: 'RFC1918 192.168/16' },
    { ip: '169.254.169.254', blocked: true, label: 'AWS/GCP cloud metadata' },
    { ip: '169.254.1.1', blocked: true, label: 'IPv4 link-local' },
    { ip: '100.64.0.1', blocked: true, label: 'CGNAT start' },
    { ip: '100.127.255.255', blocked: true, label: 'CGNAT end' },
    { ip: '0.0.0.0', blocked: true, label: 'IPv4 unspecified' },
    { ip: '0.1.2.3', blocked: true, label: 'IPv4 current network' },
    { ip: '224.0.0.1', blocked: true, label: 'IPv4 multicast' },
    { ip: '240.0.0.1', blocked: true, label: 'IPv4 reserved' },
    { ip: '255.255.255.255', blocked: true, label: 'IPv4 broadcast' },
    // IPv4 allowed
    { ip: '93.184.216.34', blocked: false, label: 'public IPv4 (example.com)' },
    { ip: '1.1.1.1', blocked: false, label: 'public IPv4 (1.1.1.1)' },
    { ip: '172.15.255.255', blocked: false, label: 'just below 172.16/12' },
    { ip: '172.32.0.1', blocked: false, label: 'just above 172.31/12' },
    { ip: '100.63.255.255', blocked: false, label: 'just below CGNAT' },
    { ip: '100.128.0.1', blocked: false, label: 'just above CGNAT' },
    // IPv6 blocked
    { ip: '::1', blocked: true, label: 'IPv6 loopback' },
    { ip: '::', blocked: true, label: 'IPv6 unspecified' },
    { ip: 'fc00::1', blocked: true, label: 'IPv6 ULA fc00' },
    { ip: 'fd12:3456::1', blocked: true, label: 'IPv6 ULA fd' },
    { ip: 'fe80::1', blocked: true, label: 'IPv6 link-local' },
    { ip: 'ff02::1', blocked: true, label: 'IPv6 multicast' },
    // IPv4-mapped IPv6
    { ip: '::ffff:127.0.0.1', blocked: true, label: 'IPv4-mapped loopback dotted' },
    { ip: '::ffff:7f00:1', blocked: true, label: 'IPv4-mapped loopback hex' },
    { ip: '::ffff:169.254.169.254', blocked: true, label: 'IPv4-mapped metadata dotted' },
    { ip: '::ffff:a9fe:a9fe', blocked: true, label: 'IPv4-mapped metadata hex' },
    { ip: '::ffff:10.0.0.1', blocked: true, label: 'IPv4-mapped private' },
    { ip: '::ffff:93.184.216.34', blocked: false, label: 'IPv4-mapped public dotted' },
    // IPv6 allowed
    { ip: '2606:2800:220:1:248:1893:25c8:1946', blocked: false, label: 'public IPv6' },
    // Malformed fails closed
    { ip: 'not-an-ip', blocked: true, label: 'malformed string' },
    { ip: '', blocked: true, label: 'empty string' },
  ];

  for (const c of cases) {
    test(`${c.label} (${c.ip}) -> ${c.blocked}`, () => {
      expect(isBlockedAddress(c.ip)).toBe(c.blocked);
    });
  }
});

describe('safeFetch', () => {
  test('returns html and sets clean request headers on happy path', async () => {
    let seenReq: TransportRequest | null = null;
    const result = await safeFetch('https://example.com/article?utm=1', {
      resolveHost: async () => PUBLIC_ADDR,
      transport: async (req) => {
        seenReq = req;
        return okHtmlResponse('<html><title>Hi</title><body><p>Content</p></body></html>');
      },
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.finalUrl).toBe('https://example.com/article?utm=1');
      expect(result.contentType).toBe('text/html');
      expect(result.html).toContain('Content');
    }
    expect(seenReq).not.toBeNull();
    expect(seenReq!.headers['User-Agent']).toBe(USER_AGENT);
    expect(seenReq!.headers['Accept-Encoding']).toBe('identity');
    expect(seenReq!.headers['Authorization']).toBeUndefined();
    expect(seenReq!.headers['Cookie']).toBeUndefined();
    expect(seenReq!.address.address).toBe('93.184.216.34');
  });

  test('blocks disallowed schemes, credentials, ports, and local hostnames', async () => {
    const blockedUrls = [
      'file:///etc/passwd',
      'ftp://example.com/file',
      'javascript:alert(1)',
      'https://user:pass@example.com/',
      'http://example.com:8080/',
      'https://example.com:8443/',
      'http://localhost/',
      'http://api.localhost/',
      'http://printer.local/',
      'http://metadata.internal/',
      'http://127.0.0.1/',
      'http://169.254.169.254/latest/meta-data/',
      'http://[::1]/',
      'not a url',
    ];

    for (const url of blockedUrls) {
      const res = await safeFetch(url, {
        resolveHost: async () => {
          throw new Error('should not resolve blocked URL');
        },
        transport: async () => {
          throw new Error('should not call transport for blocked URL');
        },
      });
      expect(res).toEqual({ ok: false, reason: 'blocked_url' });
    }
  });

  test('blocks DNS resolution returning any private address', async () => {
    const res = await safeFetch('https://rebind.example/', {
      resolveHost: async () => [...PUBLIC_ADDR, ...PRIVATE_ADDR],
      transport: async () => okHtmlResponse(),
    });
    expect(res).toEqual({ ok: false, reason: 'blocked_address' });
  });

  test('returns dns_failed when DNS throws or returns empty', async () => {
    const resThrow = await safeFetch('https://missing.example/', {
      resolveHost: async () => {
        throw new Error('ENOTFOUND');
      },
      transport: async () => okHtmlResponse(),
    });
    expect(resThrow).toEqual({ ok: false, reason: 'dns_failed' });

    const resEmpty = await safeFetch('https://empty.example/', {
      resolveHost: async () => [],
      transport: async () => okHtmlResponse(),
    });
    expect(resEmpty).toEqual({ ok: false, reason: 'dns_failed' });
  });

  test('follows one safe redirect and returns finalUrl', async () => {
    let calls = 0;
    const res = await safeFetch('https://example.com/old', {
      resolveHost: async () => PUBLIC_ADDR,
      transport: async (req) => {
        calls += 1;
        if (calls === 1) {
          return {
            statusCode: 301,
            headers: { location: '/new' },
            body: Buffer.alloc(0),
          };
        }
        expect(req.url.href).toBe('https://example.com/new');
        return okHtmlResponse('<p>Moved</p>');
      },
    });
    expect(calls).toBe(2);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.finalUrl).toBe('https://example.com/new');
    }
  });

  test('blocks redirect to a private IP', async () => {
    const res = await safeFetch('https://example.com/start', {
      resolveHost: async (host) => (host === 'internal.example' ? PRIVATE_ADDR : PUBLIC_ADDR),
      transport: async () => ({
        statusCode: 302,
        headers: { location: 'http://internal.example/secret' },
        body: Buffer.alloc(0),
      }),
    });
    expect(res).toEqual({ ok: false, reason: 'blocked_address' });
  });

  test('blocks redirect to file: scheme', async () => {
    const res = await safeFetch('https://example.com/start', {
      resolveHost: async () => PUBLIC_ADDR,
      transport: async () => ({
        statusCode: 302,
        headers: { location: 'file:///etc/passwd' },
        body: Buffer.alloc(0),
      }),
    });
    expect(res).toEqual({ ok: false, reason: 'blocked_url' });
  });

  test('stops redirect loops after maxRedirects', async () => {
    const res = await safeFetch('https://example.com/loop', {
      resolveHost: async () => PUBLIC_ADDR,
      transport: async () => ({
        statusCode: 302,
        headers: { location: 'https://example.com/loop' },
        body: Buffer.alloc(0),
      }),
      maxRedirects: 4,
    });
    expect(res).toEqual({ ok: false, reason: 'too_many_redirects' });
  });

  test('rejects bodies larger than 2 MB', async () => {
    const res = await safeFetch('https://example.com/huge', {
      resolveHost: async () => PUBLIC_ADDR,
      transport: async () => {
        throw new TransportError('too_large');
      },
    });
    expect(res).toEqual({ ok: false, reason: 'too_large' });

    const resOversizeBody = await safeFetch('https://example.com/huge2', {
      resolveHost: async () => PUBLIC_ADDR,
      transport: async () => ({
        statusCode: 200,
        headers: { 'content-type': 'text/html' },
        body: Buffer.alloc(2 * 1024 * 1024 + 1, 'a'),
      }),
    });
    expect(resOversizeBody).toEqual({ ok: false, reason: 'too_large' });
  });

  test('times out slow responses', async () => {
    const res = await safeFetch('https://example.com/slow', {
      resolveHost: async () => PUBLIC_ADDR,
      timeoutMs: 30,
      transport: async (req) =>
        new Promise<TransportResponse>((_resolve, reject) => {
          req.signal.addEventListener('abort', () => reject(new TransportError('timeout')));
        }),
    });
    expect(res).toEqual({ ok: false, reason: 'timeout' });
  });

  test('rejects unsupported content types and non-2xx HTTP statuses', async () => {
    const resPdf = await safeFetch('https://example.com/doc.pdf', {
      resolveHost: async () => PUBLIC_ADDR,
      transport: async () => ({
        statusCode: 200,
        headers: { 'content-type': 'application/pdf' },
        body: Buffer.from('%PDF-1.4'),
      }),
    });
    expect(resPdf).toEqual({ ok: false, reason: 'unsupported_type' });

    const res404 = await safeFetch('https://example.com/missing', {
      resolveHost: async () => PUBLIC_ADDR,
      transport: async () => ({
        statusCode: 404,
        headers: { 'content-type': 'text/html' },
        body: Buffer.from('not found'),
      }),
    });
    expect(res404).toEqual({ ok: false, reason: 'http_404' });
  });

  test('enforces concurrency semaphore and times out excess waiters', async () => {
    let releaseAll!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseAll = resolve;
    });

    const slowTransport = async (): Promise<TransportResponse> => {
      await gate;
      return okHtmlResponse('<p>ok</p>');
    };

    const p1 = safeFetch('https://example.com/1', {
      resolveHost: async () => PUBLIC_ADDR,
      transport: slowTransport,
      maxConcurrent: 3,
      timeoutMs: 500,
    });
    const p2 = safeFetch('https://example.com/2', {
      resolveHost: async () => PUBLIC_ADDR,
      transport: slowTransport,
      maxConcurrent: 3,
      timeoutMs: 500,
    });
    const p3 = safeFetch('https://example.com/3', {
      resolveHost: async () => PUBLIC_ADDR,
      transport: slowTransport,
      maxConcurrent: 3,
      timeoutMs: 500,
    });
    const p4 = safeFetch('https://example.com/4', {
      resolveHost: async () => PUBLIC_ADDR,
      transport: slowTransport,
      maxConcurrent: 3,
      timeoutMs: 40,
    });

    const fourth = await p4;
    expect(fourth).toEqual({ ok: false, reason: 'timeout' });

    releaseAll();
    const firstThree = await Promise.all([p1, p2, p3]);
    expect(firstThree.every((r) => r.ok)).toBe(true);
  });
});
