import { AutoModelForSequenceClassification, AutoTokenizer } from '@xenova/transformers';

/**
 * Local Cross-Encoder Reranker service using Transformers.js direct model classes.
 * Runs CPU-bound ONNX execution in Bun/Node.
 */

export interface RerankerInstances {
  tokenizer: any;
  model: any;
}

export type RerankerLoader = (
  modelId: string,
  options?: { progress_callback?: (info: any) => void }
) => Promise<RerankerInstances>;

const MODEL_ID = 'Xenova/bge-reranker-base';

let loadedReranker: RerankerInstances | null = null;
let loadPromise: Promise<RerankerInstances> | null = null;

const defaultLoader: RerankerLoader = async (modelId, options) => {
  const pretrainedOpts = options?.progress_callback
    ? { progress_callback: options.progress_callback }
    : undefined;
  const tokenizer = await AutoTokenizer.from_pretrained(modelId, pretrainedOpts);
  const model = await AutoModelForSequenceClassification.from_pretrained(modelId, pretrainedOpts);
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
  progress_callback?: (info: any) => void;
}): Promise<RerankerInstances> {
  if (!isRerankerEnabled()) {
    throw new Error('Cross-Encoder reranker is disabled via RERANKER_ENABLED=false.');
  }

  if (loadedReranker) {
    return loadedReranker;
  }

  if (!loadPromise) {
    console.log(`Loading local Cross-Encoder model (${MODEL_ID})...`);
    loadPromise = activeLoader(MODEL_ID, options)
      .then((instances) => {
        loadedReranker = instances;
        console.log('Cross-Encoder model loaded successfully.');
        return instances;
      })
      .catch((err: any) => {
        loadedReranker = null;
        loadPromise = null;
        console.error('Failed to load Cross-Encoder model:', err?.message || err);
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
    console.log('Reranker Service: Disabled via RERANKER_ENABLED=false; skipping warmup.');
    return;
  }

  const t0 = Date.now();
  console.log('Reranker Service: Warming up Cross-Encoder model in background...');
  try {
    await getReranker();
    console.log(`Reranker Service: Model warmup complete (${Date.now() - t0}ms).`);
  } catch (err: any) {
    console.error('Reranker Service: Background warmup failed (will retry on demand):', err?.message || err);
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
  } catch (err: any) {
    console.error('Reranking inference failed, falling back to 0 scores:', err?.message || err);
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
