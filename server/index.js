import express from 'express';
import cors from 'cors';
import fs from 'fs';
import path from 'path';
import { VectorStore } from './vectorStore.js';
import { IngestionPipeline } from './ingestion.js';
import { checkOllamaStatus, listModels, streamChatCompletion, generateEmbedding } from './ollama.js';

const app = express();
const PORT = process.env.PORT || 5001;

app.use(cors());
app.use(express.json());

// Initialize folder config
const CONFIG_DIR = path.join(process.cwd(), '.vaultmind');
const CONFIG_FILE = path.join(CONFIG_DIR, 'config.json');
const DEFAULT_NOTES_DIR = path.join(process.cwd(), 'notes');

// Ensure directories exist
if (!fs.existsSync(CONFIG_DIR)) {
  fs.mkdirSync(CONFIG_DIR, { recursive: true });
}
if (!fs.existsSync(DEFAULT_NOTES_DIR)) {
  fs.mkdirSync(DEFAULT_NOTES_DIR, { recursive: true });
  // Create a sample welcome note to get started
  fs.writeFileSync(
    path.join(DEFAULT_NOTES_DIR, 'Welcome.md'),
    `# Welcome to VaultMind!

This is your local offline notes database. 

## Setup Instructions
1. Put any markdown (\`.md\`) files in this folder.
2. The ingestion pipeline will automatically watch and index your notes.
3. Ask questions in the chat, or explore note connections in the graph view.

## Core Features
* **Private RAG**: No data ever leaves your computer.
* **Vector Search**: Search by concepts, not just keywords.
* **Interactive Graph**: See semantic connections between your thoughts!
`,
    'utf8'
  );
}

// Load configurations
let config = {
  targetDir: DEFAULT_NOTES_DIR,
  embeddingModel: 'nomic-embed-text',
  llmModel: 'llama3'
};

if (fs.existsSync(CONFIG_FILE)) {
  try {
    const raw = fs.readFileSync(CONFIG_FILE, 'utf8');
    config = { ...config, ...JSON.parse(raw) };
  } catch (e) {
    console.error('[Server] Failed loading config file:', e);
  }
} else {
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2), 'utf8');
}

// Initialize Vector Store and Ingestion Pipeline
const vectorStore = new VectorStore();
const ingestionPipeline = new IngestionPipeline(vectorStore, config.targetDir, {
  embeddingModel: config.embeddingModel
});

// Start Ingestion Watcher
ingestionPipeline.startWatcher();

/**
 * Persist config updates
 */
function saveConfig(updated) {
  config = { ...config, ...updated };
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2), 'utf8');
  ingestionPipeline.updateSettings(config.targetDir, config.embeddingModel);
}

// ==========================================
// API Endpoints
// ==========================================

/**
 * GET /api/status
 * Get workspace status, active models, configurations
 */
app.get('/api/status', async (req, res) => {
  const ollamaAlive = await checkOllamaStatus();
  const models = ollamaAlive ? await listModels() : [];
  const documents = vectorStore.getAllDocuments();
  
  res.json({
    ollamaConnected: ollamaAlive,
    availableModels: models,
    config,
    stats: {
      totalDocuments: documents.length,
      totalChunks: vectorStore.chunks.length
    },
    documents
  });
});

/**
 * POST /api/settings
 * Update project settings
 */
app.post('/api/settings', (req, res) => {
  const { targetDir, embeddingModel, llmModel } = req.body;
  
  if (targetDir && !fs.existsSync(targetDir)) {
    return res.status(400).json({ error: `Directory "${targetDir}" does not exist` });
  }

  saveConfig({
    targetDir: targetDir || config.targetDir,
    embeddingModel: embeddingModel || config.embeddingModel,
    llmModel: llmModel || config.llmModel
  });

  res.json({ success: true, config });
});

/**
 * POST /api/index
 * Manually trigger complete folder sync
 */
