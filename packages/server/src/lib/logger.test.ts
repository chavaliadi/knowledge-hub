import { describe, expect, test } from 'bun:test';
import { logger, redact } from './logger';

describe('logger and redact helper', () => {
  test('redacts sensitive keys in nested objects and arrays', () => {
    const input = {
      ok: true,
      Authorization: 'Bearer super-secret-jwt',
      nested: {
        apiKey: 'gm-12345',
        groq_api_key: 'gsk-999',
        clientSecret: 'shh',
        accessToken: 'tok',
      },
      items: [
        { token: 'abc', note: 'hello' },
        'Bearer inline-token-value',
      ],
    };

    const result = redact(input) as any;
    expect(result.ok).toBe(true);
    expect(result.Authorization).toBe('[REDACTED]');
    expect(result.nested.apiKey).toBe('[REDACTED]');
    expect(result.nested.groq_api_key).toBe('[REDACTED]');
    expect(result.nested.clientSecret).toBe('[REDACTED]');
    expect(result.nested.accessToken).toBe('[REDACTED]');
    expect(result.items[0].token).toBe('[REDACTED]');
    expect(result.items[0].note).toBe('hello');
    expect(result.items[1]).toBe('Bearer [REDACTED]');
  });

  test('truncates long strings and handles circular references', () => {
    const longStr = 'a'.repeat(300);
    const out = redact(longStr) as string;
    expect(out.length).toBeLessThan(longStr.length);
    expect(out).toContain('[truncated 100 chars]');

    const obj: any = { name: 'node' };
    obj.self = obj;
    expect(redact(obj)).toEqual({ name: 'node', self: '[Circular]' });
  });

  test('formats Error with stack only when debug stack inclusion is enabled', () => {
    const err = new Error('boom');
    const infoShape = redact(err, { includeStack: false }) as any;
    expect(infoShape.name).toBe('Error');
    expect(infoShape.message).toBe('boom');
    expect(infoShape.stack).toBeUndefined();

    const debugShape = redact(err, { includeStack: true }) as any;
    expect(debugShape.message).toBe('boom');
    expect(typeof debugShape.stack).toBe('string');
  });

  test('debug emits only when LOG_LEVEL=debug and lines include ISO timestamp and level', () => {
    const originalLog = console.log;
    const originalLevel = process.env.LOG_LEVEL;
    const lines: string[] = [];
    console.log = (msg: string) => lines.push(String(msg));

    try {
      delete process.env.LOG_LEVEL;
      logger.debug('hidden message');
      expect(lines.length).toBe(0);

      logger.info('server started', { port: 3000, apiKey: 'secret-val' });
      expect(lines.length).toBe(1);
      expect(lines[0]).toMatch(/^\d{4}-\d{2}-\d{2}T.* INFO server started /);
      expect(lines[0]).not.toContain('secret-val');
      expect(lines[0]).toContain('[REDACTED]');

      process.env.LOG_LEVEL = 'debug';
      logger.debug('visible message');
      expect(lines.length).toBe(2);
      expect(lines[1]).toContain(' DEBUG visible message');
    } finally {
      console.log = originalLog;
      if (originalLevel === undefined) delete process.env.LOG_LEVEL;
      else process.env.LOG_LEVEL = originalLevel;
    }
  });
});
