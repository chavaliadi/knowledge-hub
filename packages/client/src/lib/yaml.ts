/**
 * Escapes a string as a double-quoted YAML scalar safe for Markdown frontmatter.
 * Always wraps in double quotes and escapes backslashes, double quotes, and control whitespace.
 */
export function yamlEscape(value: string): string {
  const escaped = value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n')
    .replace(/\t/g, '\\t');
  return `"${escaped}"`;
}
