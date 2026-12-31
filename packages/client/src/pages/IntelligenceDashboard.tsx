import { useState, useEffect } from 'react';
import { api } from '../lib/api';
import { AlertCircle, Sparkles, Loader2, RefreshCw, HelpCircle, Award, Compass, Layout } from 'lucide-react';
import type { IntelligenceReport } from '../lib/types';

export default function IntelligenceDashboard() {
  const [report, setReport] = useState<IntelligenceReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [showTooltip, setShowTooltip] = useState(false);
  const [activeTopicIndex, setActiveTopicIndex] = useState<number | null>(null);

  const fetchReport = async (forceRefresh = false) => {
    if (forceRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError('');
    try {
      const data = await api.getIntelligenceReport(forceRefresh);
      setReport(data);
    } catch (err: unknown) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : 'Failed to fetch intelligence report. Make sure database migrations are applied.'
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchReport();
  }, []);

  const getScoreBand = (score: number) => {
    if (score < 30) return { label: 'Novice', color: 'text-danger border-danger/30 bg-danger-soft' };
    if (score < 60) return { label: 'Competent', color: 'text-accent-text border-accent/30 bg-accent-soft' };
    if (score < 85) return { label: 'Advanced', color: 'text-entry-note border-entry-note/30 bg-code' };
    return { label: 'Expert', color: 'text-success border-success/30 bg-success-soft' };
  };

  const formatCacheTime = (isoString: string) => {
    const date = new Date(isoString);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);

    if (diffMins < 1) return 'just now';
    if (diffMins < 60) return `${diffMins}m ago`;

    const diffHours = Math.floor(diffMins / 60);
    if (diffHours < 24) return `${diffHours}h ago`;

    return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-32 text-ink-muted select-none">
        <Loader2 size={24} strokeWidth={1.5} className="mb-3 animate-spin text-accent-text" />
        <h3 className="text-sm font-medium text-ink">Analyzing library</h3>
        <p className="mt-1 max-w-xs text-center text-xs leading-relaxed text-ink-muted">
          Reviewing entry depth, tag density, recency, and domain coverage.
        </p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="mx-auto max-w-xl p-6 text-center md:p-8">
        <div className="mx-auto mb-4 flex h-10 w-10 items-center justify-center rounded-lg border border-danger/30 bg-danger-soft text-danger">
          <AlertCircle size={20} strokeWidth={1.5} />
        </div>
        <h3 className="mb-2 text-base font-medium text-ink">Failed to load analytics</h3>
        <p className="mb-6 text-sm leading-relaxed text-ink-secondary">
          {error.includes('migrations') ? (
            <>
              Database migrations are missing. Run{' '}
              <code className="rounded border border-line bg-code px-1.5 py-0.5 font-mono text-xs text-ink">
                schema_v6.sql
              </code>{' '}
              in the Supabase SQL editor to create the required tables.
            </>
          ) : error}
        </p>
        <button
          type="button"
          onClick={() => fetchReport(false)}
          className="btn-primary min-h-[40px]"
        >
          Try again
        </button>
      </div>
    );
  }

  if (!report) return null;

  const band = getScoreBand(report.overall_score);
  const validTopics = Array.isArray(report.missing_topics)
    ? report.missing_topics.filter((t) => typeof t?.name === 'string' && t.name.trim().length > 0)
    : [];

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 md:p-8">
      <div className="flex flex-col items-start justify-between gap-4 border-b border-line pb-5 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-xl font-medium tracking-tight text-ink">Intelligence</h2>
          <p className="mt-1 text-sm text-ink-secondary">
            Summary of coverage, depth, and study recency across your library.
          </p>
        </div>

        <div className="flex items-center gap-3 self-end sm:self-auto">
          <span className="font-mono text-xs tabular-nums text-ink-muted">
            Updated {formatCacheTime(report.generated_at)}
          </span>
          <button
            type="button"
            onClick={() => fetchReport(true)}
            disabled={refreshing}
            className="btn-secondary min-h-[36px] text-xs"
          >
            <RefreshCw size={14} strokeWidth={1.5} className={refreshing ? 'animate-spin' : ''} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
        <div className="panel relative flex min-h-[220px] flex-col items-center justify-center p-6 text-center">
          <div className="absolute right-4 top-4">
            <button
              type="button"
              aria-label="How the score is calculated"
              onMouseEnter={() => setShowTooltip(true)}
              onMouseLeave={() => setShowTooltip(false)}
              onClick={() => setShowTooltip(!showTooltip)}
              className="flex h-8 w-8 items-center justify-center rounded-full text-ink-muted transition-colors duration-150 ease-ui hover:bg-raised hover:text-ink"
            >
              <HelpCircle size={16} strokeWidth={1.5} />
            </button>
            {showTooltip && (
              <div className="absolute bottom-full right-0 z-30 mb-2 w-56 rounded-lg border border-line-strong bg-surface p-3 text-left text-xs leading-relaxed text-ink-secondary shadow-float">
                <span className="mb-1 block font-medium text-ink">Health score formula</span>
                <ul className="list-inside list-disc space-y-0.5 text-ink-muted">
                  <li>30% domain coverage</li>
                  <li>25% note length and depth</li>
                  <li>20% tag density per entry</li>
                  <li>25% recency (past 30 days)</li>
                </ul>
              </div>
            )}
          </div>

          <div className="flex h-28 w-28 flex-col items-center justify-center rounded-full border border-line-strong bg-code">
            <span className="font-mono text-3xl font-medium leading-none tabular-nums tracking-tight text-ink">
              {report.overall_score}
            </span>
            <span className="mt-1.5 text-xs text-ink-muted">Health score</span>
          </div>

          <div className={`mt-4 rounded border px-2.5 py-0.5 text-xs font-medium ${band.color}`}>
            {band.label}
          </div>
        </div>

        <div className="panel flex min-h-[220px] flex-col justify-between p-6 md:col-span-2">
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <Sparkles size={16} strokeWidth={1.5} className="text-accent-text" />
              <h3 className="text-xs font-medium text-ink-muted">AI insight</h3>
            </div>

            <p className="max-w-[65ch] text-base leading-relaxed text-ink">
              {report.insights}
            </p>
          </div>

          <div className="mt-4 flex items-center gap-2 border-t border-line pt-4 text-xs text-ink-muted">
            <Award size={14} strokeWidth={1.5} />
            <span>Based on entry length, tag density, domain spread, and recent activity.</span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        <div className="panel p-6">
          <div className="mb-5 flex items-center gap-2">
            <Layout size={16} strokeWidth={1.5} className="text-ink-muted" />
            <h3 className="text-xs font-medium text-ink-muted">Domain coverage</h3>
          </div>

          <div className="space-y-4">
            {Object.entries(report.domain_scores).map(([domain, pct]) => (
              <div key={domain} className="space-y-1.5">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-medium text-ink">{domain}</span>
                  <span className="font-mono text-xs tabular-nums text-ink-muted">{pct}%</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-raised">
                  <div
                    className="h-full rounded-full bg-accent transition-[width] duration-300 ease-ui"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="panel p-6">
          <div className="mb-5 flex items-center gap-2">
            <Compass size={16} strokeWidth={1.5} className="text-ink-muted" />
            <h3 className="text-xs font-medium text-ink-muted">Suggested topics</h3>
          </div>

          <div className="space-y-2.5">
            {validTopics.length === 0 ? (
              <div className="rounded-lg border border-line bg-code p-4 text-center text-xs text-ink-muted">
                Suggestions are unavailable right now. Try refreshing.
              </div>
            ) : (
              validTopics.map((topic, idx) => {
                const isActive = activeTopicIndex === idx;
                return (
                  <div
                    key={`${topic.name}-${idx}`}
                    className="rounded-lg border border-line bg-code p-3.5 transition-colors duration-150 ease-ui hover:border-line-strong"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-sm font-medium text-ink">{topic.name}</span>
                      <button
                        type="button"
                        onClick={() => setActiveTopicIndex(isActive ? null : idx)}
                        aria-expanded={isActive}
                        className="shrink-0 text-xs font-medium text-accent-text hover:underline"
                      >
                        {isActive ? 'Hide rationale' : 'Rationale'}
                      </button>
                    </div>

                    {isActive && (
                      <p className="mt-2.5 border-t border-line pt-2.5 text-xs leading-relaxed text-ink-secondary">
                        {topic.rationale}
                      </p>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
