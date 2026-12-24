import { AutoModelForSequenceClassification, AutoTokenizer } from '@xenova/transformers';
import { logger } from './logger';

/**
 * Local Cross-Encoder Reranker service using Transformers.js direct model classes.
 * Runs CPU-bound ONNX execution in Bun/Node.
 */

export interface RerankerModelOutput {
  logits?: {
    data?: ArrayLike<number | bigint>;
  };
}

export type RerankerTokenizer = (
  text: string | string[],
  options: {
    text_pair: string | string[];
    padding: boolean;
    truncation: boolean;
    max_length: number;
    return_tensor: boolean;
  }
) => Promise<unknown>;

export type RerankerModel = (inputs: unknown) => Promise<RerankerModelOutput>;

export interface RerankerProgressInfo {
  status?: string;
  file?: string;
  progress?: number;
  [key: string]: unknown;
}

export interface RerankerInstances {
  tokenizer: RerankerTokenizer;
  model: RerankerModel;
}

export type RerankerLoader = (
  modelId: string,
  options?: { progress_callback?: (info: RerankerProgressInfo) => void }
) => Promise<RerankerInstances>;

const MODEL_ID = 'Xenova/bge-reranker-base';

let loadedReranker: RerankerInstances | null = null;
let loadPromise: Promise<RerankerInstances> | null = null;

const defaultLoader: RerankerLoader = async (modelId, options) => {
  const pretrainedOpts = options?.progress_callback
    ? { progress_callback: options.progress_callback }
    : undefined;
  const tokenizer = (await AutoTokenizer.from_pretrained(modelId, pretrainedOpts)) as RerankerTokenizer;
  const model = (await AutoModelForSequenceClassification.from_pretrained(modelId, pretrainedOpts)) as RerankerModel;
  return { tokenizer, model };
};

let activeLoader: RerankerLoader = defaultLoader;

export function isRerankerEnabled(): boolean {
  return (process.env.RERANKER_ENABLED ?? 'true').trim().toLowerCase() !== 'false';
}

export function isRerankerReady(): boolean {
  return loadedReranker !== null;
}

export async function getReranker(options?: {
  progress_callback?: (info: RerankerProgressInfo) => void;
}): Promise<RerankerInstances> {
  if (!isRerankerEnabled()) {
    throw new Error('Cross-Encoder reranker is disabled via RERANKER_ENABLED=false.');
  }

  if (loadedReranker) {
    return loadedReranker;
  }

  if (!loadPromise) {
    logger.info(`Loading local Cross-Encoder model (${MODEL_ID})...`);
    loadPromise = activeLoader(MODEL_ID, options)
      .then((instances) => {
        loadedReranker = instances;
        logger.info('Cross-Encoder model loaded successfully.');
        return instances;
      })
      .catch((err: unknown) => {
        loadedReranker = null;
        loadPromise = null;
        logger.error('Failed to load Cross-Encoder model', { err });
        throw err;
      });
  }

  return loadPromise;
}

/**
 * Waits up to timeoutMs for the reranker to load. Never starts a load when disabled.
 */
export async function waitForReranker(timeoutMs: number = 3000): Promise<boolean> {
  if (!isRerankerEnabled()) return false;
  if (isRerankerReady()) return true;

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const ready = await Promise.race([
      getReranker().then(
        () => true,
        () => false
      ),
      new Promise<boolean>((resolve) => {
        timer = setTimeout(() => resolve(false), timeoutMs);
      }),
    ]);
    return ready;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

/**
 * Asynchronously warms up the local Cross-Encoder ONNX model during server startup.
 */
export async function warmupReranker(): Promise<void> {
  if (!isRerankerEnabled()) {
    logger.info('Reranker disabled (RERANKER_ENABLED=false); skipping warmup.');
    return;
  }

  const t0 = Date.now();
  logger.info('Reranker warming up Cross-Encoder model in background...');
  try {
    await getReranker();
    logger.info(`Reranker warmup complete (${Date.now() - t0}ms).`);
  } catch (err: unknown) {
    logger.error('Reranker background warmup failed (will retry on demand)', { err });
  }
}

/**
 * Computes semantic relevance scores for a list of document texts given a query.
 * Returns an array of scores (floats between 0 and 1) corresponding to inputs.
 */
export async function computeRerankScores(
  query: string,
  documents: string[]
): Promise<number[]> {
  if (documents.length === 0) return [];
  if (!isRerankerEnabled()) return new Array(documents.length).fill(0);

  try {
    const { tokenizer, model } = await getReranker();
    const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));
    const slicedDocs = documents.map((doc) => doc.slice(0, 1500));

    // Batch tokenization + forward pass for all candidate passages
    const inputs = await tokenizer(
      new Array(slicedDocs.length).fill(query),
      {
        text_pair: slicedDocs,
        padding: true,
        truncation: true,
        max_length: 512,
        return_tensor: true,
      }
    );

    const output = await model(inputs);
    const data = output?.logits?.data;
    if (data && data.length === slicedDocs.length) {
      const scores: number[] = [];
      for (let i = 0; i < data.length; i++) {
        scores.push(sigmoid(Number(data[i])));
      }
      return scores;
    }

    // Fallback: if mock/model returned single-item shape, score sequentially
    const scores: number[] = [];
    for (const doc of slicedDocs) {
      const singleInput = await tokenizer(query, {
        text_pair: doc,
        padding: true,
        truncation: true,
        max_length: 512,
        return_tensor: true,
      });
      const singleOutput = await model(singleInput);
      const logit = Number(singleOutput?.logits?.data?.[0] ?? 0);
      scores.push(sigmoid(logit));
    }
    return scores;
  } catch (err: unknown) {
    logger.error('Reranking inference failed; falling back to 0 scores', { err });
    return new Array(documents.length).fill(0);
  }
}

export function __setRerankerLoaderForTest(loader?: RerankerLoader): void {
  activeLoader = loader ?? defaultLoader;
}

export function __resetRerankerForTest(): void {
  loadedReranker = null;
  loadPromise = null;
  activeLoader = defaultLoader;
}
