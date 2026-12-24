import { describe, expect, test } from 'bun:test';
import { formatEntryMarkdown } from './entryMarkdown';
import type { Entry } from './types';

const baseEntry: Entry = {
  id: 'e1',
  user_id: 'u1',
  title: 'Fix: "auth" bug # 2',
  content: 'Body text',
  type: 'bookmark',
  url: 'https://example.com/docs',
  is_favorite: false,
  tags: [{ id: 't1', name: 'security' }],
  collection_id: null,
  collection_name: null,
  is_pinned: false,
  attachments: [],
  summary: null,
  ai_tags: null,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
};

describe('formatEntryMarkdown', () => {
  test('escapes frontmatter and includes safe https URL line', () => {
    const md = formatEntryMarkdown(baseEntry);
    expect(md).toContain('title: "Fix: \\"auth\\" bug # 2"');
    expect(md).toContain('**URL**: [https://example.com/docs](https://example.com/docs)');
  });

  test('omits URL line for unsafe or invalid URLs', () => {
    for (const badUrl of ['javascript:alert(1)', 'data:text/html,<script>', 'file:///etc/passwd', null]) {
      const md = formatEntryMarkdown({ ...baseEntry, url: badUrl });
      expect(md).not.toContain('**URL**:');
      expect(md).not.toContain('javascript:');
      expect(md).not.toContain('data:text/html');
    }
  });
});
