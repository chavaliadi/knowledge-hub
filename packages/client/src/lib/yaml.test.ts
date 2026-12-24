import { describe, expect, test } from 'bun:test';
import { yamlEscape } from './yaml';

describe('yamlEscape', () => {
  test('always returns a valid double-quoted YAML scalar for hostile inputs', () => {
    expect(yamlEscape('Fix: "auth" bug # 2')).toBe('"Fix: \\"auth\\" bug # 2"');
    expect(yamlEscape('Line 1\nLine 2')).toBe('"Line 1\\nLine 2"');
    expect(yamlEscape('Line 1\r\nLine 2')).toBe('"Line 1\\r\\nLine 2"');
    expect(yamlEscape('- leading dash')).toBe('"- leading dash"');
    expect(yamlEscape('🚀 Launch checklist')).toBe('"🚀 Launch checklist"');
    expect(yamlEscape('[array] {object}')).toBe('"[array] {object}"');
    expect(yamlEscape('*alias &anchor !tag %dir @at')).toBe('"*alias &anchor !tag %dir @at"');
    expect(yamlEscape('`backticks` and \\backslash\\')).toBe('"`backticks` and \\\\backslash\\\\"');
    expect(yamlEscape('trailing space   ')).toBe('"trailing space   "');
    expect(yamlEscape('tab\there')).toBe('"tab\\there"');

    // Every result starts and ends with unescaped double quote and contains no raw newlines
    const samples = [
      'Fix: "auth" bug # 2',
      'Line 1\nLine 2',
      '- item',
      '🚀 emoji',
      'a\\b"c\nd',
      'plain',
    ];
    for (const s of samples) {
      const out = yamlEscape(s);
      expect(out.startsWith('"')).toBe(true);
      expect(out.endsWith('"')).toBe(true);
      expect(out.includes('\n')).toBe(false);
      expect(out.includes('\r')).toBe(false);
      // JSON.parse round-trips double-quoted YAML escapes for these characters
      expect(JSON.parse(out)).toBe(s);
    }
  });
});
