import { FileText, Bookmark, Code, Lightbulb, Globe } from 'lucide-react';

export const entryTypeConfig = {
  note: {
    icon: (s: number) => <FileText size={s} strokeWidth={1.5} className="text-entry-note" />,
    label: 'Note',
    color: 'text-entry-note',
    bg: 'bg-raised',
    border: 'border-line',
    bar: 'bg-entry-note',
  },
  bookmark: {
    icon: (s: number) => <Bookmark size={s} strokeWidth={1.5} className="text-entry-bookmark" />,
    label: 'Bookmark',
    color: 'text-entry-bookmark',
    bg: 'bg-raised',
    border: 'border-line',
    bar: 'bg-entry-bookmark',
  },
  snippet: {
    icon: (s: number) => <Code size={s} strokeWidth={1.5} className="text-entry-snippet" />,
    label: 'Snippet',
    color: 'text-entry-snippet',
    bg: 'bg-raised',
    border: 'border-line',
    bar: 'bg-entry-snippet',
  },
  idea: {
    icon: (s: number) => <Lightbulb size={s} strokeWidth={1.5} className="text-entry-idea" />,
    label: 'Idea',
    color: 'text-entry-idea',
    bg: 'bg-raised',
    border: 'border-line',
    bar: 'bg-entry-idea',
  },
  resource: {
    icon: (s: number) => <Globe size={s} strokeWidth={1.5} className="text-entry-resource" />,
    label: 'Resource',
    color: 'text-entry-resource',
    bg: 'bg-raised',
    border: 'border-line',
    bar: 'bg-entry-resource',
  },
};
