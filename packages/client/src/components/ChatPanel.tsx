import { useState, useRef, useEffect } from 'react';
import { MessageSquare, Send, Sparkles, Trash2, X, Loader2, BookOpen, RotateCcw } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { api } from '../lib/api';
import { Entry } from '../lib/types';

interface Citation {
  index: number;
  id: string;
  title: string;
  type: string;
  url?: string;
}

interface Message {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  citations?: Citation[];
  loading?: boolean;
  error?: boolean;
  retryText?: string;
}

interface ChatPanelProps {
  onViewEntry: (entry: Entry) => void;
}

const BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const FIRST_TOKEN_TIMEOUT_MS = 60_000;

export default function ChatPanel({ onViewEntry }: ChatPanelProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'Ask a question about your saved notes, bookmarks, snippets, or resources. Answers include citations to source entries.',
    },
  ]);
  const [input, setInput] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const requestIdRef = useRef(0);

  const abortInFlight = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
  };

  // Auto scroll to bottom of messages
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Abort any in-flight stream when panel closes or unmounts
  useEffect(() => {
    if (!isOpen) {
      abortInFlight();
    }
  }, [isOpen]);

  useEffect(() => {
    return () => {
      abortInFlight();
    };
  }, []);

  const handleClearChat = () => {
    if (confirm('Clear chat history?')) {
      abortInFlight();
      setMessages([
        {
          id: 'welcome',
          role: 'assistant',
          text: 'Ask a question about your saved notes, bookmarks, snippets, or resources. Answers include citations to source entries.',
        },
      ]);
    }
  };

  const handleCitationClick = async (entryId: string) => {
    try {
      const entry = await api.getEntryById(entryId);
      if (entry) {
        onViewEntry(entry);
      } else {
        alert('Could not open this save. It may have been deleted.');
      }
    } catch {
      // Citation lookup failure leaves chat open without disrupting the user
    }
  };

  const submitMessage = async (messageText: string) => {
    abortInFlight();
    const currentReqId = ++requestIdRef.current;
    const controller = new AbortController();
    abortControllerRef.current = controller;

    let timedOut = false;
    let receivedFirstToken = false;
    const timeoutId = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, FIRST_TOKEN_TIMEOUT_MS);

    setIsGenerating(true);

    const userMessage: Message = {
      id: Math.random().toString(36).substring(7),
      role: 'user',
      text: messageText,
    };

    const assistantMsgId = Math.random().toString(36).substring(7);
    const initialAssistantMessage: Message = {
      id: assistantMsgId,
      role: 'assistant',
      text: '',
      loading: true,
    };

    setMessages((prev) => [...prev, userMessage, initialAssistantMessage]);

    try {
      // Fetch session token
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token || '';

      const response = await fetch(`${BASE_URL}/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({ message: messageText }),
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error(`Chat API error: ${response.status}`);
      }

      if (!response.body) {
        throw new Error('No stream body returned');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let streamText = '';
      let activeCitations: Citation[] = [];
      let streamError = false;

      let buffer = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || ''; // Keep partial line in buffer

        for (const line of lines) {
          if (line.startsWith('data: ')) {
            const dataStr = line.slice(6).trim();
            if (dataStr) {
              try {
                const parsed = JSON.parse(dataStr);

                // Handle initial citations block (keep loading true until first token or error arrives)
                if (parsed.citations && Array.isArray(parsed.citations)) {
                  activeCitations = parsed.citations;
                  setMessages((prev) =>
                    prev.map((msg) =>
                      msg.id === assistantMsgId
                        ? { ...msg, citations: activeCitations }
                        : msg
                    )
                  );
                }

                // Handle streaming text chunks
                if (parsed.text) {
                  if (!receivedFirstToken) {
                    receivedFirstToken = true;
                    window.clearTimeout(timeoutId);
                  }
                  streamText += parsed.text;
                  setMessages((prev) =>
                    prev.map((msg) =>
                      msg.id === assistantMsgId
                        ? { ...msg, loading: false, text: streamText }
                        : msg
                    )
                  );
                }

                // Handle error message
                if (parsed.error) {
                  streamError = true;
                  window.clearTimeout(timeoutId);
                  setMessages((prev) =>
                    prev.map((msg) =>
                      msg.id === assistantMsgId
                        ? {
                            ...msg,
                            loading: false,
                            error: true,
                            text: parsed.error,
                            retryText: messageText,
                          }
                        : msg
                    )
                  );
                }
              } catch (err) {
                // Ignore parser issues
              }
            }
          }
        }
      }

      if (!receivedFirstToken && !streamError) {
        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === assistantMsgId
              ? {
                  ...msg,
                  loading: false,
                  error: true,
                  text: 'No response was received from the assistant.',
                  retryText: messageText,
                }
              : msg
          )
        );
      }
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError' && !timedOut) {
        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === assistantMsgId && msg.loading
              ? { ...msg, loading: false, text: 'Request cancelled.' }
              : msg
          )
        );
        return;
      }

      console.error('SSE streaming error:', err);
      const errorText = timedOut
        ? 'Request timed out after 60s waiting for a response. Please try again.'
        : `An error occurred while generating a response: ${err instanceof Error && err.message ? err.message : 'Server connection issue.'}`;

      setMessages((prev) =>
        prev.map((msg) =>
          msg.id === assistantMsgId
            ? {
                ...msg,
                loading: false,
                error: true,
                text: errorText,
                retryText: messageText,
              }
            : msg
        )
      );
    } finally {
      window.clearTimeout(timeoutId);
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      if (requestIdRef.current === currentReqId) {
        setIsGenerating(false);
      }
    }
  };

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;
    const msg = input.trim();
    setInput('');
    submitMessage(msg);
  };

  // Add event listener for trigger-ai-chat to let other components open the chat with context
  useEffect(() => {
    const handleTriggerChat = (e: Event) => {
      const customEvent = e as CustomEvent;
      const { text, autoSend } = customEvent.detail || {};
      
      setIsOpen(true);
      if (text) {
        if (autoSend) {
          submitMessage(text);
        } else {
          setInput(text);
        }
      }
    };

    window.addEventListener('trigger-ai-chat', handleTriggerChat as EventListener);
    return () => {
      window.removeEventListener('trigger-ai-chat', handleTriggerChat as EventListener);
    };
  }, [isGenerating]);

  return (
    <div className="fixed bottom-6 right-6 z-50 flex flex-col items-end">
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-label={isOpen ? 'Close chat' : 'Open chat'}
        aria-expanded={isOpen}
        className={`flex h-12 w-12 items-center justify-center rounded-full shadow-float transition-colors duration-150 ease-ui ${
          isOpen
            ? 'border border-line-strong bg-raised text-ink hover:bg-surface'
            : 'bg-accent text-accent-ink hover:bg-accent-hover'
        }`}
      >
        {isOpen ? <X size={20} strokeWidth={1.5} /> : <MessageSquare size={20} strokeWidth={1.5} />}
      </button>

      {isOpen && (
        <div
          role="dialog"
          aria-label="Library chat"
          className="panel absolute bottom-14 right-0 flex h-[540px] max-h-[80vh] w-[92vw] flex-col overflow-hidden border-line-strong shadow-float sm:w-[400px]"
        >
          <div className="flex items-center justify-between border-b border-line bg-sidebar px-4 py-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface text-accent-text">
                <Sparkles size={16} strokeWidth={1.5} />
              </div>
              <div>
                <h3 className="text-sm font-medium leading-tight text-ink">Library chat</h3>
                <span className="text-xs text-ink-muted">Grounded in your saved entries</span>
              </div>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleClearChat}
                aria-label="Clear chat history"
                title="Clear chat history"
                className="flex h-8 w-8 items-center justify-center rounded-md text-ink-muted transition-colors duration-150 ease-ui hover:bg-raised hover:text-ink"
              >
                <Trash2 size={14} strokeWidth={1.5} />
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="Close chat"
                className="flex h-8 w-8 items-center justify-center rounded-md text-ink-muted transition-colors duration-150 ease-ui hover:bg-raised hover:text-ink"
              >
                <X size={16} strokeWidth={1.5} />
              </button>
            </div>
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto bg-canvas p-4">
            {messages.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <div
                  key={msg.id}
                  className={`flex max-w-[85%] flex-col ${isUser ? 'ml-auto items-end' : 'mr-auto items-start'}`}
                >
                  <div
                    className={`whitespace-pre-wrap rounded-xl border px-3 py-2 text-sm leading-relaxed ${
                      isUser
                        ? 'border-line-strong bg-raised text-ink'
                        : msg.error
                        ? 'border-danger/30 bg-danger-soft text-danger'
                        : 'border-line bg-surface text-ink-secondary'
                    }`}
                  >
                    {msg.loading ? (
                      <div className="flex items-center gap-2 text-ink-muted">
                        <Loader2 size={14} strokeWidth={1.5} className="animate-spin text-accent-text" />
                        <span>Searching library and generating answer...</span>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <div>{msg.text}</div>
                        {msg.error && msg.retryText && (
                          <button
                            type="button"
                            onClick={() => submitMessage(msg.retryText!)}
                            className="inline-flex items-center gap-1 rounded-md border border-line-strong bg-surface px-2 py-1 text-xs font-medium text-ink transition-colors duration-150 ease-ui hover:bg-raised"
                          >
                            <RotateCcw size={12} strokeWidth={1.5} />
                            <span>Retry</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {!isUser && msg.citations && msg.citations.length > 0 && (
                    <div className="mt-2 w-full space-y-1.5">
                      <span className="block text-xs font-medium text-ink-muted">Sources</span>
                      <div className="flex flex-wrap gap-1.5">
                        {msg.citations.map((cit) => (
                          <button
                            key={cit.id}
                            type="button"
                            onClick={() => handleCitationClick(cit.id)}
                            className="inline-flex items-center gap-1.5 rounded-md border border-line bg-surface px-2 py-1 text-xs font-medium text-accent-text transition-colors duration-150 ease-ui hover:border-accent/40 hover:underline"
                          >
                            <BookOpen size={12} strokeWidth={1.5} className="shrink-0" />
                            <span className="font-mono tabular-nums">[{cit.index}]</span>
                            <span className="truncate max-w-[200px]">{cit.title}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
            <div ref={messagesEndRef} />
          </div>

          <form
            onSubmit={handleSend}
            className="flex gap-2 border-t border-line bg-sidebar p-3"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              aria-label="Ask about your saved entries"
              placeholder="Ask about your entries"
              className="input-control min-h-[40px] flex-1"
            />
            <button
              type="submit"
              disabled={!input.trim()}
              aria-label="Send message"
              className="btn-primary h-10 w-10 shrink-0 p-0"
            >
              {isGenerating ? <Loader2 size={16} strokeWidth={1.5} className="animate-spin" /> : <Send size={16} strokeWidth={1.5} />}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
