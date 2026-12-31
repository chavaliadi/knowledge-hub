import { useState, useEffect } from 'react';
import { Search, X, Sparkles } from 'lucide-react';

interface SearchBarProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  aiSearch: boolean;
  onAiToggle: (val: boolean) => void;
}

export default function SearchBar({
  value,
  onChange,
  placeholder = 'Search entries',
  aiSearch,
  onAiToggle
}: SearchBarProps) {
  const [localValue, setLocalValue] = useState(value);

  useEffect(() => {
    setLocalValue(value);
  }, [value]);

  useEffect(() => {
    const handler = setTimeout(() => {
      onChange(localValue);
    }, 300);

    return () => {
      clearTimeout(handler);
    };
  }, [localValue, onChange]);

  return (
    <div className="relative w-full">
      <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-ink-muted">
        <Search size={16} strokeWidth={1.5} className={aiSearch ? 'text-accent-text' : ''} />
      </div>
      <input
        type="text"
        value={localValue}
        onChange={(e) => setLocalValue(e.target.value)}
        aria-label={aiSearch ? 'Semantic search' : 'Search entries'}
        placeholder={aiSearch ? 'Search by concept' : placeholder}
        className={`input-control min-h-[40px] pl-9 pr-20 ${
          aiSearch ? 'border-accent/60 bg-surface' : 'bg-surface'
        }`}
      />

      <div className="absolute inset-y-0 right-0 flex items-center gap-1 pr-1.5">
        {localValue && (
          <button
            type="button"
            onClick={() => {
              setLocalValue('');
              onChange('');
            }}
            aria-label="Clear search"
            className="flex h-7 w-7 items-center justify-center rounded-md text-ink-muted transition-colors duration-150 ease-ui hover:bg-raised hover:text-ink"
          >
            <X size={14} strokeWidth={1.5} />
          </button>
        )}

        <button
          type="button"
          onClick={() => onAiToggle(!aiSearch)}
          aria-label={aiSearch ? 'Disable AI semantic search' : 'Enable AI semantic search'}
          aria-pressed={aiSearch}
          title={aiSearch ? 'AI semantic search on' : 'AI semantic search off'}
          className={`flex h-7 w-7 items-center justify-center rounded-md border transition-colors duration-150 ease-ui ${
            aiSearch
              ? 'border-accent/40 bg-accent-soft text-accent-text'
              : 'border-transparent text-ink-muted hover:bg-raised hover:text-ink'
          }`}
        >
          <Sparkles size={14} strokeWidth={1.5} />
        </button>
      </div>
    </div>
  );
}
