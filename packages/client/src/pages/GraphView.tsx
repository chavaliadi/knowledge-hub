import { useState, useEffect, useRef, useCallback } from 'react';
import { api } from '../lib/api';
import { Network, ZoomIn, ZoomOut, RotateCcw, Info, Link2, ArrowUpRight, ArrowDownLeft } from 'lucide-react';

interface Node {
  id: string;
  title: string;
  type: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
}

interface Link {
  id: string;
  source: string; // source node ID
  target: string; // target node ID
  type: string;
}

interface GraphViewProps {
  onViewEntry?: (entryId: string) => void;
}

export default function GraphView({ onViewEntry }: GraphViewProps) {
  const [nodes, setNodes] = useState<Node[]>([]);
  const [links, setLinks] = useState<Link[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Viewport zoom & pan
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const panStart = useRef({ x: 0, y: 0 });

  // Hover & selection states for interactive highlight
  const [hoveredNode, setHoveredNode] = useState<string | null>(null);
  const [selectedNode, setSelectedNode] = useState<string | null>(null);

  // Dragging & simulation lifecycle refs
  const draggedNodeId = useRef<string | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const nodesRef = useRef<Node[]>([]);
  const linksRef = useRef<Link[]>([]);
  const animIdRef = useRef<number | null>(null);
  const settleFramesRef = useRef(0);
  const isMountedRef = useRef(true);

  const width = 800;
  const height = 500;

  useEffect(() => {
    linksRef.current = links;
  }, [links]);

  const stopSimulation = useCallback(() => {
    if (animIdRef.current !== null) {
      cancelAnimationFrame(animIdRef.current);
      animIdRef.current = null;
    }
  }, []);

  const startSimulation = useCallback(() => {
    if (nodesRef.current.length === 0) return;
    settleFramesRef.current = 0;
    if (animIdRef.current !== null) return;

    const repulsion = 180;
    const attraction = 0.04;
    const gravity = 0.015;
    const damping = 0.82;
    const targetLength = 120;
    const settleSpeed = 0.05;
    const requiredCalmFrames = 12;

    function tick() {
      if (!isMountedRef.current) {
        animIdRef.current = null;
        return;
      }

      const nextNodes = nodesRef.current.map((n) => ({ ...n }));
      const currentLinks = linksRef.current;

      // 1. Repulsive forces (all nodes push each other apart)
      for (let i = 0; i < nextNodes.length; i++) {
        const u = nextNodes[i];
        for (let j = i + 1; j < nextNodes.length; j++) {
          const v = nextNodes[j];
          const dx = v.x - u.x || 0.1;
          const dy = v.y - u.y || 0.1;
          const distSq = dx * dx + dy * dy;
          const dist = Math.sqrt(distSq);

          if (dist < 400) {
            const force = repulsion / (distSq + 20);
            const fx = force * (dx / dist);
            const fy = force * (dy / dist);

            if (u.id !== draggedNodeId.current) {
              u.vx -= fx;
              u.vy -= fy;
            }
            if (v.id !== draggedNodeId.current) {
              v.vx += fx;
              v.vy += fy;
            }
          }
        }
      }

      // 2. Attractive link forces
      currentLinks.forEach((link) => {
        const sourceNode = nextNodes.find((n) => n.id === link.source);
        const targetNode = nextNodes.find((n) => n.id === link.target);

        if (sourceNode && targetNode) {
          const dx = targetNode.x - sourceNode.x || 0.1;
          const dy = targetNode.y - sourceNode.y || 0.1;
          const dist = Math.sqrt(dx * dx + dy * dy) || 0.1;
          const delta = dist - targetLength;
          const force = delta * attraction;
          const fx = force * (dx / dist);
          const fy = force * (dy / dist);

          if (sourceNode.id !== draggedNodeId.current) {
            sourceNode.vx += fx;
            sourceNode.vy += fy;
          }
          if (targetNode.id !== draggedNodeId.current) {
            targetNode.vx -= fx;
            targetNode.vy -= fy;
          }
        }
      });

      // 3. Gravity, damping, boundary constraints, and energy measurement
      let maxSpeed = 0;
      nextNodes.forEach((node) => {
        if (node.id === draggedNodeId.current) return;

        node.vx += (width / 2 - node.x) * gravity;
        node.vy += (height / 2 - node.y) * gravity;

        node.vx *= damping;
        node.vy *= damping;
        node.x += node.vx;
        node.y += node.vy;

        node.x = Math.max(40, Math.min(width - 40, node.x));
        node.y = Math.max(40, Math.min(height - 40, node.y));

        const speed = Math.hypot(node.vx, node.vy);
        if (speed > maxSpeed) maxSpeed = speed;
      });

      nodesRef.current = nextNodes;
      setNodes(nextNodes);

      if (draggedNodeId.current === null && maxSpeed < settleSpeed) {
        settleFramesRef.current += 1;
        if (settleFramesRef.current >= requiredCalmFrames) {
          animIdRef.current = null;
          return;
        }
      } else {
        settleFramesRef.current = 0;
      }

      animIdRef.current = requestAnimationFrame(tick);
    }

    animIdRef.current = requestAnimationFrame(tick);
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      stopSimulation();
    };
  }, [stopSimulation]);

  // Load Graph data
  useEffect(() => {
    let cancelled = false;
    async function fetchGraph() {
      try {
        setLoading(true);
        const data = await api.getGraphData();
        if (cancelled) return;

        const initializedNodes = data.nodes.map((node, idx) => {
          const angle = (idx / Math.max(1, data.nodes.length)) * 2 * Math.PI;
          const radius = 180 + Math.random() * 40;
          return {
            ...node,
            x: width / 2 + radius * Math.cos(angle),
            y: height / 2 + radius * Math.sin(angle),
            vx: 0,
            vy: 0,
            radius: node.type === 'note' ? 24 : 20
          };
        });

        nodesRef.current = initializedNodes;
        linksRef.current = data.links;
        setNodes(initializedNodes);
        setLinks(data.links);
        setError(null);
        stopSimulation();
        startSimulation();
      } catch (err: unknown) {
        if (cancelled) return;
        console.error('Failed to load graph data:', err);
        setError('Failed to query knowledge concept graph edges.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    fetchGraph();
    return () => {
      cancelled = true;
    };
  }, [startSimulation, stopSimulation]);

  // Handle Dragging / Panning
  const getMousePos = (e: React.MouseEvent) => {
    if (!svgRef.current) return { x: 0, y: 0 };
    const rect = svgRef.current.getBoundingClientRect();
    // Translate client mouse positions to SVG viewport coordinates accounting for zoom and pan
    return {
      x: (e.clientX - rect.left - pan.x) / zoom,
      y: (e.clientY - rect.top - pan.y) / zoom
    };
  };

  const handleMouseDown = (e: React.MouseEvent, node?: Node) => {
    if (node) {
      e.stopPropagation();
      draggedNodeId.current = node.id;
      setSelectedNode(node.id);
      startSimulation();
    } else {
      setIsPanning(true);
      panStart.current = { x: e.clientX - pan.x, y: e.clientY - pan.y };
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (draggedNodeId.current) {
      const pos = getMousePos(e);
      const updated = nodesRef.current.map((n) =>
        n.id === draggedNodeId.current
          ? { ...n, x: pos.x, y: pos.y, vx: 0, vy: 0 }
          : n
      );
      nodesRef.current = updated;
      setNodes(updated);
      startSimulation();
    } else if (isPanning) {
      setPan({
        x: e.clientX - panStart.current.x,
        y: e.clientY - panStart.current.y
      });
    }
  };

  const handleMouseUp = () => {
    draggedNodeId.current = null;
    setIsPanning(false);
  };

  // Node coloring helpers
  const getNodeColor = (type: string) => {
    switch (type) {
      case 'note': return 'text-entry-note border-entry-note/30 bg-code';
      case 'snippet': return 'text-entry-snippet border-entry-snippet/30 bg-code';
      case 'bookmark': return 'text-entry-bookmark border-entry-bookmark/30 bg-code';
      case 'idea': return 'text-entry-idea border-entry-idea/30 bg-code';
      case 'resource': return 'text-entry-resource border-entry-resource/30 bg-code';
      default: return 'text-ink-muted border-line bg-code';
    }
  };

  const getNodeHex = (type: string) => {
    switch (type) {
      case 'note': return '#7ba4e0';
      case 'snippet': return '#e0b36c';
      case 'bookmark': return '#5ec28f';
      case 'idea': return '#b79ce6';
      case 'resource': return '#e08fa4';
      default: return '#918e85';
    }
  };

  // Highlight check helpers
  const isHighlightedNode = (nodeId: string) => {
    if (!hoveredNode) return true; // default state: everything bright
    if (nodeId === hoveredNode) return true;
    // Check if this node is connected to the hovered node
    return links.some(
      (l) =>
        (l.source === nodeId && l.target === hoveredNode) ||
        (l.source === hoveredNode && l.target === nodeId)
    );
  };

  const isHighlightedLink = (link: Link) => {
    if (!hoveredNode) return true;
    return link.source === hoveredNode || link.target === hoveredNode;
  };

  const resetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setSelectedNode(null);
  };

  const selectedNodeDetails = nodes.find(n => n.id === selectedNode);
  const activeLinks = links.filter(l => l.source === selectedNode || l.target === selectedNode);

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col gap-6 overflow-hidden bg-canvas p-4 md:flex-row md:p-6">
      <div className="panel relative flex flex-1 flex-col overflow-hidden bg-code">
        <div className="absolute left-4 top-4 z-10 flex items-center gap-1 rounded-lg border border-line bg-surface p-1">
          <button
            type="button"
            onClick={() => setZoom(z => Math.min(2.5, z + 0.15))}
            aria-label="Zoom in"
            title="Zoom in"
            className="flex h-8 w-8 items-center justify-center rounded-md text-ink-secondary transition-colors duration-150 ease-ui hover:bg-raised hover:text-ink"
          >
            <ZoomIn size={16} strokeWidth={1.5} />
          </button>
          <button
            type="button"
            onClick={() => setZoom(z => Math.max(0.4, z - 0.15))}
            aria-label="Zoom out"
            title="Zoom out"
            className="flex h-8 w-8 items-center justify-center rounded-md text-ink-secondary transition-colors duration-150 ease-ui hover:bg-raised hover:text-ink"
          >
            <ZoomOut size={16} strokeWidth={1.5} />
          </button>
          <button
            type="button"
            onClick={resetView}
            aria-label="Reset graph view"
            title="Reset view"
            className="flex h-8 w-8 items-center justify-center rounded-md text-ink-secondary transition-colors duration-150 ease-ui hover:bg-raised hover:text-ink"
          >
            <RotateCcw size={16} strokeWidth={1.5} />
          </button>
        </div>

        <div className="absolute bottom-4 left-4 z-10 hidden flex-wrap gap-3 rounded-lg border border-line bg-surface px-3 py-2 text-xs text-ink-secondary sm:flex">
          <div className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-entry-note" />
            <span>Notes</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-entry-snippet" />
            <span>Snippets</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-entry-bookmark" />
            <span>Bookmarks</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-entry-idea" />
            <span>Ideas</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-entry-resource" />
            <span>Resources</span>
          </div>
        </div>

        {loading ? (
          <div className="flex flex-1 flex-col items-center justify-center text-ink-muted">
            <div className="mb-3 h-6 w-6 animate-spin rounded-full border-2 border-line-strong border-t-accent-text" />
            <p className="text-sm">Loading concept graph...</p>
          </div>
        ) : error ? (
          <div className="flex flex-1 flex-col items-center justify-center p-6 text-center text-ink-secondary">
            <Network size={24} strokeWidth={1.5} className="mb-3 text-danger" />
            <p className="mb-1 text-sm font-medium text-ink">{error}</p>
            <p className="max-w-sm text-xs text-ink-muted">Check that database migrations have been applied.</p>
          </div>
        ) : nodes.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center p-6 text-center text-ink-secondary">
            <Network size={24} strokeWidth={1.5} className="mb-3 text-ink-muted" />
            <p className="mb-1 text-sm font-medium text-ink">No concepts to display</p>
            <p className="max-w-xs text-xs leading-relaxed text-ink-muted">Add a few notes or bookmarks to start mapping connections between entries.</p>
          </div>
        ) : (
          <svg
            ref={svgRef}
            className="h-full w-full flex-1 cursor-grab select-none active:cursor-grabbing"
            viewBox={`0 0 ${width} ${height}`}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            onMouseLeave={handleMouseUp}
            onMouseDown={(e) => handleMouseDown(e)}
          >
            {/* Arrowhead marker definitions for directed edges */}
            <defs>
              {['note', 'snippet', 'bookmark', 'idea', 'resource'].map((type) => (
                <marker
                  key={type}
                  id={`arrow-${type}`}
                  viewBox="0 0 10 10"
                  refX="33" // pull arrow tip back slightly from node center circle
                  refY="5"
                  markerWidth="5"
                  markerHeight="5"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" fill={getNodeHex(type)} opacity="0.7" />
                </marker>
              ))}
            </defs>

            {/* Transformable container group representing panning and zoom scaling */}
            <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
              
              {/* ── Render Links/Edges ── */}
              <g>
                {links.map((link) => {
                  const sourceNode = nodes.find((n) => n.id === link.source);
                  const targetNode = nodes.find((n) => n.id === link.target);
                  if (!sourceNode || !targetNode) return null;

                  const highlighted = isHighlightedLink(link);

                  return (
                    <g key={link.id} className="transition-opacity duration-300">
                      {/* Interactive wider line wrapper to ease hovering */}
                      <line
                        x1={sourceNode.x}
                        y1={sourceNode.y}
                        x2={targetNode.x}
                        y2={targetNode.y}
                        stroke="transparent"
                        strokeWidth={15}
                        className="cursor-pointer"
                        onMouseEnter={() => {
                          setHoveredNode(sourceNode.id);
                        }}
                        onMouseLeave={() => setHoveredNode(null)}
                      />
                      {/* Actual visible edge line */}
                      <line
                        x1={sourceNode.x}
                        y1={sourceNode.y}
                        x2={targetNode.x}
                        y2={targetNode.y}
                        stroke={getNodeHex(targetNode.type)}
                        strokeWidth={highlighted ? 2.5 : 1}
                        strokeDasharray={link.type === 'alternative_to' ? '4,4' : undefined}
                        markerEnd={`url(#arrow-${targetNode.type})`}
                        className="transition-opacity duration-200"
                        opacity={highlighted ? 0.75 : 0.15}
                      />
                    </g>
                  );
                })}
              </g>

              {/* ── Render Nodes ── */}
              <g>
                {nodes.map((node) => {
                  const highlighted = isHighlightedNode(node.id);
                  const selected = selectedNode === node.id;

                  return (
                    <g
                      key={node.id}
                      className="cursor-pointer transition-opacity duration-300"
                      transform={`translate(${node.x}, ${node.y})`}
                      onMouseDown={(e) => handleMouseDown(e, node)}
                      onMouseEnter={() => setHoveredNode(node.id)}
                      onMouseLeave={() => setHoveredNode(null)}
                      opacity={highlighted ? 1 : 0.25}
                    >
                      {(selected || hoveredNode === node.id) && (
                        <circle
                          r={node.radius + 6}
                          fill="none"
                          stroke={selected ? '#edece6' : getNodeHex(node.type)}
                          strokeWidth={1}
                          opacity={selected ? 0.65 : 0.45}
                        />
                      )}

                      <circle
                        r={node.radius}
                        fill="#1d1d1b"
                        stroke={selected ? '#edece6' : getNodeHex(node.type)}
                        strokeWidth={selected ? 2.5 : 1.75}
                      />

                      <text
                        textAnchor="middle"
                        y={node.radius + 16}
                        fill={selected ? '#edece6' : '#b2afa6'}
                        fontSize={11}
                        fontWeight={selected ? 500 : 400}
                        className="pointer-events-none select-none"
                      >
                        {node.title.length > 16 ? `${node.title.slice(0, 14)}...` : node.title}
                      </text>

                      <text
                        textAnchor="middle"
                        y={3.5}
                        fill={getNodeHex(node.type)}
                        fontSize={10}
                        fontWeight={500}
                        className="pointer-events-none select-none font-mono"
                      >
                        {node.type.slice(0, 3)}
                      </text>
                    </g>
                  );
                })}
              </g>
            </g>
          </svg>
        )}
      </div>

      <div className="panel flex w-full shrink-0 flex-col gap-5 p-5 md:w-80">
        <div className="flex items-center gap-2 border-b border-line pb-3">
          <Network size={16} strokeWidth={1.5} className="text-accent-text" />
          <h3 className="text-sm font-medium text-ink">Inspector</h3>
        </div>

        {selectedNodeDetails ? (
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden">
            <div>
              <div className="mb-2 flex items-center gap-2">
                <span className={`rounded border px-2 py-0.5 font-mono text-xs capitalize ${getNodeColor(selectedNodeDetails.type)}`}>
                  {selectedNodeDetails.type}
                </span>
              </div>
              <h4 className="text-base font-medium leading-snug text-ink">
                {selectedNodeDetails.title}
              </h4>
            </div>

            <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pr-1">
              <span className="font-mono text-xs tabular-nums text-ink-muted">
                Relations ({activeLinks.length})
              </span>
              {activeLinks.length === 0 ? (
                <div className="flex items-center gap-2 rounded-lg border border-line bg-code p-3 text-xs text-ink-muted">
                  <Info size={14} strokeWidth={1.5} className="shrink-0" />
                  <span>No relationships recorded for this entry.</span>
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  {activeLinks.map((link) => {
                    const isSource = link.source === selectedNode;
                    const otherId = isSource ? link.target : link.source;
                    const otherNode = nodes.find(n => n.id === otherId);

                    return (
                      <button
                        key={link.id}
                        type="button"
                        onClick={() => setSelectedNode(otherId)}
                        className="flex flex-col gap-1 rounded-lg border border-line bg-code p-3 text-left transition-colors duration-150 ease-ui hover:border-line-strong hover:bg-raised"
                      >
                        <div className="flex w-full items-center justify-between text-xs text-ink-muted">
                          <span className="flex items-center gap-1">
                            <Link2 size={12} strokeWidth={1.5} />
                            <span className="capitalize">{link.type.replace('_', ' ')}</span>
                          </span>
                          <span className="inline-flex items-center gap-1">
                            {isSource ? (
                              <>
                                <span>Outgoing</span>
                                <ArrowUpRight size={12} strokeWidth={1.5} />
                              </>
                            ) : (
                              <>
                                <span>Incoming</span>
                                <ArrowDownLeft size={12} strokeWidth={1.5} />
                              </>
                            )}
                          </span>
                        </div>
                        <span className="w-full truncate text-sm font-medium text-ink">
                          {otherNode?.title || 'Unknown entry'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {onViewEntry && (
              <button
                type="button"
                onClick={() => onViewEntry(selectedNodeDetails.id)}
                className="btn-primary mt-auto min-h-[40px] w-full shrink-0"
              >
                Open entry
              </button>
            )}
          </div>
        ) : (
          <div className="my-auto flex flex-1 flex-col items-center justify-center p-4 text-center text-ink-muted">
            <Info size={20} strokeWidth={1.5} className="mb-2" />
            <p className="text-xs leading-relaxed">
              Select a node in the graph to inspect its connections.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
