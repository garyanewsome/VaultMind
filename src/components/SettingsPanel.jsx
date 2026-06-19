import React, { useState, useEffect } from 'react';
import { saveSettings, triggerIndex } from '../utils/api';

export default function SettingsPanel({ status, onUpdate }) {
  const [targetDir, setTargetDir] = useState('');
  const [embeddingModel, setEmbeddingModel] = useState('nomic-embed-text');
  const [llmModel, setLlmModel] = useState('llama3');
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [message, setMessage] = useState(null);

  // Synchronize state from status on mount or update
  useEffect(() => {
    if (status?.config) {
      setTargetDir(status.config.targetDir || '');
      setEmbeddingModel(status.config.embeddingModel || 'nomic-embed-text');
      setLlmModel(status.config.llmModel || 'llama3');
    }
  }, [status]);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      await saveSettings({ targetDir, embeddingModel, llmModel });
      setMessage({ type: 'success', text: 'Settings updated successfully!' });
      onUpdate();
    } catch (err) {
      setMessage({ type: 'error', text: err.message || 'Failed to update settings.' });
    } finally {
      setSaving(false);
    }
  };

  const handleSync = async () => {
    setSyncing(true);
    setMessage(null);
    try {
      const res = await triggerIndex();
      setMessage({
        type: 'success',
        text: `Ingestion database sync complete! Synced files: ${res.filesSynced || 0}`
      });
      onUpdate();
    } catch (err) {
      setMessage({ type: 'error', text: err.message || 'Error executing manual folder sync.' });
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div style={{ flex: 1, padding: '2rem', overflowY: 'auto' }}>
      <div style={{ maxWidth: '700px' }}>
        <h2 style={{ fontSize: '1.75rem', marginBottom: '0.5rem' }}>System Settings</h2>
        <p style={{ color: 'var(--text-secondary)', marginBottom: '2rem' }}>
          Configure offline workspace paths, select local Large Language Models, and manage indexing status.
        </p>

        {message && (
          <div style={{
            padding: '1rem',
            borderRadius: 'var(--radius-md)',
            marginBottom: '1.5rem',
            border: '1px solid',
            background: message.type === 'success' ? 'rgba(16, 185, 129, 0.1)' : 'rgba(239, 68, 68, 0.1)',
            borderColor: message.type === 'success' ? 'var(--accent-success)' : 'var(--accent-error)',
            color: message.type === 'success' ? 'var(--accent-success)' : 'var(--accent-error)',
            fontSize: '0.95rem'
          }}>
            {message.text}
          </div>
        )}

        <form onSubmit={handleSave} className="glass-panel" style={{ padding: '2rem', borderRadius: 'var(--radius-lg)', marginBottom: '2rem' }}>
          <div className="settings-grid" style={{ padding: 0 }}>
            {/* Folder Directory path */}
            <div className="form-group">
              <label className="form-label">Markdown Folder Path</label>
              <input
                type="text"
                className="form-control"
                value={targetDir}
                onChange={e => setTargetDir(e.target.value)}
                placeholder="/absolute/path/to/markdown/vault"
                required
              />
              <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                Absolute or relative path to a local directory containing your Markdown notes.
              </span>
            </div>

            {/* Embedding Model */}
            <div className="form-group">
              <label className="form-label">Embedding Model</label>
              <select
                className="form-control"
                value={embeddingModel}
                onChange={e => setEmbeddingModel(e.target.value)}
              >
                {status?.availableModels?.map(model => (
                  <option key={model} value={model}>{model}</option>
                ))}
                {!status?.availableModels?.some(m => m.startsWith('nomic-embed-text')) && (
                  <option value="nomic-embed-text">nomic-embed-text (Not downloaded)</option>
                )}
                {!status?.availableModels?.some(m => m.startsWith('all-minilm')) && (
                  <option value="all-minilm">all-minilm (Not downloaded)</option>
                )}
              </select>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                Outputs semantic vectors. <strong>nomic-embed-text</strong> is highly recommended.
              </span>
            </div>

            {/* LLM Model */}
            <div className="form-group">
              <label className="form-label">Language Model (LLM)</label>
              <select
                className="form-control"
                value={llmModel}
                onChange={e => setLlmModel(e.target.value)}
              >
                {status?.availableModels?.map(model => (
                  <option key={model} value={model}>{model}</option>
                ))}
                {!status?.availableModels?.some(m => m.startsWith('llama3')) && (
                  <option value="llama3">llama3 (Not downloaded)</option>
                )}
                {!status?.availableModels?.some(m => m.startsWith('mistral')) && (
                  <option value="mistral">mistral (Not downloaded)</option>
                )}
              </select>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                Synthesizes chat responses. Make sure the model is pulled in Ollama.
              </span>
            </div>

            <button type="submit" className="primary-btn" disabled={saving} style={{ alignSelf: 'flex-start', marginTop: '1rem' }}>
              {saving ? 'Saving...' : 'Save Configuration'}
            </button>
          </div>
        </form>

        {/* Database Index Control Panel */}
        <div className="glass-panel" style={{ padding: '2rem', borderRadius: 'var(--radius-lg)' }}>
          <h3 style={{ fontSize: '1.25rem', marginBottom: '0.5rem' }}>Database Diagnostics</h3>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.95rem', marginBottom: '1.5rem' }}>
            VaultMind automatically monitors your folder files, but you can force an index scan if a note hasn't synced correctly.
          </p>

          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            gap: '1rem',
            marginBottom: '1.5rem',
            background: 'rgba(0,0,0,0.2)',
            padding: '1rem',
            borderRadius: 'var(--radius-md)',
            border: '1px solid var(--border-light)'
          }}>
            <div style={{ textAlign: 'center' }}>
              <span style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-muted)' }}>Indexed Files</span>
              <span style={{ fontSize: '1.5rem', fontWeight: 600 }}>{status?.stats?.totalDocuments || 0}</span>
            </div>
            <div style={{ textAlign: 'center' }}>
              <span style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-muted)' }}>Total Text Chunks</span>
              <span style={{ fontSize: '1.5rem', fontWeight: 600 }}>{status?.stats?.totalChunks || 0}</span>
            </div>
            <div style={{ textAlign: 'center' }}>
              <span style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-muted)' }}>Ollama Connection</span>
              <span style={{
                fontSize: '1.1rem',
                fontWeight: 600,
                color: status?.ollamaConnected ? 'var(--accent-success)' : 'var(--accent-error)'
              }}>
                {status?.ollamaConnected ? 'Online' : 'Offline'}
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '1rem' }}>
            <button
              onClick={handleSync}
              className="secondary-btn"
              disabled={syncing || !status?.ollamaConnected}
            >
              {syncing ? 'Scanning & Indexing...' : 'Force Full Folder Re-Sync'}
            </button>
          </div>

          {!status?.ollamaConnected && (
            <p style={{ color: 'var(--accent-error)', fontSize: '0.8rem', marginTop: '1rem' }}>
              ⚠️ Make sure Ollama is open and running in your background to enable semantic embedding.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
