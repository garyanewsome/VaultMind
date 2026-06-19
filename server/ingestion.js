import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import chokidar from 'chokidar';
import { generateEmbedding } from './ollama.js';

export class IngestionPipeline {
  constructor(vectorStore, targetDir = null, options = {}) {
    this.vectorStore = vectorStore;
    this.targetDir = targetDir;
    this.embeddingModel = options.embeddingModel || 'nomic-embed-text';
    
    this.watcher = null;
    this.isIndexing = false;
    this.queue = [];
    this.isProcessingQueue = false;

    // Track file hashes to avoid re-embedding unchanged files
    this.fileHashes = {};
  }

  /**
   * Update settings dynamically
   */
  updateSettings(newTargetDir, newEmbeddingModel) {
    let folderChanged = false;
    if (newTargetDir && this.targetDir !== newTargetDir) {
      this.targetDir = newTargetDir;
      folderChanged = true;
    }
    if (newEmbeddingModel) {
      this.embeddingModel = newEmbeddingModel;
    }

    if (folderChanged) {
      this.stopWatcher();
      if (this.targetDir && fs.existsSync(this.targetDir)) {
        this.startWatcher();
      }
    }
  }

  /**
   * Start watching the target directory
   */
  startWatcher() {
    if (!this.targetDir) return;
    
    this.stopWatcher();

    console.log(`[Ingestion] Starting file watcher for: ${this.targetDir}`);
    
    this.watcher = chokidar.watch(this.targetDir, {
      ignored: /(^|[\/\\])\../, // Ignore hidden files/folders
      persistent: true,
      depth: 10,
      ignoreInitial: false // Process files that already exist on startup
    });

    this.watcher
      .on('add', filePath => {
        if (filePath.endsWith('.md')) {
          this.enqueueFile(filePath, 'add');
        }
      })
      .on('change', filePath => {
        if (filePath.endsWith('.md')) {
          this.enqueueFile(filePath, 'change');
        }
      })
      .on('unlink', filePath => {
        if (filePath.endsWith('.md')) {
          this.enqueueFile(filePath, 'unlink');
        }
      });
  }

  /**
   * Stop watching
   */
  stopWatcher() {
    if (this.watcher) {
      this.watcher.close();
      this.watcher = null;
      console.log('[Ingestion] Stopped file watcher');
    }
  }

  /**
   * Enqueue a file operation for sequential processing
   */
  enqueueFile(filePath, action) {
    // Avoid duplicate queue entries for the same file
    const existingIdx = this.queue.findIndex(item => item.filePath === filePath);
    if (existingIdx !== -1) {
      if (action === 'unlink') {
        this.queue[existingIdx] = { filePath, action }; // Unlink takes priority
      }
      return;
    }

    this.queue.push({ filePath, action });
    this.processQueue();
  }

  /**
   * Sequential queue worker
   */
  async processQueue() {
    if (this.isProcessingQueue) return;
    this.isProcessingQueue = true;

    while (this.queue.length > 0) {
      const item = this.queue.shift();
      try {
        if (item.action === 'unlink') {
          console.log(`[Ingestion] File deleted: ${item.filePath}`);
          this.vectorStore.removeChunksForFile(item.filePath);
          delete this.fileHashes[item.filePath];
        } else {
          await this.processFile(item.filePath);
        }
      } catch (error) {
        console.error(`[Ingestion] Error processing queued file ${item.filePath}:`, error.message);
      }
    }

    this.isProcessingQueue = false;
  }

  /**
   * Process a single Markdown file: read, hash check, chunk, embed, and store
   */
  async processFile(filePath) {
    try {
      if (!fs.existsSync(filePath)) return;

      const content = fs.readFileSync(filePath, 'utf8');
      const hash = crypto.createHash('md5').update(content).digest('hex');
      const stats = fs.statSync(filePath);
      const mtime = stats.mtimeMs;

      // Check if file content hash has changed to skip re-indexing
      if (this.fileHashes[filePath] === hash) {
        return; // File is unchanged
      }

      console.log(`[Ingestion] Processing file: ${filePath}`);
      this.isIndexing = true;

      // Remove existing chunks for this file first
      this.vectorStore.removeChunksForFile(filePath);

      // Split into structural chunks
      const rawChunks = this.chunkMarkdown(content, filePath, mtime);
      
      // Generate embeddings sequentially for chunks
      const completedChunks = [];
      for (let i = 0; i < rawChunks.length; i++) {
        const chunk = rawChunks[i];
        if (!chunk.content.trim()) continue;

        try {
          // Add a tiny snippet context to the embedding query for better retrieval context
          const prefix = chunk.metadata.parentHeader 
            ? `Context: [${chunk.fileName} > ${chunk.metadata.parentHeader}]\n` 
            : `Context: [${chunk.fileName}]\n`;
          const textToEmbed = prefix + chunk.content;

          const embedding = await generateEmbedding(textToEmbed, this.embeddingModel);
          chunk.embedding = embedding;
          completedChunks.push(chunk);
        } catch (err) {
          console.error(`[Ingestion] Failed embedding chunk ${i} of ${filePath}:`, err.message);
          // Continue with next chunk, don't fail entire file
        }
      }

      if (completedChunks.length > 0) {
        this.vectorStore.addChunks(completedChunks);
        this.fileHashes[filePath] = hash;
        console.log(`[Ingestion] Finished indexing ${completedChunks.length} chunks for ${filePath}`);
      } else {
        console.log(`[Ingestion] No chunks indexed for ${filePath}`);
      }

    } finally {
      this.isIndexing = false;
    }
  }

