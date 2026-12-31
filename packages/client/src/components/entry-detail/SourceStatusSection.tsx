import { useState } from 'react';
import { RefreshCw, AlertCircle, CheckCircle2, Info, ChevronDown, ChevronRight } from 'lucide-react';
import type { Entry } from '../../lib/types';
import { formatRelativeFetchTime, formatSourceErrorReason } from '../../lib/sourceStatus';

const PREVIEW_CHAR_LIMIT = 5000;

interface SourceStatusSectionProps {
  entry: Entry;
  refetching: boolean;
  refetchFeedback: string | null;
  refetchError: string | null;
  onRefetch: () => void;
}

export default function SourceStatusSection({
  entry,
  refetching,
  refetchFeedback,
  refetchError,
  onRefetch,
}: SourceStatusSectionProps) {
  const [expanded, setExpanded] = useState(false);
  const [showAllText, setShowAllText] = useState(false);

  const hasUrl = Boolean(entry.url && entry.url.trim());
  const shouldRender =
    hasUrl && (Boolean(entry.source_status) || entry.type === 'bookmark' || entry.type === 'resource');

  if (!shouldRender) return null;

  const statusLine = (() => {
    if (entry.source_status === 'ok') {
      return {
        icon: <CheckCircle2 size={14} strokeWidth={1.5} className="shrink-0 text-success" />,
        text: `Page text saved, fetched ${formatRelativeFetchTime(entry.source_fetched_at)}`,
      };
    }
    if (entry.source_status === 'partial') {
      return {
        icon: <Info size={14} strokeWidth={1.5} className="shrink-0 text-accent-text" />,
        text: 'Only the page title and description were available',
      };
    }
    if (entry.source_status === 'failed') {
      return {
        icon: <AlertCircle size={14} strokeWidth={1.5} className="shrink-0 text-danger" />,
        text: `Couldn't fetch this page (${formatSourceErrorReason(entry.source_error)})`,
      };
    }
    return {
      icon: <Info size={14} strokeWidth={1.5} className="shrink-0 text-ink-muted" />,
      text: 'Page text has not been fetched yet',
    };
  })();

  const sourceText = entry.source_content || '';
  const hasLongText = sourceText.length > PREVIEW_CHAR_LIMIT;
  const visibleText = showAllText || !hasLongText ? sourceText : sourceText.slice(0, PREVIEW_CHAR_LIMIT);

  return (
    <div className="space-y-3 rounded-lg border border-line bg-code p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-start gap-2 text-xs text-ink-secondary">
          <span className="mt-0.5">{statusLine.icon}</span>
          <div className="min-w-0 space-y-0.5">
            <p>{statusLine.text}</p>
            {entry.source_truncated && (
              <p className="text-ink-muted">Only the first part of this long page is indexed</p>
            )}
            {refetchFeedback && (
              <p className="font-medium text-accent-text">{refetchFeedback}</p>
            )}
            {refetchError && (
              <p role="alert" className="text-danger">{refetchError}</p>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={onRefetch}
          disabled={refetching}
          className="btn-secondary min-h-[32px] shrink-0 px-2.5 py-1 text-xs"
        >
          <RefreshCw size={12} strokeWidth={1.5} className={refetching ? 'animate-spin' : ''} />
          <span>{refetching ? 'Fetching...' : 'Re-fetch'}</span>
        </button>
      </div>

      {sourceText && (
        <div className="border-t border-line pt-2.5">
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            aria-expanded={expanded}
            className="flex items-center gap-1.5 text-xs font-medium text-ink-secondary transition-colors duration-150 ease-ui hover:text-ink"
          >
            {expanded ? (
              <ChevronDown size={14} strokeWidth={1.5} />
            ) : (
              <ChevronRight size={14} strokeWidth={1.5} />
            )}
            <span>Fetched page text</span>
          </button>

          {expanded && (
            <div className="mt-2.5 space-y-2">
              <div className="max-h-72 overflow-y-auto whitespace-pre-wrap rounded-md border border-line bg-surface p-3 font-sans text-xs leading-relaxed text-ink-secondary">
                {visibleText}
              </div>
              {hasLongText && (
                <button
                  type="button"
                  onClick={() => setShowAllText((prev) => !prev)}
                  className="text-xs font-medium text-accent-text hover:underline"
                >
                  {showAllText ? 'Show less' : `Show more (${sourceText.length.toLocaleString()} chars total)`}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
