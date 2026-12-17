/**
 * scripts/download-models.ts — Pre-downloads the local ONNX Cross-Encoder reranker model.
 *
 * Usage:
 *   bun run models:download
 */
import '../lib/env';
import { getReranker, isRerankerEnabled } from '../lib/reranker';

async function main() {
  if (!isRerankerEnabled()) {
    console.log('RERANKER_ENABLED=false, nothing to download');
    process.exit(0);
  }

  let lastLoggedPct = -10;
  const seenFiles = new Set<string>();

  try {
    await getReranker({
      progress_callback: (info: any) => {
        const file = info?.file ? String(info.file) : '';
        if (info?.status === 'initiate' && file && !seenFiles.has(file)) {
          seenFiles.add(file);
          console.log(`Downloading ${file}...`);
        } else if (info?.status === 'progress' && typeof info?.progress === 'number') {
          const pct = Math.floor(info.progress);
          if (pct >= lastLoggedPct + 10 || pct === 100) {
            lastLoggedPct = pct;
            console.log(`  ${file || 'model'}: ${pct}%`);
          }
        } else if (info?.status === 'done' && file) {
          console.log(`Completed ${file}`);
        }
      },
    });
    console.log('Reranker model ready.');
    process.exit(0);
  } catch (err: any) {
    console.error('Failed to download reranker model:', err?.message || err);
    process.exit(1);
  }
}

main();
