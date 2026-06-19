import test from 'node:test';
import assert from 'node:assert';
import path from 'path';
import fs from 'fs';
import { VectorStore } from '../vectorStore.js';
import { IngestionPipeline } from '../ingestion.js';

test('Cosine Similarity Calculations', () => {
  const store = new VectorStore();

  // Test identical vectors
  const vecA = [1.0, 0.0, 1.0];
  const vecB = [1.0, 0.0, 1.0];
  const simIdentical = store.cosineSimilarity(vecA, vecB);
  assert.ok(Math.abs(simIdentical - 1.0) < 1e-6, `Identical vector similarity should be close to 1.0, got ${simIdentical}`);

  // Test orthogonal vectors
  const vecC = [1.0, 0.0];
  const vecD = [0.0, 1.0];
  const simOrthogonal = store.cosineSimilarity(vecC, vecD);
  assert.strictEqual(simOrthogonal, 0, `Orthogonal vector similarity should be 0, got ${simOrthogonal}`);

  // Test opposite vectors
  const vecE = [1.0, 2.0];
  const vecF = [-1.0, -2.0];
  const simOpposite = store.cosineSimilarity(vecE, vecF);
  assert.ok(Math.abs(simOpposite - (-1.0)) < 1e-6, `Opposite vector similarity should be close to -1.0, got ${simOpposite}`);
});

test('Markdown Chunker Logic', () => {
  const store = new VectorStore();
  const pipeline = new IngestionPipeline(store, null);

  const sampleMarkdown = `# Project Alpha
Intro text here.

## Subsection 1.1
Content under subsection 1.1.

- Bullet 1
- Bullet 2

## Subsection 1.2
Another text segment here.
`;

  const chunks = pipeline.chunkMarkdown(sampleMarkdown, 'test-doc.md', Date.now());

  assert.ok(chunks.length >= 3, `Expected at least 3 chunks, got ${chunks.length}`);
  
  // Verify metadata headers mapping
  const introChunk = chunks[0];
  assert.strictEqual(introChunk.metadata.parentHeader, 'Project Alpha');
  assert.deepStrictEqual(introChunk.metadata.headers, ['Project Alpha']);

  const sub1Chunk = chunks[1];
  assert.strictEqual(sub1Chunk.metadata.parentHeader, 'Subsection 1.1');
  assert.deepStrictEqual(sub1Chunk.metadata.headers, ['Project Alpha', 'Subsection 1.1']);
});

test('VectorStore Operations', () => {
  // Create a temporary db.json path
  const tempDbPath = path.join(process.cwd(), '.vaultmind', 'temp-test-db.json');
  if (fs.existsSync(tempDbPath)) {
    fs.unlinkSync(tempDbPath);
  }

  const store = new VectorStore(tempDbPath);
  
  // Add mock chunks
  const mockChunks = [
    {
      id: 'docA#chunk-0',
      filePath: 'docA.md',
      fileName: 'docA.md',
      content: 'This is a note about synthesizer plugins.',
      embedding: [0.9, 0.1, 0.0],
      metadata: { mtime: Date.now(), wordCount: 7 }
    },
    {
      id: 'docB#chunk-0',
      filePath: 'docB.md',
      fileName: 'docB.md',
      content: 'Baking sourdough bread instructions.',
      embedding: [0.0, 0.1, 0.9],
      metadata: { mtime: Date.now(), wordCount: 5 }
    }
  ];

  store.addChunks(mockChunks);

  // Search using synthesizer query embedding (highly similar to docA)
  const resultsSynth = store.search([1.0, 0.0, 0.0], 1, 0.1);
  assert.strictEqual(resultsSynth.length, 1);
  assert.strictEqual(resultsSynth[0].id, 'docA#chunk-0');

  // Search using baking query embedding (highly similar to docB)
  const resultsBake = store.search([0.0, 0.0, 1.0], 1, 0.1);
  assert.strictEqual(resultsBake.length, 1);
  assert.strictEqual(resultsBake[0].id, 'docB#chunk-0');

  // Verify deletion cleanup
  store.removeChunksForFile('docA.md');
  assert.strictEqual(store.chunks.length, 1);
  assert.strictEqual(store.chunks[0].id, 'docB#chunk-0');

  // Cleanup temp file
  if (fs.existsSync(tempDbPath)) {
    fs.unlinkSync(tempDbPath);
  }
});
