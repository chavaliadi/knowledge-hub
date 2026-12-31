import { AlertTriangle, FileText } from 'lucide-react';
import type { Entry } from '../../lib/types';

interface DuplicateWarningModalProps {
  duplicate: Entry;
  onGoBack: () => void;
  onOpenExisting?: (entry: Entry) => void;
  onCreateAnyway: () => void;
}

export default function DuplicateWarningModal({
  duplicate,
  onGoBack,
  onOpenExisting,
  onCreateAnyway,
}: DuplicateWarningModalProps) {
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 p-4">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="duplicate-warning-title"
        className="panel w-full max-w-md border-accent/40 bg-surface p-6 shadow-float"
      >
        <div className="mb-3 flex items-center gap-2.5 text-accent-text">
          <AlertTriangle size={20} strokeWidth={1.5} className="shrink-0" />
          <h3 id="duplicate-warning-title" className="text-base font-medium text-ink">
            Similar entry found
          </h3>
        </div>

        <p className="mb-4 text-sm leading-relaxed text-ink-secondary">
          Your library already contains an entry with similar content:
        </p>

        <div className="mb-5 flex items-start gap-3 rounded-lg border border-line bg-code p-3">
          <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-line bg-surface text-accent-text">
            <FileText size={14} strokeWidth={1.5} />
          </div>
          <div className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium text-ink">
              {duplicate.title}
            </span>
            {duplicate.similarity !== undefined && (
              <span className="mt-0.5 block font-mono text-xs tabular-nums text-ink-muted">
                {Math.round(duplicate.similarity * 100)}% similarity
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={onGoBack}
            className="btn-secondary min-h-[36px] text-xs"
          >
            Go back
          </button>
          {onOpenExisting && (
            <button
              type="button"
              onClick={() => onOpenExisting(duplicate)}
              className="inline-flex min-h-[36px] items-center justify-center rounded-lg border border-accent/40 bg-accent-soft px-3 py-1.5 text-xs font-medium text-accent-text transition-colors duration-150 ease-ui hover:border-accent/60"
            >
              Open existing
            </button>
          )}
          <button
            type="button"
            onClick={onCreateAnyway}
            className="btn-primary min-h-[36px] px-3 py-1.5 text-xs"
          >
            Create anyway
          </button>
        </div>
      </div>
    </div>
  );
}
