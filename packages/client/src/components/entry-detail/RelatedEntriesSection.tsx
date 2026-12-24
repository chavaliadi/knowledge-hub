import { Sparkles, Loader2 } from 'lucide-react';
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
        <Sparkles size={11} className="text-purple-400" />
        <span className="text-[10px] font-bold uppercase tracking-wider text-brand-textMuted">
          Related Saves
        </span>
        <div className="h-px flex-1 bg-brand-border/30" />
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-xs text-brand-textMuted py-2">
          <Loader2 size={12} className="animate-spin" />
          <span>Finding similar saves...</span>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {entries.map((related) => {
            const relatedCfg = entryTypeConfig[related.type];
            return (
              <div
                key={related.id}
                onClick={() => onViewRelated?.(related)}
                className="flex items-start gap-3 p-3 rounded-xl bg-brand-dark/40 border border-brand-border/40 hover:border-brand-accent/40 hover:bg-brand-dark/70 transition-all cursor-pointer group"
              >
                <div className="mt-0.5 p-1 rounded-lg bg-brand-card border border-brand-border/35 group-hover:border-brand-accent/30">
                  {relatedCfg.icon(14)}
                </div>
                <div className="min-w-0 flex-1">
                  <span className="text-xs font-bold text-brand-textMain group-hover:text-brand-accentLight transition-colors block truncate" title={related.title}>
                    {related.title}
                  </span>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <span className="text-[9px] font-semibold text-brand-textMuted/70 uppercase">
                      {relatedCfg.label}
                    </span>
                    {related.similarity !== undefined && (
                      <span className="text-[9px] font-bold text-purple-400">
                        · {Math.round(related.similarity * 100)}% Match
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