app.post('/api/index', async (req, res) => {
  try {
    if (!fs.existsSync(config.targetDir)) {
      return res.status(400).json({ error: 'Target directory does not exist' });
    }
    const result = await ingestionPipeline.triggerFullSync();
    res.json({ success: true, ...result });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * POST /api/search
 * Vector search query
 */
app.post('/api/search', async (req, res) => {
  const { query, limit = 5, minSimilarity = 0.2 } = req.body;
  if (!query) return res.status(400).json({ error: 'Query is required' });

  try {
    const queryEmbedding = await generateEmbedding(query, config.embeddingModel);
    const results = vectorStore.search(queryEmbedding, limit, minSimilarity);
    res.json({ success: true, results });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * POST /api/chat
 * SSE-based RAG chat completions
 */
app.post('/api/chat', async (req, res) => {
  const { messages, model } = req.body;
  if (!messages || !Array.isArray(messages) || messages.length === 0) {
    return res.status(400).json({ error: 'Messages array is required' });
  }

  // Get the latest user message
  const userMessages = messages.filter(m => m.role === 'user');
  const latestUserMessage = userMessages[userMessages.length - 1];

  if (!latestUserMessage) {
    return res.status(400).json({ error: 'No user message found' });
  }

  const queryText = latestUserMessage.content;
  let references = [];

  try {
    // 1. Generate query embedding
    const queryEmbedding = await generateEmbedding(queryText, config.embeddingModel);

    // 2. Fetch top 5 matching snippets from vector DB
    references = vectorStore.search(queryEmbedding, 5, 0.25);
  } catch (err) {
    console.error('[Server Chat] Embedding/Search failed, continuing with zero context:', err.message);
  }

  // 3. Setup prompt instructions with context injection
  let contextText = '';
  if (references.length > 0) {
    contextText = references.map((ref, idx) => {
      const parent = ref.metadata?.parentHeader ? ` > ${ref.metadata.parentHeader}` : '';
      return `[Snippet ${idx + 1}] File: ${ref.fileName}${parent}\n${ref.content}\n`;
    }).join('\n');
  }

  const systemInstructions = `You are a private offline notes assistant. You have access to the user's personal markdown notes inside their vault. Use the snippets from the notes below to formulate your response.

--- START CURRENT NOTE SNIPPETS ---
${contextText || 'No relevant notes found for this query.'}
--- END CURRENT NOTE SNIPPETS ---

Instructions:
1. Prioritize information from the notes above to answer the query.
2. If the answer cannot be found in the notes, try to logically extrapolate based on the context, but explicitly state that you are inferring beyond the notes.
3. Be concise and write in clean Markdown.
4. Do not make up facts.`;

  // 4. Inject system instructions. We insert it at the beginning of history as a system prompt.
  const payloadMessages = [
    { role: 'system', content: systemInstructions },
    ...messages.map(m => ({ role: m.role, content: m.content }))
  ];

  // 5. Configure streaming response headers
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive'
  });

  // Send references first
  const cleanReferences = references.map(r => ({
    id: r.id,
    fileName: r.fileName,
    filePath: r.filePath,
    parentHeader: r.metadata?.parentHeader || '',
    similarity: r.similarity,
    content: r.content
  }));

  res.write(`data: ${JSON.stringify({ type: 'references', references: cleanReferences })}\n\n`);

  // Stream completion
  try {
    const chosenModel = model || config.llmModel;
    await streamChatCompletion(payloadMessages, chosenModel, (textChunk, isDone) => {
      if (isDone) {
        res.write(`data: ${JSON.stringify({ type: 'done' })}\n\n`);
        res.end();
      } else {
        res.write(`data: ${JSON.stringify({ type: 'content', content: textChunk })}\n\n`);
      }
    });
  } catch (error) {
    console.error('[Server Chat] Stream compilation error:', error.message);
    res.write(`data: ${JSON.stringify({ type: 'error', error: error.message })}\n\n`);
    res.end();
  }
});

/**
 * GET /api/graph
 * Calculate note relationships based on semantic similarity of chunks
 */
app.get('/api/graph', (req, res) => {
  const threshold = parseFloat(req.query.threshold) || 0.45;
  const chunks = vectorStore.chunks;

  // Group chunks by file path
  const fileChunks = {};
  chunks.forEach(c => {
    if (!fileChunks[c.filePath]) {
      fileChunks[c.filePath] = [];
    }
    fileChunks[c.filePath].push(c);
  });

  const filePaths = Object.keys(fileChunks);
  const nodes = filePaths.map(fp => ({
    id: fp,
    label: path.basename(fp),
    chunkCount: fileChunks[fp].length
  }));

  const links = [];

  // Compare each pair of note files
  for (let i = 0; i < filePaths.length; i++) {
    for (let j = i + 1; j < filePaths.length; j++) {
      const fpA = filePaths[i];
      const fpB = filePaths[j];

      let maxSim = 0;

      // Find highest similarity between any chunk of A and any chunk of B
      for (const chunkA of fileChunks[fpA]) {
        for (const chunkB of fileChunks[fpB]) {
          const sim = vectorStore.cosineSimilarity(chunkA.embedding, chunkB.embedding);
          if (sim > maxSim) maxSim = sim;
        }
      }

      if (maxSim >= threshold) {
        links.push({
          source: fpA,
          target: fpB,
          similarity: maxSim
        });
      }
    }
  }

  res.json({ nodes, links });
});

/**
 * GET /api/document
 * Fetch full content of a specific note file
 */
app.get('/api/document', (req, res) => {
  const { filePath } = req.query;
  if (!filePath) return res.status(400).json({ error: 'filePath parameter is required' });

  // Resolve absolute path and verify it is under the watched folder to prevent path traversal
  const resolvedPath = path.resolve(filePath);
  const resolvedTargetDir = path.resolve(config.targetDir);

  if (!resolvedPath.startsWith(resolvedTargetDir)) {
    return res.status(403).json({ error: 'Access denied: File is outside the vault directory' });
  }

  if (!fs.existsSync(resolvedPath)) {
    return res.status(404).json({ error: 'File not found' });
  }

  try {
    const content = fs.readFileSync(resolvedPath, 'utf8');
    res.json({ content });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Start listening
app.listen(PORT, () => {
  console.log(`[Server] VaultMind backend running at http://localhost:${PORT}`);
});
