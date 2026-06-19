const BASE_URL = ''; // Relative paths since Vite proxies to Express in dev

/**
 * Fetch general backend status, indexing stats, and document index
 */
export async function getStatus() {
  const res = await fetch(`${BASE_URL}/api/status`);
  if (!res.ok) throw new Error('Failed to get status');
  return res.json();
}

/**
 * Update folder settings and models
 */
export async function saveSettings(settings) {
  const res = await fetch(`${BASE_URL}/api/settings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(settings)
  });
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.error || 'Failed to save settings');
  }
  return res.json();
}

/**
 * Trigger manual re-index of target notes folder
 */
export async function triggerIndex() {
  const res = await fetch(`${BASE_URL}/api/index`, {
    method: 'POST'
  });
  if (!res.ok) throw new Error('Failed to trigger indexing');
  return res.json();
}

/**
 * Semantic vector search
 */
export async function search(query, limit = 10, minSimilarity = 0.2) {
  const res = await fetch(`${BASE_URL}/api/search`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, limit, minSimilarity })
  });
  if (!res.ok) throw new Error('Search request failed');
  return res.json();
}

/**
 * Fetch full markdown note file content
 */
export async function getDocument(filePath) {
  const res = await fetch(`${BASE_URL}/api/document?filePath=${encodeURIComponent(filePath)}`);
  if (!res.ok) throw new Error('Failed to fetch document');
  return res.json();
}

/**
 * Establishes a POST SSE stream for chat completions
 */
export async function chatStream({ messages, model, onReferences, onChunk, onError, onDone }) {
  try {
    const response = await fetch(`${BASE_URL}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages, model })
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      throw new Error(`Chat API error (${response.status}): ${errorText}`);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop(); // Keep remaining incomplete line

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || !trimmed.startsWith('data: ')) continue;
        
        const jsonStr = trimmed.substring(6);
        try {
          const payload = JSON.parse(jsonStr);
          if (payload.type === 'references') {
            onReferences(payload.references);
          } else if (payload.type === 'content') {
            onChunk(payload.content);
          } else if (payload.type === 'error') {
            onError(payload.error);
          } else if (payload.type === 'done') {
            onDone();
          }
        } catch (e) {
          console.error('[API] Error parsing SSE JSON payload:', e);
        }
      }
    }

    // Process any remaining text in buffer
    if (buffer.trim() && buffer.startsWith('data: ')) {
      try {
        const payload = JSON.parse(buffer.substring(6).trim());
        if (payload.type === 'content') onChunk(payload.content);
        else if (payload.type === 'done') onDone();
      } catch (e) {
        // Ignore
      }
    }
  } catch (error) {
    console.error('[API] Stream error:', error);
    onError(error.message || 'Network stream error');
  }
}

/**
 * Fetch semantic connection graph data
 */
export async function getGraphData(threshold = 0.45) {
  const res = await fetch(`/api/graph?threshold=${threshold}`);
  if (!res.ok) throw new Error('Failed to fetch graph data');
  return res.json();
}

