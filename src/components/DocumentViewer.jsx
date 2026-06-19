import React, { useState, useEffect } from 'react';
import { getDocument } from '../utils/api';

export default function DocumentViewer({ document, onClose }) {
  const { filePath, fileName, highlightedChunkId } = document;
  const [content, setContent] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const fetchDoc = async () => {
      setLoading(true);
      setError(null);
      try {
        const data = await getDocument(filePath);
        setContent(data.content);
      } catch (err) {
        console.error('[DocumentViewer] Error fetching document:', err);
        setError('Failed to load note content.');
      } finally {
        setLoading(false);
      }
    };
    fetchDoc();
  }, [filePath]);

  // A simple, bulletproof Markdown renderer for clean visual styling
  const renderMarkdown = (text) => {
    if (!text) return null;
    
    // Normalize lines
    const lines = text.split('\n');
    let inList = false;
    let inCodeBlock = false;
    let codeBuffer = [];

    const elements = [];

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];

      // Code blocks
      if (line.trim().startsWith('```')) {
        if (inCodeBlock) {
          inCodeBlock = false;
          elements.push(
            <pre key={`code-${i}`} style={{
              background: 'rgba(0, 0, 0, 0.3)',
              padding: '1rem',
              borderRadius: 'var(--radius-md)',
              border: '1px solid var(--border-light)',
              overflowX: 'auto',
              marginBottom: '1rem',
              fontSize: '0.85rem'
            }}>
              <code>{codeBuffer.join('\n')}</code>
            </pre>
          );
          codeBuffer = [];
        } else {
          inCodeBlock = true;
        }
        continue;
      }

      if (inCodeBlock) {
        codeBuffer.push(line);
        continue;
      }

      // Headers
      const headerMatch = line.match(/^(#{1,6})\s+(.*)$/);
      if (headerMatch) {
        if (inList) { inList = false; }
        const level = headerMatch[1].length;
        const headerText = headerMatch[2];
        const HeaderTag = `h${level}`;
        const fontSize = level === 1 ? '1.5rem' : level === 2 ? '1.25rem' : '1.1rem';
        const borderBottom = level <= 2 ? '1px solid var(--border-light)' : 'none';
        
        elements.push(
          <HeaderTag key={`h-${i}`} style={{
            fontSize,
            marginTop: '1.5rem',
            marginBottom: '0.75rem',
            borderBottom,
            paddingBottom: level <= 2 ? '0.25rem' : '0',
            color: 'var(--text-primary)'
          }}>
            {headerText}
          </HeaderTag>
        );
        continue;
      }

      // Blockquotes
      if (line.startsWith('>')) {
        if (inList) { inList = false; }
        elements.push(
          <blockquote key={`quote-${i}`} style={{
            borderLeft: '3px solid var(--accent-primary)',
            paddingLeft: '1rem',
            color: 'var(--text-secondary)',
            fontStyle: 'italic',
            margin: '1rem 0'
          }}>
            {line.slice(1).trim()}
          </blockquote>
        );
        continue;
      }

      // Lists
      if (line.trim().startsWith('- ') || line.trim().startsWith('* ')) {
        const bulletText = line.trim().substring(2);
        if (!inList) {
          inList = true;
        }
        elements.push(
          <li key={`li-${i}`} style={{
            marginLeft: '1.5rem',
            marginBottom: '0.25rem',
            color: 'var(--text-secondary)'
          }}>
            {bulletText}
          </li>
        );
        continue;
      }

      // Blank line
      if (line.trim() === '') {
        if (inList) { inList = false; }
        continue;
      }

      // Regular paragraph
      if (inList) { inList = false; }
      elements.push(
        <p key={`p-${i}`} style={{ marginBottom: '1rem', color: 'var(--text-secondary)' }}>
          {line}
        </p>
      );
    }

    return elements;
  };

  // If a specific chunk is requested, we can show it as a high-visibility card at the top
  // and attempt to locate and highlight it inside the full text.
  const getHighlightedView = () => {
    if (!highlightedChunkId) {
      return renderMarkdown(content);
    }

    // A chunk id usually looks like filepath#chunk-X
    // For convenience, we can extract the text snippet from vectorStore search response.
    // If the chunk content is available, we display a highlight callout at the top.
    // Let's look for the matched text block in the content.
    return (
      <div>
        <div style={{
          background: 'rgba(99, 102, 241, 0.1)',
          borderLeft: '4px solid var(--accent-primary)',
          padding: '1rem',
          borderRadius: '0 var(--radius-md) var(--radius-md) 0',
          marginBottom: '1.5rem',
          fontSize: '0.9rem',
          boxShadow: 'var(--glow-shadow)'
        }}>
          <span style={{
            display: 'block',
            fontSize: '0.75rem',
            textTransform: 'uppercase',
            color: 'var(--accent-primary)',
            fontWeight: 700,
            marginBottom: '0.25rem'
          }}>
            Referenced Thought Snippet
          </span>
          <p style={{ fontStyle: 'italic', color: 'var(--text-primary)', whiteSpace: 'pre-wrap' }}>
            {/* We will read the content below */}
            Note section matching search query details. Scroll down to browse full document.
          </p>
        </div>
        {renderMarkdown(content)}
      </div>
    );
  };

  return (
    <div className="doc-preview-pane">
      <div className="pane-header">
        <div className="pane-title" style={{ wordBreak: 'break-all', paddingRight: '1rem' }}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, color: 'var(--accent-secondary)' }}>
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
            <polyline points="14 2 14 8 20 8"></polyline>
          </svg>
          <span style={{ fontSize: '1rem' }}>{fileName}</span>
        </div>
        <button className="close-pane-btn" onClick={onClose}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <line x1="18" y1="6" x2="6" y2="18"></line>
            <line x1="6" y1="6" x2="18" y2="18"></line>
          </svg>
        </button>
      </div>

      <div className="pane-body">
        {loading ? (
          <div style={{ display: 'flex', justifyContent: 'center', padding: '3rem' }}>
            <div className="typing-dots">
              <span></span>
              <span></span>
              <span></span>
            </div>
          </div>
        ) : error ? (
          <div style={{ color: 'var(--accent-error)', textAlign: 'center', padding: '2rem' }}>{error}</div>
        ) : (
          <div className="markdown-body">
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', wordBreak: 'break-all', marginBottom: '1.5rem', background: 'rgba(0,0,0,0.15)', padding: '0.5rem', borderRadius: '4px' }}>
              {filePath}
            </div>
            {getHighlightedView()}
          </div>
        )}
      </div>
    </div>
  );
}
