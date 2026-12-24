import { safeUrl } from './safeUrl';
import { yamlEscape } from './yaml';
import type { Entry } from './types';

export function formatEntryMarkdown(entry: Entry): string {
  const tagsList = entry.tags.map((t) => yamlEscape(t.name)).join(', ');
  const aiTagsList = entry.ai_tags?.map((t) => yamlEscape(t)).join(', ') || '';
  const fileAttachments =
    entry.attachments
      ?.map(
        (att) =>
          `- [${att.file_name}](path: ${att.file_path}) (${(att.file_size / 1024 / 1024).toFixed(2)} MB)`
      )
      .join('\n') || 'None';

  const validUrl = safeUrl(entry.url);

  return `---
title: ${yamlEscape(entry.title)}
type: ${yamlEscape(entry.type)}
collection: ${yamlEscape(entry.collection_name || 'None')}
tags: [${tagsList}]
ai_tags: [${aiTagsList}]
created_at: ${yamlEscape(entry.created_at)}
updated_at: ${yamlEscape(entry.updated_at)}
---

# ${entry.title}

${entry.content || ''}

${validUrl ? `**URL**: [${validUrl}](${validUrl})` : ''}

${entry.summary ? `## AI Summary\n*${entry.summary}*\n` : ''}

## Attachments
${fileAttachments}
`;
}
