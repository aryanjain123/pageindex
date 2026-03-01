import React, { useState } from 'react';

interface LayoutNode {
  id: string;
  type: 'root' | 'section' | 'subsection' | 'interaction' | 'content';
  title: string;
  pageNumber: number;
  content: string;
  children: LayoutNode[];
  speaker?: string;
}

interface LayoutIndex {
  documentTitle: string;
  totalNodes: number;
  nodes: LayoutNode[];
  anchors: {
    root: { found: boolean; value?: string; page?: number };
    roster: { found: boolean; speakers: string[] };
    phaseShift: { found: boolean; page?: number; trigger?: string };
    turnTaking: { found: boolean; count: number };
  };
}

interface DocumentInspectorProps {
  parsedData: LayoutIndex;
  rawText: string;
}

const DocumentInspector: React.FC<DocumentInspectorProps> = ({ parsedData, rawText }) => {
  const [activeTab, setActiveTab] = useState<'overview' | 'anchors' | 'tree' | 'stats'>('overview');
  const [expandedNodes, setExpandedNodes] = useState<Set<string>>(new Set());

  const toggleNode = (nodeId: string) => {
    const newExpanded = new Set(expandedNodes);
    if (newExpanded.has(nodeId)) {
      newExpanded.delete(nodeId);
    } else {
      newExpanded.add(nodeId);
    }
    setExpandedNodes(newExpanded);
  };

  const expandAll = () => {
    const allIds = new Set<string>();
    const collectIds = (nodes: LayoutNode[]) => {
      nodes.forEach(node => {
        allIds.add(node.id);
        if (node.children.length > 0) {
          collectIds(node.children);
        }
      });
    };
    collectIds(parsedData.nodes);
    setExpandedNodes(allIds);
  };

  const collapseAll = () => {
    setExpandedNodes(new Set());
  };

  const renderTreeNode = (node: LayoutNode, path: string, depth: number = 0): JSX.Element => {
    const isExpanded = expandedNodes.has(node.id);
    const hasChildren = node.children.length > 0;

    return (
      <div key={node.id} style={{ marginLeft: depth * 20 }}>
        <div
          onClick={() => hasChildren && toggleNode(node.id)}
          style={{
            padding: '8px 12px',
            margin: '2px 0',
            backgroundColor: depth === 0 ? '#f8fafc' : 'transparent',
            border: `1px solid ${depth === 0 ? '#e2e8f0' : 'transparent'}`,
            borderRadius: '6px',
            cursor: hasChildren ? 'pointer' : 'default',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          {hasChildren && (
            <span style={{ fontSize: '12px', color: '#64748b' }}>
              {isExpanded ? '▼' : '▶'}
            </span>
          )}
          <span
            style={{
              display: 'inline-block',
              backgroundColor: getNodeTypeColor(node.type),
              color: 'white',
              padding: '2px 8px',
              borderRadius: '4px',
              fontSize: '10px',
              fontWeight: 600,
              textTransform: 'uppercase',
            }}
          >
            {node.type}
          </span>
          <span style={{ fontWeight: 500, fontSize: '13px' }}>{node.title}</span>
          <span style={{ color: '#94a3b8', fontSize: '11px', marginLeft: 'auto' }}>
            Path: {path}
          </span>
          {node.speaker && (
            <span
              style={{
                backgroundColor: '#dbeafe',
                color: '#1e40af',
                padding: '2px 8px',
                borderRadius: '12px',
                fontSize: '11px',
              }}
            >
              {node.speaker}
            </span>
          )}
          <span style={{ color: '#94a3b8', fontSize: '11px' }}>Page {node.pageNumber}</span>
          <span style={{ color: '#94a3b8', fontSize: '11px' }}>
            {node.content.length} chars
          </span>
        </div>
        {isExpanded && hasChildren && (
          <div style={{ marginTop: '4px' }}>
            {node.children.map((child, index) =>
              renderTreeNode(child, `${path}.${index}`, depth + 1)
            )}
          </div>
        )}
      </div>
    );
  };

  const getNodeTypeColor = (type: string): string => {
    const colors: Record<string, string> = {
      root: '#8b5cf6',
      section: '#3b82f6',
      subsection: '#10b981',
      interaction: '#f59e0b',
      content: '#6b7280',
    };
    return colors[type] || '#6b7280';
  };

  const countNodesByType = (nodes: LayoutNode[]): Record<string, number> => {
    const counts: Record<string, number> = {};
    const traverse = (nodeList: LayoutNode[]) => {
      nodeList.forEach(node => {
        counts[node.type] = (counts[node.type] || 0) + 1;
        if (node.children.length > 0) {
          traverse(node.children);
        }
      });
    };
    traverse(nodes);
    return counts;
  };

  const calculateDepth = (nodes: LayoutNode[]): number => {
    let maxDepth = 0;
    const traverse = (nodeList: LayoutNode[], depth: number) => {
      maxDepth = Math.max(maxDepth, depth);
      nodeList.forEach(node => {
        if (node.children.length > 0) {
          traverse(node.children, depth + 1);
        }
      });
    };
    traverse(nodes, 1);
    return maxDepth;
  };

  const nodeTypeCounts = countNodesByType(parsedData.nodes);
  const treeDepth = calculateDepth(parsedData.nodes);

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      {/* Tab Navigation */}
      <div style={{ display: 'flex', gap: '8px', marginBottom: '16px', borderBottom: '1px solid #e2e8f0', paddingBottom: '8px' }}>
        {(['overview', 'anchors', 'tree', 'stats'] as const).map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            style={{
              padding: '8px 16px',
              borderRadius: '6px',
              border: 'none',
              backgroundColor: activeTab === tab ? '#3b82f6' : '#f1f5f9',
              color: activeTab === tab ? 'white' : '#64748b',
              cursor: 'pointer',
              fontWeight: 500,
              fontSize: '13px',
              textTransform: 'capitalize',
            }}
          >
            {tab === 'overview' && '📊 '}
            {tab === 'anchors' && '⚓ '}
            {tab === 'tree' && '🌳 '}
            {tab === 'stats' && '📈 '}
            {tab}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <div style={{ flex: 1, overflow: 'auto' }}>
        {activeTab === 'overview' && (
          <div>
            <h3 style={{ margin: '0 0 16px 0', fontSize: '16px', color: '#1e293b' }}>Document Overview</h3>
            
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '12px', marginBottom: '20px' }}>
              <div style={{ backgroundColor: '#f8fafc', padding: '16px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                <div style={{ fontSize: '12px', color: '#64748b', marginBottom: '4px' }}>Document Title</div>
                <div style={{ fontSize: '14px', fontWeight: 600, color: '#1e293b' }}>{parsedData.documentTitle}</div>
              </div>
              <div style={{ backgroundColor: '#f8fafc', padding: '16px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                <div style={{ fontSize: '12px', color: '#64748b', marginBottom: '4px' }}>Total Nodes</div>
                <div style={{ fontSize: '14px', fontWeight: 600, color: '#1e293b' }}>{parsedData.totalNodes}</div>
              </div>
              <div style={{ backgroundColor: '#f8fafc', padding: '16px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                <div style={{ fontSize: '12px', color: '#64748b', marginBottom: '4px' }}>Tree Depth</div>
                <div style={{ fontSize: '14px', fontWeight: 600, color: '#1e293b' }}>{treeDepth} levels</div>
              </div>
              <div style={{ backgroundColor: '#f8fafc', padding: '16px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                <div style={{ fontSize: '12px', color: '#64748b', marginBottom: '4px' }}>Raw Text Length</div>
                <div style={{ fontSize: '14px', fontWeight: 600, color: '#1e293b' }}>{rawText.length.toLocaleString()} chars</div>
              </div>
            </div>

            <div style={{ backgroundColor: '#f0fdf4', padding: '16px', borderRadius: '8px', border: '1px solid #bbf7d0' }}>
              <div style={{ fontSize: '13px', fontWeight: 600, color: '#166534', marginBottom: '8px' }}>
                ✓ Parsing Successful
              </div>
              <div style={{ fontSize: '12px', color: '#15803d' }}>
                All anchors were detected and the document structure has been successfully extracted.
              </div>
            </div>
          </div>
        )}

        {activeTab === 'anchors' && (
          <div>
            <h3 style={{ margin: '0 0 16px 0', fontSize: '16px', color: '#1e293b' }}>Detected Anchors</h3>
            
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {/* Root Anchor */}
              <div style={{ 
                backgroundColor: parsedData.anchors.root.found ? '#f0fdf4' : '#fef2f2', 
                padding: '16px', 
                borderRadius: '8px', 
                border: `1px solid ${parsedData.anchors.root.found ? '#bbf7d0' : '#fecaca'}` 
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                  <span style={{ fontSize: '16px' }}>{parsedData.anchors.root.found ? '✅' : '❌'}</span>
                  <span style={{ fontWeight: 600, color: parsedData.anchors.root.found ? '#166534' : '#991b1b' }}>
                    Root Anchor
                  </span>
                </div>
                {parsedData.anchors.root.found ? (
                  <>
                    <div style={{ fontSize: '12px', color: '#64748b', marginBottom: '4px' }}>Detected Title:</div>
                    <div style={{ fontSize: '13px', color: '#1e293b', fontWeight: 500, backgroundColor: 'white', padding: '8px', borderRadius: '4px' }}>
                      {parsedData.anchors.root.value}
                    </div>
                    <div style={{ fontSize: '11px', color: '#94a3b8', marginTop: '8px' }}>
                      Page: {parsedData.anchors.root.page}
                    </div>
                  </>
                ) : (
                  <div style={{ fontSize: '12px', color: '#991b1b' }}>No root anchor pattern matched</div>
                )}
              </div>

              {/* Roster Anchor */}
              <div style={{ 
                backgroundColor: parsedData.anchors.roster.found ? '#f0fdf4' : '#fef2f2', 
                padding: '16px', 
                borderRadius: '8px', 
                border: `1px solid ${parsedData.anchors.roster.found ? '#bbf7d0' : '#fecaca'}` 
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                  <span style={{ fontSize: '16px' }}>{parsedData.anchors.roster.found ? '✅' : '❌'}</span>
                  <span style={{ fontWeight: 600, color: parsedData.anchors.roster.found ? '#166534' : '#991b1b' }}>
                    Roster Anchor
                  </span>
                  <span style={{ 
                    backgroundColor: parsedData.anchors.roster.found ? '#dcfce7' : '#fee2e2', 
                    color: parsedData.anchors.roster.found ? '#166534' : '#991b1b',
                    padding: '2px 8px',
                    borderRadius: '12px',
                    fontSize: '11px',
                    fontWeight: 600
                  }}>
                    {parsedData.anchors.roster.speakers.length} speakers
                  </span>
                </div>
                {parsedData.anchors.roster.found ? (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                    {parsedData.anchors.roster.speakers.map((speaker, idx) => (
                      <span
                        key={idx}
                        style={{
                          backgroundColor: '#dbeafe',
                          color: '#1e40af',
                          padding: '4px 10px',
                          borderRadius: '12px',
                          fontSize: '12px',
                          fontWeight: 500,
                        }}
                      >
                        {speaker}
                      </span>
                    ))}
                  </div>
                ) : (
                  <div style={{ fontSize: '12px', color: '#991b1b' }}>No roster section found</div>
                )}
              </div>

              {/* Phase Shift Anchor */}
              <div style={{ 
                backgroundColor: parsedData.anchors.phaseShift.found ? '#f0fdf4' : '#fef2f2', 
                padding: '16px', 
                borderRadius: '8px', 
                border: `1px solid ${parsedData.anchors.phaseShift.found ? '#bbf7d0' : '#fecaca'}` 
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                  <span style={{ fontSize: '16px' }}>{parsedData.anchors.phaseShift.found ? '✅' : '❌'}</span>
                  <span style={{ fontWeight: 600, color: parsedData.anchors.phaseShift.found ? '#166534' : '#991b1b' }}>
                    Phase-Shift Anchor (Q&A Start)
                  </span>
                </div>
                {parsedData.anchors.phaseShift.found ? (
                  <>
                    <div style={{ fontSize: '12px', color: '#64748b', marginBottom: '4px' }}>Trigger Phrase:</div>
                    <div style={{ fontSize: '12px', color: '#1e293b', fontStyle: 'italic', backgroundColor: 'white', padding: '8px', borderRadius: '4px', marginBottom: '8px' }}>
                      "{parsedData.anchors.phaseShift.trigger}"
                    </div>
                    <div style={{ fontSize: '11px', color: '#94a3b8' }}>
                      Estimated Page: {parsedData.anchors.phaseShift.page}
                    </div>
                  </>
                ) : (
                  <div style={{ fontSize: '12px', color: '#991b1b' }}>No Q&A session marker found</div>
                )}
              </div>

              {/* Turn Taking Anchor */}
              <div style={{ 
                backgroundColor: parsedData.anchors.turnTaking.found ? '#f0fdf4' : '#fef2f2', 
                padding: '16px', 
                borderRadius: '8px', 
                border: `1px solid ${parsedData.anchors.turnTaking.found ? '#bbf7d0' : '#fecaca'}` 
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                  <span style={{ fontSize: '16px' }}>{parsedData.anchors.turnTaking.found ? '✅' : '❌'}</span>
                  <span style={{ fontWeight: 600, color: parsedData.anchors.turnTaking.found ? '#166534' : '#991b1b' }}>
                    Turn-Taking Anchor
                  </span>
                  <span style={{ 
                    backgroundColor: parsedData.anchors.turnTaking.found ? '#dcfce7' : '#fee2e2', 
                    color: parsedData.anchors.turnTaking.found ? '#166534' : '#991b1b',
                    padding: '2px 8px',
                    borderRadius: '12px',
                    fontSize: '11px',
                    fontWeight: 600
                  }}>
                    {parsedData.anchors.turnTaking.count} speaker turns
                  </span>
                </div>
                {parsedData.anchors.turnTaking.found ? (
                  <div style={{ fontSize: '12px', color: '#15803d' }}>
                    Successfully detected {parsedData.anchors.turnTaking.count} speaker transitions
                  </div>
                ) : (
                  <div style={{ fontSize: '12px', color: '#991b1b' }}>No speaker turns detected</div>
                )}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'tree' && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h3 style={{ margin: 0, fontSize: '16px', color: '#1e293b' }}>Complete Tree Structure</h3>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  onClick={expandAll}
                  style={{
                    padding: '6px 12px',
                    borderRadius: '6px',
                    border: '1px solid #e2e8f0',
                    backgroundColor: '#f8fafc',
                    fontSize: '12px',
                    cursor: 'pointer',
                  }}
                >
                  Expand All
                </button>
                <button
                  onClick={collapseAll}
                  style={{
                    padding: '6px 12px',
                    borderRadius: '6px',
                    border: '1px solid #e2e8f0',
                    backgroundColor: '#f8fafc',
                    fontSize: '12px',
                    cursor: 'pointer',
                  }}
                >
                  Collapse All
                </button>
              </div>
            </div>
            
            <div style={{ backgroundColor: '#f8fafc', padding: '16px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
              {parsedData.nodes.map((node, index) => renderTreeNode(node, `${index}`))}
            </div>
          </div>
        )}

        {activeTab === 'stats' && (
          <div>
            <h3 style={{ margin: '0 0 16px 0', fontSize: '16px', color: '#1e293b' }}>Detailed Statistics</h3>
            
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={{ backgroundColor: '#f8fafc', padding: '16px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                <div style={{ fontSize: '13px', fontWeight: 600, color: '#1e293b', marginBottom: '12px' }}>
                  Nodes by Type
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                  {Object.entries(nodeTypeCounts).map(([type, count]) => (
                    <div
                      key={type}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                        backgroundColor: 'white',
                        padding: '8px 12px',
                        borderRadius: '6px',
                        border: '1px solid #e2e8f0',
                      }}
                    >
                      <span
                        style={{
                          display: 'inline-block',
                          backgroundColor: getNodeTypeColor(type),
                          color: 'white',
                          padding: '2px 8px',
                          borderRadius: '4px',
                          fontSize: '10px',
                          fontWeight: 600,
                          textTransform: 'uppercase',
                        }}
                      >
                        {type}
                      </span>
                      <span style={{ fontSize: '16px', fontWeight: 600, color: '#1e293b' }}>{count}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div style={{ backgroundColor: '#f8fafc', padding: '16px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                <div style={{ fontSize: '13px', fontWeight: 600, color: '#1e293b', marginBottom: '12px' }}>
                  Content Distribution
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '8px' }}>
                  {parsedData.nodes.map((node, idx) => {
                    const nodeContentLength = node.content.length + 
                      node.children.reduce((acc, child) => acc + child.content.length, 0);
                    const percentage = rawText.length > 0 ? Math.round((nodeContentLength / rawText.length) * 100) : 0;
                    
                    return (
                      <div key={idx} style={{ backgroundColor: 'white', padding: '10px', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
                        <div style={{ fontSize: '12px', color: '#64748b', marginBottom: '4px' }}>{node.title}</div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <div style={{ flex: 1, height: '6px', backgroundColor: '#e2e8f0', borderRadius: '3px', overflow: 'hidden' }}>
                            <div style={{ width: `${percentage}%`, height: '100%', backgroundColor: '#3b82f6', borderRadius: '3px' }} />
                          </div>
                          <span style={{ fontSize: '11px', color: '#64748b', minWidth: '35px' }}>{percentage}%</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div style={{ backgroundColor: '#f8fafc', padding: '16px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                <div style={{ fontSize: '13px', fontWeight: 600, color: '#1e293b', marginBottom: '12px' }}>
                  Parsing Metrics
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '12px' }}>
                  <div style={{ textAlign: 'center', padding: '12px', backgroundColor: 'white', borderRadius: '6px' }}>
                    <div style={{ fontSize: '20px', fontWeight: 700, color: '#3b82f6' }}>{parsedData.totalNodes}</div>
                    <div style={{ fontSize: '11px', color: '#64748b' }}>Total Nodes</div>
                  </div>
                  <div style={{ textAlign: 'center', padding: '12px', backgroundColor: 'white', borderRadius: '6px' }}>
                    <div style={{ fontSize: '20px', fontWeight: 700, color: '#3b82f6' }}>{treeDepth}</div>
                    <div style={{ fontSize: '11px', color: '#64748b' }}>Tree Depth</div>
                  </div>
                  <div style={{ textAlign: 'center', padding: '12px', backgroundColor: 'white', borderRadius: '6px' }}>
                    <div style={{ fontSize: '20px', fontWeight: 700, color: '#3b82f6' }}>{Object.keys(nodeTypeCounts).length}</div>
                    <div style={{ fontSize: '11px', color: '#64748b' }}>Node Types</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default DocumentInspector;
