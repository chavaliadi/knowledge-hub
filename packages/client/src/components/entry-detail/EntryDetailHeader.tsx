import { Star, Edit, Trash2, X, Folder, Download, Sparkles } from 'lucide-react';
import { entryTypeConfig } from './entryTypeConfig';
import type { Entry } from '../../lib/types';

interface EntryDetailHeaderProps {
  entry: Entry;
  onExplainWithAI: () => void;
  onExportMarkdown: () => void;
  onToggleFavorite: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onClose: () => void;
}

export default function EntryDetailHeader({
  entry,
  onExplainWithAI,
  onExportMarkdown,
  onToggleFavorite,
  onEdit,
  onDelete,
  onClose,
}: EntryDetailHeaderProps) {
  const cfg = entryTypeConfig[entry.type];

  return (
    <div className="flex items-start justify-between px-6 py-5 border-b border-brand-border/40">
      <div className="flex items-center gap-3">
        <div className={`p-2.5 rounded-xl ${cfg.bg} border ${cfg.border}`}>
          {cfg.icon(18)}
        </div>
        <div>
          <div className="flex items-center gap-2">
            <span className={`text-xs font-bold uppercase tracking-wider ${cfg.color}`}>
              {cfg.label}
            </span>
            {entry.collection_name && (
              <div className="flex items-center gap-1 bg-brand-border/30 px-1.5 py-0.5 rounded-md text-[9px] font-bold text-brand-textMuted uppercase tracking-wider">
                <Folder size={10} className="text-brand-textMuted/80" />
                <span>{entry.collection_name}</span>
              </div>
            )}
          </div>
          {entry.is_favorite && (
            <div className="flex items-center gap-1 mt-0.5">
              <Star size={10} className="text-amber-400 fill-amber-400" />
              <span className="text-[10px] text-amber-400 font-semibold">Favorited</span>
            </div>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1.5">
        <button
          onClick={onExplainWithAI}
          className="p-2 rounded-xl border border-brand-border/40 text-brand-textMuted hover:text-purple-400 hover:bg-purple-500/10 hover:border-purple-500/20 transition-all flex items-center gap-1.5 shadow-sm"
          title="Explain with AI"
        >
          <Sparkles size={14} className="text-purple-400" />
          <span className="text-xs font-semibold hidden sm:inline">Explain</span>
        </button>
        <button
          onClick={onExportMarkdown}
          className="p-2 rounded-xl border border-brand-border/40 text-brand-textMuted hover:text-emerald-400 hover:bg-emerald-500/10 hover:border-emerald-500/20 transition-all flex items-center gap-1.5 shadow-sm"
          title="Export as Markdown"
        >
          <Download size={14} className="text-emerald-400" />
          <span className="text-xs font-semibold hidden sm:inline">Export</span>
        </button>
        <div className="w-px h-5 bg-brand-border/40 mx-0.5" />
        <button
          onClick={onToggleFavorite}
          className={`p-2 rounded-xl border transition-all ${
            entry.is_favorite
              ? 'bg-amber-500/10 border-amber-500/30 text-amber-400'
              : 'border-brand-border/40 text-brand-textMuted hover:text-amber-400 hover:bg-amber-500/10 hover:border-amber-500/20'
          }`}
          title={entry.is_favorite ? 'Remove from favorites' : 'Add to favorites'}
        >
          <Star size={14} className={entry.is_favorite ? 'fill-amber-400/40' : ''} />
        </button>
        <button
          onClick={onEdit}
          className="p-2 rounded-xl border border-brand-border/40 text-brand-textMuted hover:text-brand-textMain hover:bg-brand-card transition-all"
          title="Edit entry"
        >
          <Edit size={14} />
        </button>
        <button
          onClick={onDelete}
          className="p-2 rounded-xl border border-brand-border/40 text-brand-textMuted hover:text-red-400 hover:bg-red-500/10 hover:border-red-500/20 transition-all"
          title="Delete entry"
        >
          <Trash2 size={14} />
        </button>
        <div className="w-px h-5 bg-brand-border/40 mx-0.5" />
        <button
          onClick={onClose}
          className="p-2 rounded-xl border border-brand-border/40 text-brand-textMuted hover:text-brand-textMain hover:bg-brand-card transition-all"
        >
          <X size={14} />
        </button>
      </div>
    </div>
  );
}
