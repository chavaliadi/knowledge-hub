import { chunkText } from '../lib/chunker';

const sampleText = `
# Markdown Header

This is a paragraph talking about databases. PostgreSQL is a powerful, open-source object-relational database system with more than 35 years of active development that has earned it a strong reputation for reliability, feature robustness, and performance.

It supports vector data types using the pgvector extension. The extension enables storing and searching embeddings within PostgreSQL.

## Section 2: Code Snippets

Here is a block of code demonstrating connection configuration:
\`\`\`ts
import { Client } from 'pg';
const client = new Client({
  connectionString: process.env.DATABASE_URL,
});
await client.connect();
\`\`\`

We can check how the recursive chunker divides this content into pieces when target size is small (e.g. 200 characters) and overlap is 50.
`;

const CHUNK_SIZE = 200;
const CHUNK_OVERLAP = 50;
const LENGTH_TOLERANCE = 50;

console.log('Testing Chunker...');
const chunks = chunkText(sampleText, { chunkSize: CHUNK_SIZE, chunkOverlap: CHUNK_OVERLAP });

console.log(`Generated ${chunks.length} chunks:`);
chunks.forEach((chunk, i) => {
  console.log(`\n--- CHUNK ${i + 1} (len: ${chunk.length}) ---`);
  console.log(chunk);
});

let passed = 0;
let total = 0;
function assert(condition: boolean, label: string) {
  total++;
  if (condition) {
    console.log(`PASS: ${label}`);
    passed++;
  } else {
    console.error(`FAIL: ${label}`);
  }
}

assert(chunks.length >= 2, `generated multiple non-empty chunks (${chunks.length})`);
assert(chunks.every((c) => c.trim().length > 0), 'all chunks are non-empty');
assert(
  chunks.every((c) => c.length <= CHUNK_SIZE + LENGTH_TOLERANCE),
  `no chunk exceeds ${CHUNK_SIZE + LENGTH_TOLERANCE} chars`
);

let hasOverlap = false;
for (let i = 0; i < chunks.length - 1; i++) {
  const prev = chunks[i]!;
  const next = chunks[i + 1]!;
  const tail = prev.slice(-CHUNK_OVERLAP).trim();
  const suffixProbe = tail.slice(-Math.min(15, tail.length));
  if (suffixProbe.length > 0 && next.includes(suffixProbe)) {
    hasOverlap = true;
    break;
  }
}
assert(hasOverlap, 'consecutive chunks share overlapping text');

console.log(`\nSummary: ${passed}/${total} assertions passed`);
if (passed !== total) {
  process.exit(1);
}
