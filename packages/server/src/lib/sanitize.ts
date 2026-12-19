/**
 * Sanitizes a user search term before interpolating it into a PostgREST `.or(...)` filter.
 *
 * Strips characters that carry structural meaning in PostgREST filter syntax
 * (commas, parentheses, quotes, asterisks, backslashes) and boundary dots,
 * then escapes SQL LIKE/ILIKE wildcards (`%` and `_`) so user input is matched
 * literally and cannot inject extra filter clauses or match-all wildcards.
 */
export function sanitizePostgrestLikeTerm(raw: string): string {
  const cleaned = raw
    .replace(/[(),*"\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+|\.+$/g, '')
    .trim();

  if (!cleaned) {
    return '';
  }

  return cleaned.replace(/[%_]/g, '\\$&');
}

/**
 * Builds the PostgREST `.or(...)` filter expression for searching entries by
 * title, content, or url. Returns null if the input contains nothing searchable
 * after sanitization.
 */
export function buildEntriesSearchOrFilter(raw: string): string | null {
  const term = sanitizePostgrestLikeTerm(raw);
  if (!term) {
    return null;
  }
  const pattern = `%${term}%`;
  return `title.ilike.${pattern},content.ilike.${pattern},url.ilike.${pattern}`;
}

/**
 * Escapes SQL LIKE/ILIKE wildcards (`\` first, then `%` and `_`) for standalone
 * `.ilike(column, pattern)` calls (which are already parameterized by PostgREST).
 */
export function escapeLikeWildcards(raw: string): string {
  return raw.trim().replace(/\\/g, '\\\\').replace(/[%_]/g, '\\$&');
}
