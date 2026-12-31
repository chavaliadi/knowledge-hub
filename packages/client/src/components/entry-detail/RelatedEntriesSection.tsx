import { Link2, Loader2 } from 'lucide-react';
import { entryTypeConfig } from './entryTypeConfig';
import type { Entry } from '../../lib/types';

interface RelatedEntriesSectionProps {
  loading: boolean;
  entries: Entry[];
  onViewRelated?: (entry: Entry) => void;
}

export default function RelatedEntriesSection({
  loading,
  entries,
  onViewRelated,
}: RelatedEntriesSectionProps) {
  if (!loading && entries.length === 0) return null;

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Link2 size={14} strokeWidth={1.5} className="text-ink-muted" />
        <span className="text-xs font-medium text-ink-muted">Related entries</span>
        <div className="h-px flex-1 bg-line" />
      </div>

      {loading ? (
        <div className="flex items-center gap-2 py-2 text-xs text-ink-muted">
          <Loader2 size={14} strokeWidth={1.5} className="animate-spin" />
          <span>Finding related entries...</span>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {entries.map((related) => {
            const relatedCfg = entryTypeConfig[related.type];
            return (
              <button
                key={related.id}
                type="button"
                onClick={() => onViewRelated?.(related)}
                className="group flex items-start gap-3 rounded-lg border border-line bg-code p-3 text-left transition-colors duration-150 ease-ui hover:border-line-strong hover:bg-raised"
              >
                <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-line bg-surface">
                  {relatedCfg.icon(14)}
                </div>
                <div className="min-w-0 flex-1">
                  <span
                    className="block truncate text-sm font-medium text-ink transition-colors duration-150 ease-ui group-hover:text-accent-text"
                    title={related.title}
                  >
                    {related.title}
                  </span>
                  <div className="mt-0.5 flex items-center gap-1.5 font-mono text-xs tabular-nums text-ink-muted">
                    <span>{relatedCfg.label}</span>
                    {related.similarity !== undefined && (
                      <span>· {Math.round(related.similarity * 100)}%</span>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
