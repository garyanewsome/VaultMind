import { Readable } from 'stream';

const OLLAMA_HOST = process.env.OLLAMA_HOST || 'http://localhost:11434';

/**
 * Check if Ollama is running at the configured host
 * @returns {Promise<boolean>}
 */
export async function checkOllamaStatus() {
  try {
    const res = await fetch(`${OLLAMA_HOST}/api/tags`, { signal: AbortSignal.timeout(2000) });
    return res.status === 200;
  } catch (error) {
    return false;
  }
}

/**
 * Fetch available models from Ollama
 * @returns {Promise<Array<string>>} List of model names
 */
export async function listModels() {
  try {
    const res = await fetch(`${OLLAMA_HOST}/api/tags`);
    if (!res.ok) throw new Error(`Ollama list models failed: ${res.statusText}`);
    const data = await res.json();
    return (data.models || []).map(m => m.name);
  } catch (error) {
    console.error('[Ollama] Error listing models:', error);
    return [];
  }
}

/**
 * Generate semantic embedding for a text chunk
 * @param {string} text 
 * @param {string} model 
 * @returns {Promise<Array<number>>} 768-dimensional float array
 */
export async function generateEmbedding(text, model = 'nomic-embed-text') {
  try {
    // Try newer /api/embed first
    let res = await fetch(`${OLLAMA_HOST}/api/embed`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, input: text })
    });

    if (res.status === 200) {
      const data = await res.json();
      if (data.embeddings && data.embeddings.length > 0) {
        return data.embeddings[0];
      }
    }

    // Fallback to legacy /api/embeddings
    res = await fetch(`${OLLAMA_HOST}/api/embeddings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, prompt: text })
    });

    if (!res.ok) {
      throw new Error(`Ollama embedding generation failed with status: ${res.status}`);
    }

    const data = await res.json();
    if (!data.embedding) {
      throw new Error('No embedding returned from Ollama response');
    }
    return data.embedding;
  } catch (error) {
    console.error(`[Ollama] Error generating embedding with model "${model}":`, error.message);
    throw error;
  }
}

/**
 * Streams chat response from local LLM
 * @param {Array} messages 
 * @param {string} model 
 * @param {Function} onChunk Callback when a stream chunk is received
 * @returns {Promise<void>}
 */
export async function streamChatCompletion(messages, model = 'llama3', onChunk) {
  const res = await fetch(`${OLLAMA_HOST}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      messages,
      stream: true,
      options: {
        temperature: 0.7
      }
    })
  });

  if (!res.ok) {
    const errorText = await res.text().catch(() => '');
    throw new Error(`Ollama chat completion failed with status ${res.status}: ${errorText}`);
  }

  const decoder = new TextDecoder();
  let buffer = '';

  for await (const chunk of res.body) {
    buffer += decoder.decode(chunk, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop(); // Keep last incomplete line

    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        const json = JSON.parse(line);
        if (json.message && json.message.content) {
          onChunk(json.message.content, json.done);
        } else if (json.done) {
          onChunk('', true);
        }
      } catch (e) {
        console.error('[Ollama] Error parsing stream JSON line:', e);
      }
    }
  }

  // Handle final residue in buffer if any
  const finalDecoded = decoder.decode();
  buffer += finalDecoded;
  if (buffer.trim()) {
    try {
      const json = JSON.parse(buffer);
      if (json.message && json.message.content) {
        onChunk(json.message.content, json.done);
      }
    } catch (e) {
      // Ignore
    }
  }
}
