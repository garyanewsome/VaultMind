import React, { useEffect, useRef, useState } from 'react';
import { getGraphData } from '../utils/api';

export default function NoteGraph({ onOpenDocument }) {
  const canvasRef = useRef(null);
  const [threshold, setThreshold] = useState(40); // Slider values 20-80 (0.20 - 0.80)
  const [data, setData] = useState({ nodes: [], links: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [hoveredNode, setHoveredNode] = useState(null);

  // Load graph data when threshold changes
  useEffect(() => {
    let active = true;
    const loadData = async () => {
      setLoading(true);
      try {
        const thresholdVal = threshold / 100;
        const res = await getGraphData(thresholdVal);
        if (active) {
          setData(res);
          setError(null);
        }
      } catch (err) {
        console.error('[NoteGraph] Failed fetching graph data:', err);
        if (active) {
          setError('Failed to compute note connection relationships.');
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    loadData();
    return () => { active = false; };
  }, [threshold]);

  useEffect(() => {
    if (loading || data.nodes.length === 0) return;

    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    let animationFrameId;

    // Handle high DPI screens
    const resizeCanvas = () => {
      const rect = canvas.getBoundingClientRect();
      canvas.width = rect.width * window.devicePixelRatio;
      canvas.height = rect.height * window.devicePixelRatio;
      ctx.scale(window.devicePixelRatio, window.devicePixelRatio);
    };
    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);

    // Initialize physics nodes
    const width = canvas.width / window.devicePixelRatio;
    const height = canvas.height / window.devicePixelRatio;
    
    // Maintain positions across frames/updates if possible
    const nodes = data.nodes.map(n => {
      // Random spread around center
      return {
        id: n.id,
        label: n.label,
        chunkCount: n.chunkCount,
        x: width / 2 + (Math.random() - 0.5) * 200,
        y: height / 2 + (Math.random() - 0.5) * 200,
        vx: 0,
        vy: 0,
        radius: 8 + Math.min(n.chunkCount * 1.5, 12) // Radius relative to size
      };
    });

    const links = data.links.map(l => {
      const sourceNode = nodes.find(n => n.id === l.source);
      const targetNode = nodes.find(n => n.id === l.target);
      return {
        source: sourceNode,
        target: targetNode,
        similarity: l.similarity
      };
    }).filter(l => l.source && l.target);

    // Dragging state
    let draggedNode = null;
    let mouseX = 0;
    let mouseY = 0;

    const handleMouseDown = (e) => {
      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;

      // Find if clicked a node
      for (const node of nodes) {
        const dist = Math.hypot(node.x - mx, node.y - my);
        if (dist <= node.radius + 5) {
          draggedNode = node;
          break;
        }
      }
    };

    const handleMouseMove = (e) => {
      const rect = canvas.getBoundingClientRect();
      mouseX = e.clientX - rect.left;
      mouseY = e.clientY - rect.top;

      if (draggedNode) {
        draggedNode.x = mouseX;
        draggedNode.y = mouseY;
        draggedNode.vx = 0;
        draggedNode.vy = 0;
      } else {
        // Detect hover
        let found = null;
        for (const node of nodes) {
          const dist = Math.hypot(node.x - mouseX, node.y - mouseY);
          if (dist <= node.radius + 5) {
            found = node;
            break;
          }
        }
        setHoveredNode(found);
      }
    };

    const handleMouseUp = () => {
      if (draggedNode && !hoveredNode) {
        // If they click on it, also trigger document display!
        const mx = mouseX;
        const my = mouseY;
        const dist = Math.hypot(draggedNode.x - mx, draggedNode.y - my);
        // Only open if they didn't drag it far
        onOpenDocument(draggedNode.id, draggedNode.label);
      }
      draggedNode = null;
    };

    canvas.addEventListener('mousedown', handleMouseDown);
    canvas.addEventListener('mousemove', handleMouseMove);
    canvas.addEventListener('mouseup', handleMouseUp);

    // Simulation parameters
    const repulsion = 400;
    const springLength = 120;
    const springK = 0.05;
    const gravity = 0.015;
    const friction = 0.85;

    // Simulation Loop
    const tick = () => {
      const w = canvas.width / window.devicePixelRatio;
      const h = canvas.height / window.devicePixelRatio;

      // 1. Repulsion force between all nodes
      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const nodeA = nodes[i];
          const nodeB = nodes[j];
          const dx = nodeB.x - nodeA.x;
          const dy = nodeB.y - nodeA.y;
          const dist = Math.hypot(dx, dy) || 1;
          
          if (dist < 300) {
            const force = repulsion / (dist * dist);
            const fx = (dx / dist) * force;
            const fy = (dy / dist) * force;
            
            if (nodeA !== draggedNode) {
              nodeA.vx -= fx;
              nodeA.vy -= fy;
            }
            if (nodeB !== draggedNode) {
              nodeB.vx += fx;
              nodeB.vy += fy;
            }
          }
        }
      }

      // 2. Attraction force along similarity links (springs)
      for (const link of links) {
        const dx = link.target.x - link.source.x;
        const dy = link.target.y - link.source.y;
        const dist = Math.hypot(dx, dy) || 1;
        
        // Spring force formula: F = K * (X - L)
        // Adjust spring stiffness by similarity score
        const k = springK * (link.similarity * 1.5);
        const force = k * (dist - springLength);
        const fx = (dx / dist) * force;
        const fy = (dy / dist) * force;

        if (link.source !== draggedNode) {
          link.source.vx += fx;
          link.source.vy += fy;
        }
        if (link.target !== draggedNode) {
          link.target.vx -= fx;
          link.target.vy -= fy;
        }
      }

      // 3. Gravity pulling to center & Update Positions
      for (const node of nodes) {
        if (node === draggedNode) continue;

        // Pull to center
        const dx = w / 2 - node.x;
        const dy = h / 2 - node.y;
        node.vx += dx * gravity;
        node.vy += dy * gravity;

        // Update positions
        node.vx *= friction;
        node.vy *= friction;
        node.x += node.vx;
        node.y += node.vy;

        // Keep inside boundaries
        node.x = Math.max(node.radius, Math.min(w - node.radius, node.x));
        node.y = Math.max(node.radius, Math.min(h - node.radius, node.y));
      }

      // Render Frame
      ctx.clearRect(0, 0, w, h);

      // Draw grid points for visual depth
      ctx.fillStyle = 'rgba(255,255,255,0.02)';
      for (let x = 0; x < w; x += 20) {
        for (let y = 0; y < h; y += 20) {
          ctx.fillRect(x, y, 1, 1);
        }
      }

      // Draw Links (Lines)
      for (const link of links) {
        ctx.beginPath();
        ctx.moveTo(link.source.x, link.source.y);
        ctx.lineTo(link.target.x, link.target.y);
        
        const opacity = Math.min(0.1 + (link.similarity - 0.2) * 1.5, 0.7);
        const isHighlighted = hoveredNode && (hoveredNode.id === link.source.id || hoveredNode.id === link.target.id);
        
        ctx.lineWidth = isHighlighted ? 2.5 : 1 + (link.similarity - 0.3) * 3;
        ctx.strokeStyle = isHighlighted
          ? `rgba(6, 182, 212, 0.8)` 
          : `rgba(99, 102, 241, ${opacity})`;
        ctx.stroke();
      }

      // Draw Nodes (Dots)
      for (const node of nodes) {
        const isHovered = hoveredNode && hoveredNode.id === node.id;
        const isRelated = hoveredNode && links.some(l => 
          (l.source.id === node.id && l.target.id === hoveredNode.id) ||
          (l.target.id === node.id && l.source.id === hoveredNode.id)
        );

        ctx.beginPath();
        ctx.arc(node.x, node.y, node.radius, 0, Math.PI * 2);

        // Styling
        if (isHovered) {
          ctx.fillStyle = 'var(--accent-secondary)'; // Cyan hover
          ctx.shadowBlur = 15;
          ctx.shadowColor = 'var(--accent-secondary)';
        } else if (isRelated) {
          ctx.fillStyle = 'rgba(6, 182, 212, 0.6)';
          ctx.shadowBlur = 8;
          ctx.shadowColor = 'rgba(6, 182, 212, 0.6)';
        } else {
          ctx.fillStyle = 'var(--accent-primary)'; // Indigo standard
          ctx.shadowBlur = 6;
          ctx.shadowColor = 'var(--accent-primary)';
        }

        ctx.fill();
        ctx.shadowBlur = 0; // Reset shadow

        // Drawing label text
        ctx.fillStyle = isHovered 
          ? 'var(--text-primary)' 
          : isRelated 
          ? 'var(--text-primary)' 
          : 'var(--text-secondary)';
        ctx.font = isHovered ? 'bold 12px var(--font-sans)' : '500 11px var(--font-sans)';
        ctx.textAlign = 'center';
        ctx.fillText(node.label, node.x, node.y - node.radius - 6);
      }

      animationFrameId = requestAnimationFrame(tick);
    };

    tick();

    // Cleanups
    return () => {
      cancelAnimationFrame(animationFrameId);
      window.removeEventListener('resize', resizeCanvas);
      if (canvas) {
        canvas.removeEventListener('mousedown', handleMouseDown);
        canvas.removeEventListener('mousemove', handleMouseMove);
        canvas.removeEventListener('mouseup', handleMouseUp);
      }
    };
  }, [loading, data]);

  return (
    <div className="graph-container">
      <div style={{ padding: '2rem 2rem 0 2rem' }}>
        <h2 style={{ fontSize: '1.75rem', marginBottom: '0.5rem' }}>Note Connections</h2>
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.95rem' }}>
          Explore interactive visual links mapping how thoughts and files connect semantically. Drag nodes to explore. Click nodes to open.
        </p>
      </div>

      {loading ? (
        <div style={{ flex: 1, display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
          <div className="typing-dots">
            <span></span>
            <span></span>
            <span></span>
          </div>
        </div>
      ) : error ? (
        <div style={{ flex: 1, display: 'flex', justifyContent: 'center', alignItems: 'center', color: 'var(--accent-error)' }}>
          {error}
        </div>
      ) : data.nodes.length === 0 ? (
        <div style={{ flex: 1, display: 'flex', justifyContent: 'center', alignItems: 'center', color: 'var(--text-muted)' }}>
          No indexed files found. Add markdown files to your vault and check Settings.
        </div>
      ) : (
        <div style={{ flex: 1, position: 'relative', overflow: 'hidden', display: 'flex' }}>
          <canvas ref={canvasRef} className="graph-canvas" />

          {/* Legend and Threshold */}
          <div className="graph-legend">
            <div className="legend-item">
              <span className="legend-color" style={{ backgroundColor: 'var(--accent-primary)' }} />
              <span>Markdown Note</span>
            </div>
            <div className="legend-item">
              <span className="legend-color" style={{ backgroundColor: 'var(--accent-secondary)' }} />
              <span>Hovered Note</span>
            </div>
            <div className="legend-item">
              <span className="legend-color" style={{ backgroundColor: 'rgba(6, 182, 212, 0.6)' }} />
              <span>Connected Concept</span>
            </div>
          </div>

          <div className="graph-overlay-controls">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.8rem' }}>
              <span style={{ color: 'var(--text-secondary)' }}>Similarity Cutoff:</span>
              <strong>{threshold}%</strong>
              <input
                type="range"
                min="20"
                max="80"
                value={threshold}
                onChange={e => setThreshold(Number(e.target.value))}
                style={{ accentColor: 'var(--accent-primary)', cursor: 'pointer', width: '100px' }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