  /**
   * Structure-aware Markdown Chunker
   */
  chunkMarkdown(text, filePath, mtime) {
    const lines = text.split('\n');
    const fileName = path.basename(filePath);
    const chunks = [];
    
    let currentHeadings = []; // Heading hierarchy stack
    let accumulator = [];
    let currentWordCount = 0;
    let chunkIndex = 0;

    const emitChunk = () => {
      if (accumulator.length === 0) return;

      const chunkContent = accumulator.join('\n').trim();
      if (chunkContent.length > 10) { // Only index non-trivial chunks
        const parentHeader = currentHeadings.length > 0 
          ? currentHeadings[currentHeadings.length - 1] 
          : '';

        chunks.push({
          id: `${filePath}#chunk-${chunkIndex++}`,
          filePath,
          fileName,
          content: chunkContent,
          metadata: {
            parentHeader,
            headers: [...currentHeadings],
            wordCount: currentWordCount,
            mtime
          }
        });
      }

      accumulator = [];
      currentWordCount = 0;
    };

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const headingMatch = line.match(/^(#{1,6})\s+(.*)$/);

      if (headingMatch) {
        // Emit previous chunk before changing headings
        emitChunk();

        const level = headingMatch[1].length;
        const title = headingMatch[2].trim();

        // Adjust heading stack to match the level (1-indexed level vs 0-indexed array)
        currentHeadings = currentHeadings.slice(0, level - 1);
        currentHeadings[level - 1] = title;

        // Include the heading line in the next chunk
        accumulator.push(line);
      } else {
        accumulator.push(line);
        // Track approximate words
        const words = line.split(/\s+/).filter(Boolean).length;
        currentWordCount += words;

        // Smart split size threshold (approx 180 words, or 1000 chars)
        const charLength = accumulator.join('\n').length;
        
        // Split on blank lines if we've crossed thresholds to avoid cutting sentences
        if ((currentWordCount >= 180 || charLength >= 1000) && line.trim() === '') {
          emitChunk();
        }
      }
    }

    // Catch any trailing block
    emitChunk();

    return chunks;
  }

  /**
   * Walk directory and re-index everything
   */
  async triggerFullSync() {
    if (!this.targetDir || !fs.existsSync(this.targetDir)) {
      throw new Error(`Target directory "${this.targetDir}" does not exist`);
    }

    console.log('[Ingestion] Triggering full folder sync...');
    
    // Recursive directory walker
    const walk = dir => {
      let results = [];
      const list = fs.readdirSync(dir);
      list.forEach(file => {
        const filePath = path.join(dir, file);
        const stat = fs.statSync(filePath);
        if (stat && stat.isDirectory()) {
          // Skip hidden directories
          if (!file.startsWith('.')) {
            results = results.concat(walk(filePath));
          }
        } else if (file.endsWith('.md')) {
          results.push(filePath);
        }
      });
      return results;
    };

    const files = walk(this.targetDir);
    console.log(`[Ingestion] Found ${files.length} markdown files to sync`);

    // Add all active files to the processing queue
    for (const file of files) {
      this.enqueueFile(file, 'change');
    }

    // Identify and remove stale files from database
    const allDbDocs = this.vectorStore.getAllDocuments();
    allDbDocs.forEach(doc => {
      if (!files.includes(doc.filePath)) {
        this.enqueueFile(doc.filePath, 'unlink');
      }
    });

    // Wait until queue is clear
    return new Promise(resolve => {
      const check = setInterval(() => {
        if (!this.isProcessingQueue && this.queue.length === 0) {
          clearInterval(check);
          console.log('[Ingestion] Full sync completed');
          resolve({ filesSynced: files.length });
        }
      }, 500);
    });
  }
}
