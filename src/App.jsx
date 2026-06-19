import React, { useState, useEffect } from 'react';
import { getStatus } from './utils/api';
import ChatInterface from './components/ChatInterface';
import SemanticSearch from './components/SemanticSearch';
import NoteGraph from './components/NoteGraph';
import SettingsPanel from './components/SettingsPanel';
import DocumentViewer from './components/DocumentViewer';

export default function App() {
  const [activeTab, setActiveTab] = useState('chat');
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [activeDocument, setActiveDocument] = useState(null); // { filePath, fileName, highlightedChunkId }

  // Refresh status info from backend
  const refreshStatus = async () => {
    try {
      const data = await getStatus();
      setStatus(data);
      setError(null);
    } catch (err) {
      console.error('[App] Failed fetching backend status:', err);
      setError('Cannot connect to VaultMind server. Make sure the backend is running.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshStatus();
    // Poll status every 5 seconds to catch Ollama updates and file watcher events
    const timer = setInterval(refreshStatus, 5000);
    return () => clearInterval(timer);
  }, []);

  const handleOpenDocument = (filePath, fileName, highlightedChunkId = null) => {
    setActiveDocument({ filePath, fileName, highlightedChunkId });
  };

  const handleCloseDocument = () => {
    setActiveDocument(null);
  };

  // SVG Icons
  const ChatIcon = () => (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
    </svg>
  );

  const SearchIcon = () => (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="11" cy="11" r="8"></circle>
      <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
    </svg>
  );

  const GraphIcon = () => (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="18" cy="5" r="3"></circle>
      <circle cx="6" cy="12" r="3"></circle>
      <circle cx="18" cy="19" r="3"></circle>
      <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line>
      <line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line>
    </svg>
  );

  const SettingsIcon = () => (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="3"></circle>
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
    </svg>
  );

  const SynapseIcon = () => (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
    </svg>
  );

  return (
    <div className="app-container">
      {/* Sidebar Navigation */}
      <aside className="sidebar glass-panel">
        <div className="sidebar-header-wrapper">
          <div className="sidebar-header">
            <span className="sidebar-logo">
              <span className="sidebar-logo-icon">
                <SynapseIcon />
              </span>
              VaultMind
            </span>
          </div>

          <nav>
            <ul className="nav-links">
              <li>
                <button
                  className={`nav-btn ${activeTab === 'chat' ? 'active' : ''}`}
                  onClick={() => setActiveTab('chat')}
                >
                  <ChatIcon />
                  Chat Assistant
                </button>
              </li>
              <li>
                <button
                  className={`nav-btn ${activeTab === 'search' ? 'active' : ''}`}
                  onClick={() => setActiveTab('search')}
                >
                  <SearchIcon />
                  Semantic Search
                </button>
              </li>
              <li>
                <button
                  className={`nav-btn ${activeTab === 'graph' ? 'active' : ''}`}
                  onClick={() => setActiveTab('graph')}
                >
                  <GraphIcon />
                  Note Connections
                </button>
              </li>
              <li>
                <button
                  className={`nav-btn ${activeTab === 'settings' ? 'active' : ''}`}
                  onClick={() => setActiveTab('settings')}
                >
                  <SettingsIcon />
                  Settings
                </button>
              </li>
            </ul>
          </nav>
        </div>

        {/* Sync & Connection Status */}
        <div className="status-badge">
          <div className={`status-dot ${status?.ollamaConnected ? 'online' : ''}`} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
            <span>Ollama: {status?.ollamaConnected ? 'Online' : 'Offline'}</span>
            <span style={{ fontSize: '0.7rem', opacity: 0.6 }}>
              Indexed: {status?.stats?.totalDocuments || 0} notes / {status?.stats?.totalChunks || 0} chunks
            </span>
          </div>
        </div>
      </aside>

      {/* Main View Area with split-pane for documents */}
      <main className="main-content">
        {error && (
          <div style={{
            background: 'var(--accent-error)',
            color: 'white',
            padding: '0.75rem 1.5rem',
            fontSize: '0.9rem',
            textAlign: 'center',
            position: 'absolute',
            top: 0, left: 0, right: 0, zIndex: 10
          }}>
            {error}
          </div>
        )}

        <div className="view-container">
          {/* Main content according to active tab */}
          {activeTab === 'chat' && (
            <ChatInterface 
              status={status} 
              onOpenDocument={handleOpenDocument} 
            />
          )}

          {activeTab === 'search' && (
            <SemanticSearch 
              onOpenDocument={handleOpenDocument} 
            />
          )}

          {activeTab === 'graph' && (
            <NoteGraph 
              onOpenDocument={handleOpenDocument} 
            />
          )}

          {activeTab === 'settings' && (
            <SettingsPanel 
              status={status} 
              onUpdate={refreshStatus} 
            />
          )}

          {/* Right split panel for document viewer */}
          {activeDocument && (
            <DocumentViewer
              document={activeDocument}
              onClose={handleCloseDocument}
            />
          )}
        </div>
      </main>
    </div>
  );
}
