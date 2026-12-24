import { logger } from './logger';
import { getErrorMessage } from './errors';

export interface RerankCandidate {
  content: string;
  similarity?: number;
}

export interface SelectTopChunksDeps {
  query: string;
  topK?: number;
  isEnabled: () => boolean;
  isReady: () => boolean;
  waitUntilReady: (timeoutMs: number) => Promise<boolean>;
  scoreDocuments: (query: string, documents: string[]) => Promise<number[]>;
  timeoutMs?: number;
  log?: (msg: string) => void;
}

export interface SelectTopChunksResult<T> {
  selected: T[];
  reranked: boolean;
  skipReason?: string;
}

/**
 * Selects the top-K candidate chunks, using the cross-encoder reranker when enabled
 * and ready within timeoutMs, or falling back to existing fused/similarity order.
 */
export async function selectTopChunks<T extends RerankCandidate>(
  pool: T[],
  deps: SelectTopChunksDeps
): Promise<SelectTopChunksResult<T>> {
  const topK = deps.topK ?? 5;
  const timeoutMs = deps.timeoutMs ?? 3000;
  const log = deps.log ?? ((msg: string) => logger.info(msg));

  if (pool.length === 0) {
    return { selected: [], reranked: false };
  }

  if (!deps.isEnabled()) {
    const skipReason = 'RERANKER_ENABLED=false';
    log(`Reranking skipped (${skipReason}); using top ${topK} candidates by similarity order.`);
    return { selected: pool.slice(0, topK), reranked: false, skipReason };
  }

  let ready = deps.isReady();
  if (!ready) {
    ready = await deps.waitUntilReady(timeoutMs);
  }

  if (!ready) {
    const skipReason = `model not ready within ${timeoutMs}ms`;
    log(`Reranking skipped (${skipReason}); using top ${topK} candidates by similarity order.`);
    return { selected: pool.slice(0, topK), reranked: false, skipReason };
  }

  try {
    const docTexts = pool.map((c) => c.content);
    const scores = await deps.scoreDocuments(deps.query, docTexts);
    const scored = pool.map((chunk, idx) => ({
      chunk,
      rerankScore: scores[idx] ?? 0,
    }));
    scored.sort((a, b) => b.rerankScore - a.rerankScore);
    return {
      selected: scored.slice(0, topK).map((s) => s.chunk),
      reranked: true,
    };
  } catch (err: unknown) {
    const skipReason = getErrorMessage(err, 'reranker scoring failed');
    log(`Reranking skipped (${skipReason}); using top ${topK} candidates by similarity order.`);
    return { selected: pool.slice(0, topK), reranked: false, skipReason };
  }
}
