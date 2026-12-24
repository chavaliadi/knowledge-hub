import { FileText, Bookmark, Code, Lightbulb, Globe } from 'lucide-react';

export const entryTypeConfig = {
  note: {
    icon: (s: number) => <FileText size={s} className="text-entry-note" />,
    label: 'Note',
    color: 'text-entry-note',
    bg: 'bg-entry-note/10',
    border: 'border-entry-note/25',
    bar: 'bg-entry-note',
  },
  bookmark: {
    icon: (s: number) => <Bookmark size={s} className="text-entry-bookmark" />,
    label: 'Bookmark',
    color: 'text-entry-bookmark',
    bg: 'bg-entry-bookmark/10',
    border: 'border-entry-bookmark/25',
    bar: 'bg-entry-bookmark',
  },
  snippet: {
    icon: (s: number) => <Code size={s} className="text-entry-snippet" />,
    label: 'Code Snippet',
    color: 'text-entry-snippet',
    bg: 'bg-entry-snippet/10',
    border: 'border-entry-snippet/25',
    bar: 'bg-entry-snippet',
  },
  idea: {
    icon: (s: number) => <Lightbulb size={s} className="text-entry-idea" />,
    label: 'Project Idea',
    color: 'text-entry-idea',
    bg: 'bg-entry-idea/10',
    border: 'border-entry-idea/25',
    bar: 'bg-entry-idea',
  },
  resource: {
    icon: (s: number) => <Globe size={s} className="text-entry-resource" />,
    label: 'Resource',
    color: 'text-entry-resource',
    bg: 'bg-entry-resource/10',
    border: 'border-entry-resource/25',
    bar: 'bg-entry-resource',
  },
};
