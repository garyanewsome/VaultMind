import React, { useState, useEffect, useRef } from 'react';
import { chatStream } from '../utils/api';

export default function ChatInterface({ status, onOpenDocument }) {
  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      content: "Hello! I am VaultMind, your private offline notes assistant. Ask me questions about your notes, brainstorm creative connections, or explore thoughts securely stored in your local repository."
    }
  ]);
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const messagesEndRef = useRef(null);

  // Auto-scroll to bottom of messages
  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!input.trim() || isStreaming) return;

    const userText = input;
    setInput('');

    const userMessage = { role: 'user', content: userText };
    const placeholderAssistant = { role: 'assistant', content: '', references: [] };

    setMessages(prev => [...prev, userMessage, placeholderAssistant]);
    setIsStreaming(true);

    try {
      // Send message history (excluding the placeholder assistant message at the end)
      const chatHistory = [...messages, userMessage];
      
      await chatStream({
        messages: chatHistory,
        model: status?.config?.llmModel,
        onReferences: (references) => {
          setMessages(prev => {
            const copy = [...prev];
            const last = copy[copy.length - 1];
            last.references = references;
            return copy;
          });
        },
        onChunk: (textChunk) => {
          setMessages(prev => {
            const copy = [...prev];
            const last = copy[copy.length - 1];
            last.content += textChunk;
            return copy;
          });
        },
        onError: (errorMessage) => {
          setMessages(prev => {
            const copy = [...prev];
            const last = copy[copy.length - 1];
            last.content += `\n\n*(Connection lost or model error: ${errorMessage})*`;
            return copy;
          });
          setIsStreaming(false);
        },
        onDone: () => {
          setIsStreaming(false);
        }
      });
    } catch (err) {
      console.error('[ChatInterface] Streaming failure:', err);
      setMessages(prev => {
        const copy = [...prev];
        const last = copy[copy.length - 1];
        last.content += `\n\n*(Error calling API: ${err.message || err})*`;
        return copy;
      });
      setIsStreaming(false);
    }
  };

  return (
    <div className="chat-container">
      {/* Messages Viewport */}
      <div className="messages-list">
        {messages.map((msg, index) => (
          <div key={index} className={`message-wrapper ${msg.role}`}>
            <div className="message-bubble">
              <span style={{ whiteSpace: 'pre-wrap' }}>
                {msg.content}
              </span>

              {/* Display loading indicator on the empty streaming message bubble */}
              {isStreaming && msg.role === 'assistant' && msg.content === '' && (
                <div className="typing-dots" style={{ margin: '0.25rem 0' }}>
                  <span></span>
                  <span></span>
                  <span></span>
                </div>
              )}

              {/* Source References */}
              {msg.references && msg.references.length > 0 && (
                <div className="references-section">
                  <div className="references-title">Injected Note Contexts:</div>
                  <div className="reference-chips">
                    {msg.references.map((ref) => {
                      const label = ref.parentHeader 
                        ? `${ref.fileName} › ${ref.parentHeader}` 
                        : ref.fileName;
                      const pct = (ref.similarity * 100).toFixed(0);
                      return (
                        <button
                          key={ref.id}
                          className="reference-chip"
                          onClick={() => onOpenDocument(ref.filePath, ref.fileName, ref.id)}
                          title={`Similarity match: ${pct}%`}
                        >
                          📚 {label} ({pct}%)
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
            <div className="message-meta">
              {msg.role === 'user' ? 'You' : 'VaultMind Offline Engine'}
            </div>
          </div>
        ))}
        <div ref={messagesEndRef} />
      </div>

      {/* Input bar */}
      <div className="chat-input-area">
        <form onSubmit={handleSubmit} className="chat-input-form">
          <input
            type="text"
            className="chat-input"
            value={input}
            onChange={e => setInput(e.target.value)}
            placeholder={
              !status?.ollamaConnected
                ? "Waiting for Ollama connectivity..."
                : isStreaming
                ? "Brainstorming offline response..."
                : "Ask anything about your notes, e.g., 'Summary of recent project goals'..."
            }
            disabled={!status?.ollamaConnected || isStreaming}
          />
          <button
            type="submit"
            className="send-btn"
            disabled={!status?.ollamaConnected || isStreaming || !input.trim()}
          >
            {isStreaming ? '...' : 'Ask'}
          </button>
        </form>
        {!status?.ollamaConnected && (
          <div style={{ fontSize: '0.75rem', color: 'var(--accent-error)', marginTop: '0.5rem', textAlign: 'center' }}>
            ⚠️ Offline Chat requires Ollama to be running with model "{status?.config?.llmModel || 'llama3'}".
          </div>
        )}
      </div>
    </div>
  );
}
