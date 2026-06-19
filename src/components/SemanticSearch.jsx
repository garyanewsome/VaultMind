import React, { useState } from 'react';
import { search } from '../utils/api';

export default function SemanticSearch({ onOpenDocument }) {
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(5);
  const [minSimilarity, setMinSimilarity] = useState(20); // Slider values 0-100
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState([]);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState(null);

  const handleSearch = async (e) => {
    e.preventDefault();
    if (!query.trim()) return;

    setLoading(true);
    setError(null);
    setSearched(true);
    try {
      const thresholdVal = minSimilarity / 100;
      const data = await search(query, limit, thresholdVal);
      setResults(data.results || []);
    } catch (err) {
      console.error('[SemanticSearch] Error querying vectors:', err);
      setError(err.message || 'Error occurred during semantic search.');
    } finally {
      setLoading(false);
    }
  };

  const getScoreColor = (score) => {
    if (score >= 0.7) return 'var(--accent-success)';
    if (score >= 0.4) return 'var(--accent-secondary)';
    return 'var(--text-muted)';
  };

  return (
    <div className="search-view">
      <h2 style={{ fontSize: '1.75rem', marginBottom: '0.5rem' }}>Semantic Search</h2>
      <p style={{ color: 'var(--text-secondary)', marginBottom: '2rem' }}>
        Search your entire markdown notes archive using conceptual relationships instead of strict keyword matching.
      </p>

      {/* Query Bar */}
      <form onSubmit={handleSearch} style={{ marginBottom: '2rem' }}>
        <div className="search-bar-container">
          <input
            type="text"
            className="chat-input"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Type a concept, e.g., 'synthesizer saturation glide parameters' or 'todo items for next week'..."
            disabled={loading}
          />
          <button type="submit" className="send-btn" disabled={loading || !query.trim()}>
            {loading ? 'Searching...' : 'Search'}
          </button>
        </div>

        {/* Filters and Thresholds */}
        <div className="glass-panel" style={{
          padding: '1rem 1.5rem',
          borderRadius: 'var(--radius-md)',
          display: 'flex',
          gap: '2rem',
          flexWrap: 'wrap'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
              Similarity Threshold: <strong>{minSimilarity}%</strong>
            </span>
            <input
              type="range"
              min="0"
              max="100"
              value={minSimilarity}
              onChange={e => setMinSimilarity(Number(e.target.value))}
              style={{ accentColor: 'var(--accent-primary)', cursor: 'pointer', width: '120px' }}
            />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
              Result Count: <strong>{limit}</strong>
            </span>
            <input
              type="range"
              min="1"
              max="20"
              value={limit}
              onChange={e => setLimit(Number(e.target.value))}
              style={{ accentColor: 'var(--accent-primary)', cursor: 'pointer', width: '100px' }}
            />
          </div>
        </div>
      </form>

      {/* Results Section */}
      {error && (
        <div style={{
          color: 'var(--accent-error)',
          padding: '1rem',
          borderRadius: 'var(--radius-md)',
          background: 'rgba(239, 68, 68, 0.1)',
          border: '1px solid var(--accent-error)',
          marginBottom: '1rem'
        }}>
          {error}
        </div>
      )}

      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '4rem' }}>
          <div className="typing-dots">
            <span></span>
            <span></span>
            <span></span>
          </div>
        </div>
      ) : results.length > 0 ? (
        <div className="search-results-list">
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: '0.5rem' }}>
            Found {results.length} relevant notes matching your thought concepts
          </div>
          {results.map((result) => {
            const pct = (result.similarity * 100).toFixed(1);
            return (
              <div
                key={result.id}
                className="search-result-card glass-panel"
                onClick={() => onOpenDocument(result.filePath, result.fileName, result.id)}
              >
                <div className="result-card-header">
                  <span className="result-card-title">
                    {result.fileName} 
                    {result.metadata?.parentHeader && (
                      <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>
                        {' '}› {result.metadata.parentHeader}
                      </span>
                    )}
                  </span>
                  <span className="result-card-score" style={{ color: getScoreColor(result.similarity) }}>
                    Similarity: {pct}%
                  </span>
                </div>
                <div className="result-card-snippet">
                  {result.content}
                </div>
              </div>
            );
          })}
        </div>
      ) : searched ? (
        <div style={{ textAlign: 'center', color: 'var(--text-secondary)', padding: '3rem' }}>
          No notes matched your search concepts. Try adjusting the similarity threshold slider lower.
        </div>
      ) : (
        <div style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '4rem' }}>
          💡 Type a concept above to search across notes.
        </div>
      )}
    </div>
  );
}
