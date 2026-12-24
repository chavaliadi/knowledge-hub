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
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/75 backdrop-blur-md animate-in fade-in duration-200">
      <div className="glass-card w-full max-w-md p-6 border border-amber-500/30 bg-brand-dark/95 shadow-xl shadow-amber-500/5 animate-in zoom-in-95 duration-200">
        <div className="flex items-center gap-3 text-amber-400 mb-4">
          <AlertTriangle size={24} className="animate-pulse" />
          <h3 className="text-lg font-bold text-brand-textMain leading-tight">Similar Save Found!</h3>
        </div>

        <p className="text-sm text-brand-textMuted leading-relaxed mb-4">
          We found a highly similar entry in your library:
        </p>

        <div className="p-3.5 rounded-xl bg-brand-card/40 border border-brand-border/40 mb-5 flex items-start gap-3">
          <div className="p-1 rounded-lg bg-brand-dark border border-brand-border/30">
            <FileText size={14} className="text-brand-accentLight" />
          </div>
          <div className="min-w-0 flex-1">
            <span className="text-xs font-bold text-brand-textMain block truncate">
              {duplicate.title}
            </span>
            {duplicate.similarity !== undefined && (
              <span className="text-[10px] font-bold text-purple-400 block mt-0.5 uppercase tracking-wider">
                {Math.round(duplicate.similarity * 100)}% Similarity Match
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onGoBack}
            className="px-3.5 py-1.5 border border-brand-border text-xs text-brand-textMuted hover:text-brand-textMain hover:bg-brand-card rounded-lg font-semibold transition-all select-none"
          >
            Go Back
          </button>
          {onOpenExisting && (
            <button
              type="button"
              onClick={() => onOpenExisting(duplicate)}
              className="px-3.5 py-1.5 bg-brand-accent/20 hover:bg-brand-accent/30 border border-brand-accent/35 text-brand-accentLight text-xs font-semibold rounded-lg transition-all select-none"
            >
              Open Existing
            </button>
          )}
          <button
            type="button"
            onClick={onCreateAnyway}
            className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold rounded-lg shadow-lg shadow-indigo-600/10 transition-all select-none"
          >
            Create Anyway
          </button>
        </div>
      </div>
    </div>
  );
}
