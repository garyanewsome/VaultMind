import fs from 'fs';
import path from 'path';

/**
 * A lightweight, zero-dependency, local vector database.
 * Persists chunks and their embeddings to a local JSON file.
 */
export class VectorStore {
  constructor(dbPath = null) {
    // Default to workspace root .vaultmind/db.json
    this.dbPath = dbPath || path.join(process.cwd(), '.vaultmind', 'db.json');
    this.chunks = [];
    this.load();
  }

  /**
   * Load database from disk
   */
  load() {
    try {
      if (fs.existsSync(this.dbPath)) {
        const data = fs.readFileSync(this.dbPath, 'utf8');
        const parsed = JSON.parse(data);
        this.chunks = parsed.chunks || [];
        console.log(`[VectorStore] Loaded ${this.chunks.length} chunks from ${this.dbPath}`);
      } else {
        this.chunks = [];
        console.log(`[VectorStore] No database found at ${this.dbPath}. Created empty database in memory.`);
      }
    } catch (error) {
      console.error('[VectorStore] Error loading database:', error);
      this.chunks = [];
    }
  }

  /**
   * Save database to disk
   */
  save() {
    try {
      const dir = path.dirname(this.dbPath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.writeFileSync(this.dbPath, JSON.stringify({ chunks: this.chunks }, null, 2), 'utf8');
      console.log(`[VectorStore] Saved ${this.chunks.length} chunks to ${this.dbPath}`);
    } catch (error) {
      console.error('[VectorStore] Error saving database:', error);
    }
  }

  /**
   * Add chunks to database
   * @param {Array} newChunks 
   */
  addChunks(newChunks) {
    // Add new chunks. We can identify existing chunks by combining filePath and chunkIndex.
    // If a chunk with same ID exists, we replace it.
    newChunks.forEach(chunk => {
      const idx = this.chunks.findIndex(c => c.id === chunk.id);
      if (idx !== -1) {
        this.chunks[idx] = chunk;
      } else {
        this.chunks.push(chunk);
      }
    });
    this.save();
  }

  /**
   * Remove all chunks associated with a specific file path
   * @param {string} filePath 
   */
  removeChunksForFile(filePath) {
    const originalLength = this.chunks.length;
    this.chunks = this.chunks.filter(c => c.filePath !== filePath);
    if (this.chunks.length !== originalLength) {
      console.log(`[VectorStore] Removed ${originalLength - this.chunks.length} chunks for file: ${filePath}`);
      this.save();
    }
  }

  /**
   * Calculate Cosine Similarity between two arrays of numbers
   * @param {Array<number>} vecA 
   * @param {Array<number>} vecB 
   * @returns {number}
   */
  cosineSimilarity(vecA, vecB) {
    if (!vecA || !vecB || vecA.length !== vecB.length) return 0;
    let dotProduct = 0;
    let normA = 0;
    let normB = 0;
    for (let i = 0; i < vecA.length; i++) {
      dotProduct += vecA[i] * vecB[i];
      normA += vecA[i] * vecA[i];
      normB += vecB[i] * vecB[i];
    }
    if (normA === 0 || normB === 0) return 0;
    return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
  }

  /**
   * Find top K chunks similar to a query embedding
   * @param {Array<number>} queryEmbedding 
   * @param {number} topK 
   * @param {number} minSimilarity 
   * @returns {Array} List of matched chunks with their similarity scores
   */
  search(queryEmbedding, topK = 5, minSimilarity = 0.0) {
    if (!queryEmbedding) return [];
    
    const results = this.chunks.map(chunk => {
      const similarity = this.cosineSimilarity(queryEmbedding, chunk.embedding);
      return {
        ...chunk,
        similarity
      };
    });

    return results
      .filter(r => r.similarity >= minSimilarity)
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, topK);
  }

  /**
   * Get summaries of all indexed documents (file path, name, chunk count, last modified)
   * @returns {Array}
   */
  getAllDocuments() {
    const docMap = {};
    this.chunks.forEach(chunk => {
      const fp = chunk.filePath;
      if (!docMap[fp]) {
        docMap[fp] = {
          filePath: fp,
          fileName: chunk.fileName,
          chunkCount: 0,
          lastModified: chunk.metadata?.mtime || 0,
          wordCount: 0
        };
      }
      docMap[fp].chunkCount++;
      docMap[fp].wordCount += chunk.metadata?.wordCount || 0;
      if (chunk.metadata?.mtime && chunk.metadata.mtime > docMap[fp].lastModified) {
        docMap[fp].lastModified = chunk.metadata.mtime;
      }
    });
    return Object.values(docMap);
  }

  /**
   * Clear all indexed chunks
   */
  clear() {
    this.chunks = [];
    this.save();
  }
}
