import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import DocumentInspector from './components/DocumentInspector';
import FullDocumentViewer from './components/FullDocumentViewer';
import RawTextView from './components/RawTextView';

// ─── Types ───────────────────────────────────────────────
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

interface QueryResult {
  question: string;
  relevantNodes: string[];
  reasoning?: string;
  navigation?: string;
  answer: string;
  source: string;
}

interface DocumentInfo {
  id: string;
  name: string;
}

type ReasoningStep =
  | 'idle'
  | 'finding_document'
  | 'extracting_structure'
  | 'navigating_tree'
  | 'generating_answer'
  | 'complete';

// Node traversal state for animation
interface TraversalState {
  visitedPaths: Set<string>;   // paths the model has "looked at"
  activePath: string | null;   // the path currently being inspected
  selectedPaths: Set<string>;  // final chosen paths (green)
  navigationTrail: string[];   // ordered breadcrumb of traversal
}

const DEMO_DOCUMENT = `
CSL Finance Limited Q2 FY24 Earnings Conference Call

Page 1 of 15

MANAGEMENT:
MR. ROHIT GUPTA - WHOLE TIME DIRECTOR
MS. SARAH JAIN - CHIEF FINANCIAL OFFICER

CHORUS CALL:
MR. VIKRAM SHARMA - INVESTOR RELATIONS

Good afternoon, everyone. Welcome to the CSL Finance Limited Q2 FY24 Earnings Conference Call.

Safe Harbor Statement

This presentation contains forward-looking statements.

ROHIT GUPTA: Thank you. Good afternoon. Our loan book has grown to 858 crores. We target 1000 crores by FY24 end.

SARAH JAIN: Revenue for Q2 grew 22% to 156 crores. Margin expanded by 150 basis points.

We will now begin the question-and-answer session.

Dhwanil Desai: My question is about the 1000 crore target?

ROHIT GUPTA: We are tracking well. Pipeline is 400 crores in approved applications.

Sanjay Ladha: Can you elaborate on the wholesale segment?

ROHIT GUPTA: Wholesale contributed 35% of disbursements.

Sanjay Ladha: What about Suvidha loans?

ROHIT GUPTA: Suvidha represents 25% of portfolio. Retention is 85%.

Thank you everyone. Have a great evening.
`;

// ─── App ─────────────────────────────────────────────────
const App: React.FC = () => {
  const [documents, setDocuments] = useState<DocumentInfo[]>([]);
  const [selectedDocumentId, setSelectedDocumentId] = useState<string | null>(null);
  const [parsedData, setParsedData] = useState<LayoutIndex | null>(null);
  const [allParsedData, setAllParsedData] = useState<Map<string, LayoutIndex>>(new Map());
  const [allRawText, setAllRawText] = useState<Map<string, string>>(new Map());
  const [currentRawText, setCurrentRawText] = useState<string>('');
  const [selectedNode, setSelectedNode] = useState<LayoutNode | null>(null);
  const [activeQuery, setActiveQuery] = useState<QueryResult | null>(null);
  const [customQuestion, setCustomQuestion] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isParsingAll, setIsParsingAll] = useState(false);
  const [useLLM, setUseLLM] = useState(true);
  const [reasoningStep, setReasoningStep] = useState<ReasoningStep>('idle');
  const [viewMode, setViewMode] = useState<'tree' | 'document' | 'inspector' | 'raw'>('tree');
  const [docSearchQuery, setDocSearchQuery] = useState('');

  // Traversal animation state
  const [traversal, setTraversal] = useState<TraversalState>({
    visitedPaths: new Set(),
    activePath: null,
    selectedPaths: new Set(),
    navigationTrail: [],
  });

  const treeRef = useRef<HTMLDivElement>(null);

  // ─── Document filtering ─────────────────────────────
  const formatDocName = useCallback((filename: string) => {
    return filename
      .replace(/\.pdf$/i, '')
      .replace(/_/g, ' ')
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .split(' ')
      .map(w => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ');
  }, []);

  const filteredDocuments = useMemo(() => {
    if (!docSearchQuery.trim()) return documents;
    const q = docSearchQuery.toLowerCase();
    return documents.filter(doc =>
      doc.name.toLowerCase().includes(q) ||
      formatDocName(doc.name).toLowerCase().includes(q)
    );
  }, [documents, docSearchQuery, formatDocName]);

  // ─── Document loading ────────────────────────────────
  useEffect(() => {
    const fetchDocuments = async () => {
      try {
        const response = await fetch('http://localhost:3002/api/documents');
        const data = await response.json();
        setDocuments(data.documents);
        if (data.documents.length > 0) {
          // Parse all in background, select first immediately
          handleDocumentSelect(data.documents[0].id);
          parseAllDocuments(data.documents);
        }
      } catch (error) {
        console.error('Error fetching documents:', error);
      }
    };
    fetchDocuments();
  }, []);

  const parseAllDocuments = async (docs: DocumentInfo[]) => {
    setIsParsingAll(true);
    const parsedMap = new Map<string, LayoutIndex>();
    const rawTextMap = new Map<string, string>();

    // Parse in batches of 5 for better performance
    const batchSize = 5;
    for (let i = 0; i < docs.length; i += batchSize) {
      const batch = docs.slice(i, i + batchSize);
      const results = await Promise.allSettled(
        batch.map(async (doc) => {
          const response = await fetch(`http://localhost:3002/api/documents/${doc.id}/parse`, { method: 'POST' });
          const data = await response.json();
          return { docId: doc.id, data };
        })
      );

      for (const result of results) {
        if (result.status === 'fulfilled') {
          const { docId, data } = result.value;
          if (data.parsedData) parsedMap.set(docId, data.parsedData);
          if (data.text) rawTextMap.set(docId, data.text);
        }
      }

      // Update state incrementally so the UI shows progress
      setAllParsedData(prev => new Map([...prev, ...parsedMap]));
      setAllRawText(prev => new Map([...prev, ...rawTextMap]));
    }

    setIsParsingAll(false);
  };

  const handleDocumentSelect = async (id: string) => {
    setSelectedDocumentId(id);
    setActiveQuery(null);
    setReasoningStep('idle');
    resetTraversal();

    const existingParsed = allParsedData.get(id);
    const existingRawText = allRawText.get(id);

    if (existingParsed && existingRawText) {
      setParsedData(existingParsed);
      setCurrentRawText(existingRawText);
    } else {
      setParsedData(null);
      setCurrentRawText('');
      try {
        const response = await fetch(`http://localhost:3002/api/documents/${id}/parse`, { method: 'POST' });
        const data = await response.json();
        if (data.parsedData) {
          setParsedData(data.parsedData);
          setAllParsedData(prev => new Map([...prev, [id, data.parsedData]]));
        }
        if (data.text) {
          setCurrentRawText(data.text);
          setAllRawText(prev => new Map([...prev, [id, data.text]]));
        }
      } catch (error) {
        console.error('Error parsing document file:', error);
      }
    }
  };

  // ─── Traversal animation helpers ─────────────────────
  const resetTraversal = useCallback(() => {
    setTraversal({
      visitedPaths: new Set(),
      activePath: null,
      selectedPaths: new Set(),
      navigationTrail: [],
    });
  }, []);

  const animateTraversal = useCallback(
    async (relevantNodes: string[], navigation: string) => {
      // Extract numeric paths from the display labels like "Node 0.2.3: Title"
      const finalPaths: string[] = relevantNodes.map(n => {
        const match = n.match(/Node\s+([\d.]+)/);
        return match ? match[1] : n;
      });

      // Build a traversal sequence: root → each ancestor → final node
      const allPathsToVisit: string[] = [];
      const seen = new Set<string>();
      for (const fp of finalPaths) {
        const parts = fp.split('.');
        let accumulated = '';
        for (const part of parts) {
          accumulated = accumulated ? `${accumulated}.${part}` : part;
          if (!seen.has(accumulated)) {
            allPathsToVisit.push(accumulated);
            seen.add(accumulated);
          }
        }
      }

      // Animate visiting each path
      const visited = new Set<string>();
      const trail: string[] = [];

      for (const path of allPathsToVisit) {
        visited.add(path);
        trail.push(path);
        setTraversal({
          visitedPaths: new Set(visited),
          activePath: path,
          selectedPaths: new Set(), // not selected yet
          navigationTrail: [...trail],
        });
        // Scroll the active node into view
        setTimeout(() => {
          const el = document.getElementById(`tree-node-${path}`);
          el?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }, 50);
        await new Promise(r => setTimeout(r, 350));
      }

      // Mark final nodes as selected
      setTraversal({
        visitedPaths: new Set(visited),
        activePath: null,
        selectedPaths: new Set(finalPaths),
        navigationTrail: [...trail],
      });
    },
    [],
  );

  // ─── Query execution ────────────────────────────────
  const runQuery = async (question: string) => {
    if (!parsedData) return;
    setIsLoading(true);
    setReasoningStep('finding_document');
    setActiveQuery(null);
    resetTraversal();

    await new Promise(r => setTimeout(r, 600));
    setReasoningStep('extracting_structure');

    try {
      let docText = DEMO_DOCUMENT;
      if (selectedDocumentId) {
        const response = await fetch(`http://localhost:3002/api/documents/${selectedDocumentId}/parse`, { method: 'POST' });
        const data = await response.json();
        docText = data.text;
      }

      await new Promise(r => setTimeout(r, 600));
      setReasoningStep('navigating_tree');

      const endpoint = useLLM
        ? 'http://localhost:3002/api/query-llm'
        : 'http://localhost:3002/api/query';
      const fetchResponse = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: docText, question, useLLM }),
      });

      const data: QueryResult = await fetchResponse.json();

      // Animate the traversal on the tree
      if (data.relevantNodes && data.relevantNodes.length > 0) {
        await animateTraversal(data.relevantNodes, data.navigation || '');
      }

      setReasoningStep('generating_answer');
      await new Promise(r => setTimeout(r, 400));

      setActiveQuery(data);
      setReasoningStep('complete');
    } catch (error) {
      console.error('Error querying:', error);
      setReasoningStep('idle');
    } finally {
      setIsLoading(false);
    }
  };

  const handleCustomQuery = () => {
    if (customQuestion.trim()) runQuery(customQuestion);
  };

  const sampleQueries = [
    'What did Sanjay Ladha ask about Suvidha loans?',
    'What is the loan book target for FY24?',
    'Who asked about competition from banks?',
    'What was the revenue growth?',
  ];

  // ─── Node status helper ──────────────────────────────
  const getNodeStatus = (numericPath: string) => {
    if (traversal.selectedPaths.has(numericPath)) return 'selected'; // final choice
    if (traversal.activePath === numericPath) return 'active';       // currently scanning
    if (traversal.visitedPaths.has(numericPath)) return 'visited';   // already scanned
    return 'default';
  };

  // ─── Render a single tree node ───────────────────────
  const renderNode = (node: LayoutNode, numericPath: string, depth: number = 0) => {
    const isClicked = selectedNode?.id === node.id;
    const status = getNodeStatus(numericPath);

    const bgMap: Record<string, string> = {
      selected: '#dcfce7',
      active: '#dbeafe',
      visited: '#f0fdf4',
      default: depth === 0 ? 'var(--surface-color)' : 'transparent',
    };
    const borderMap: Record<string, string> = {
      selected: '2px solid #22c55e',
      active: '2px solid var(--primary-color)',
      visited: '1px solid #86efac',
      default: `1px solid ${depth === 0 ? 'var(--border-color)' : 'transparent'}`,
    };

    return (
      <div key={node.id} style={{ marginLeft: depth * 20 }}>
        <div
          id={`tree-node-${numericPath}`}
          onClick={() => setSelectedNode(node)}
          style={{
            padding: '10px 14px',
            margin: '4px 0',
            borderRadius: 'var(--radius)',
            cursor: 'pointer',
            backgroundColor: isClicked ? 'var(--primary-color)' : bgMap[status],
            color: isClicked ? 'white' : 'var(--text-main)',
            border: isClicked ? '2px solid var(--primary-color)' : borderMap[status],
            fontWeight: node.type === 'root' ? 600 : 400,
            fontSize: depth === 0 ? '14px' : '13px',
            transition: 'all 0.35s ease',
            boxShadow:
              status === 'active'
                ? '0 0 0 3px rgba(37,99,235,0.2)'
                : status === 'selected'
                  ? '0 0 0 3px rgba(34,197,94,0.2)'
                  : depth === 0
                    ? 'var(--shadow-sm)'
                    : 'none',
            position: 'relative' as const,
          }}
        >
          {/* Depth connector line */}
          {depth > 0 && (
            <span
              style={{
                position: 'absolute',
                left: -12,
                top: '50%',
                width: 10,
                height: 1,
                backgroundColor: 'var(--border-color)',
              }}
            />
          )}

          {/* Path badge */}
          <span
            style={{
              display: 'inline-block',
              backgroundColor:
                status === 'selected'
                  ? '#22c55e'
                  : status === 'active'
                    ? 'var(--primary-color)'
                    : status === 'visited'
                      ? '#86efac'
                      : 'var(--border-color)',
              color: ['selected', 'active'].includes(status) ? 'white' : 'var(--text-muted)',
              padding: '1px 7px',
              borderRadius: 8,
              fontSize: 11,
              fontWeight: 700,
              marginRight: 8,
              fontFamily: 'monospace',
              transition: 'all 0.3s ease',
            }}
          >
            {numericPath}
          </span>

          {node.title}

          {node.type === 'interaction' && node.speaker && (
            <span
              style={{
                backgroundColor: isClicked ? 'rgba(255,255,255,0.2)' : 'var(--border-color)',
                color: isClicked ? 'white' : 'var(--text-muted)',
                padding: '2px 8px',
                borderRadius: 12,
                fontSize: 11,
                marginLeft: 8,
                fontWeight: 500,
              }}
            >
              {node.speaker}
            </span>
          )}

          {node.type !== 'root' && (
            <span style={{ opacity: 0.5, marginLeft: 8, fontSize: 11 }}>
              Page {node.pageNumber}
            </span>
          )}

          {/* Status indicator icon */}
          {status === 'selected' && (
            <span style={{ marginLeft: 8, fontSize: 14 }}>✅</span>
          )}
          {status === 'active' && (
            <span
              style={{
                marginLeft: 8,
                fontSize: 12,
                animation: 'pulse 1s ease-in-out infinite',
              }}
            >
              🔍
            </span>
          )}
          {status === 'visited' && (
            <span style={{ marginLeft: 8, fontSize: 12, opacity: 0.6 }}>👁️</span>
          )}
        </div>

        {/* Children */}
        {node.children.map((child, index) =>
          renderNode(child, `${numericPath}.${index}`, depth + 1),
        )}
      </div>
    );
  };

  // ─── Navigation trail breadcrumb ─────────────────────
  const renderNavigationTrail = () => {
    if (traversal.navigationTrail.length === 0) return null;

    return (
      <div
        style={{
          marginTop: 16,
          padding: 12,
          backgroundColor: '#f0f9ff',
          borderRadius: 'var(--radius)',
          border: '1px solid #bae6fd',
        }}
      >
        <div style={{ fontSize: 11, fontWeight: 700, color: '#0369a1', marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.5px' }}>
          🧭 Model Navigation Path
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center' }}>
          {traversal.navigationTrail.map((path, i) => {
            const isSelected = traversal.selectedPaths.has(path);
            const isLast = i === traversal.navigationTrail.length - 1;
            return (
              <React.Fragment key={path}>
                <span
                  style={{
                    display: 'inline-block',
                    padding: '3px 8px',
                    borderRadius: 6,
                    fontSize: 12,
                    fontWeight: 600,
                    fontFamily: 'monospace',
                    backgroundColor: isSelected ? '#dcfce7' : '#e0f2fe',
                    color: isSelected ? '#15803d' : '#0c4a6e',
                    border: `1px solid ${isSelected ? '#86efac' : '#7dd3fc'}`,
                    transition: 'all 0.3s',
                  }}
                >
                  {path}
                </span>
                {!isLast && (
                  <span style={{ color: '#93c5fd', fontSize: 14, fontWeight: 700 }}>→</span>
                )}
              </React.Fragment>
            );
          })}
        </div>
      </div>
    );
  };

  // ─── Reasoning step indicator ────────────────────────
  const renderReasoningStep = (
    stepNum: number,
    label: string,
    icon: string,
    isActive: boolean,
    isDone: boolean,
    isPending: boolean,
  ) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 8 }}>
      <div
        style={{
          width: 32,
          height: 32,
          borderRadius: '50%',
          backgroundColor: isDone
            ? 'var(--success)'
            : isActive
              ? 'var(--primary-color)'
              : 'var(--border-color)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: 'white',
          fontSize: 14,
          fontWeight: 700,
          transition: 'all 0.3s ease',
          boxShadow: isActive ? '0 0 0 4px rgba(37,99,235,0.15)' : 'none',
        }}
      >
        {isDone ? '✓' : isActive ? icon : stepNum}
      </div>
      <span
        style={{
          color: isDone
            ? 'var(--text-main)'
            : isActive
              ? 'var(--primary-color)'
              : 'var(--text-muted)',
          fontWeight: isActive ? 600 : 500,
          fontSize: 14,
        }}
      >
        {label}
      </span>
    </div>
  );

  // ─── Sidebar: Searchable Document List ──────────────
  const renderDocumentSidebar = () => (
    <div className="document-sidebar">
      <div className="document-sidebar-header">
        <h2>📚 Documents</h2>
        <div className="subtitle">{documents.length} earnings call transcripts</div>
      </div>

      <div className="search-wrapper">
        <span className="search-icon">🔍</span>
        <input
          className="document-search"
          type="text"
          placeholder="Search documents…"
          value={docSearchQuery}
          onChange={e => setDocSearchQuery(e.target.value)}
        />
      </div>

      <div className="document-count-bar">
        <span>
          {docSearchQuery
            ? `${filteredDocuments.length} of ${documents.length}`
            : `${documents.length} documents`}
        </span>
        {isParsingAll && (
          <span style={{ color: 'var(--primary-color)' }}>Parsing…</span>
        )}
      </div>

      <div className="document-list">
        {filteredDocuments.length === 0 ? (
          <div className="document-list-empty">
            <div className="empty-icon">📄</div>
            <div>{docSearchQuery ? 'No documents match your search' : 'No documents found'}</div>
          </div>
        ) : (
          filteredDocuments.map(doc => {
            const isParsed = allParsedData.has(doc.id);
            const isActive = selectedDocumentId === doc.id;
            return (
              <div
                key={doc.id}
                className={`document-list-item ${isActive ? 'active' : ''}`}
                onClick={() => handleDocumentSelect(doc.id)}
                title={doc.name}
              >
                <span className="doc-icon">{isActive ? '📖' : '📄'}</span>
                <span className="doc-name">{formatDocName(doc.name)}</span>
                <span className={`doc-badge ${isParsed ? 'parsed' : 'pending'}`}>
                  {isParsed ? '✓' : '⏳'}
                </span>
              </div>
            );
          })
        )}
      </div>
    </div>
  );

  // ─── Loading screen ──────────────────────────────────
  if (isParsingAll && documents.length === 0) {
    return (
      <div
        style={{
          padding: 40,
          textAlign: 'center',
          minHeight: '100vh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: 'var(--bg-color)',
        }}
      >
        <div className="spinner" style={{ width: 48, height: 48, marginBottom: 24 }} />
        <h2 style={{ margin: '0 0 8px 0', color: 'var(--text-main)' }}>Loading Document Library…</h2>
        <p style={{ margin: 0, color: 'var(--text-muted)' }}>Parsing all documents and building hierarchy trees</p>
      </div>
    );
  }

  // ─── Main layout ─────────────────────────────────────
  const steps: [number, string, string][] = [
    [1, 'Step 1: Selecting relevant document', '⋯'],
    [2, 'Step 2: Extracting hierarchy layout', '⋯'],
    [3, 'Step 3: Navigating tree & choosing nodes', '🔍'],
    [4, 'Step 4: Synthesizing final answer', '⋯'],
  ];
  const stepOrder: ReasoningStep[] = ['finding_document', 'extracting_structure', 'navigating_tree', 'generating_answer'];
  const currentIdx = stepOrder.indexOf(reasoningStep);

  return (
    <div style={{ backgroundColor: 'var(--bg-color)', minHeight: '100vh', padding: '24px' }}>
      <style>{`@keyframes pulse { 0%,100%{opacity:1} 50%{opacity:0.4} }`}</style>

      <div className="animate-fade-in">
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, maxWidth: 1800, margin: '0 auto 20px auto', padding: '0 4px' }}>
          <div>
            <h1 style={{ fontSize: 26, fontWeight: 700, color: 'var(--text-main)', margin: '0 0 4px 0', letterSpacing: '-0.5px' }}>
              Layout-Aware Document Parser
            </h1>
            <p style={{ color: 'var(--text-muted)', margin: 0, fontSize: 14 }}>
              Hierarchical parsing with Mistral Large LLM reasoning
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={{ fontSize: 14, color: '#6c757d' }}>Model:</span>
            <button
              onClick={() => setUseLLM(!useLLM)}
              style={{
                padding: '10px 20px',
                borderRadius: 'var(--radius)',
                border: '1px solid ' + (useLLM ? 'var(--primary-color)' : 'var(--border-color)'),
                backgroundColor: useLLM ? 'var(--primary-color)' : 'var(--surface-color)',
                color: useLLM ? 'white' : 'var(--text-main)',
                fontSize: 14,
                cursor: 'pointer',
                fontWeight: 600,
                boxShadow: useLLM ? 'var(--shadow-sm)' : 'none',
              }}
            >
              {useLLM ? '🤖 Mistral Large' : '📋 Rule-based'}
            </button>
          </div>
        </div>

        {/* 3-zone grid: sidebar | center | right */}
        <div className="app-layout">
          {/* ─── LEFT SIDEBAR: Document List ────────── */}
          {renderDocumentSidebar()}

          {/* ─── CENTER: View Modes ────────────────── */}
          <div>
            {/* View Mode Tabs */}
            {(parsedData || selectedDocumentId) && (
              <div className="view-mode-tabs">
                {[
                  { mode: 'tree', label: '🌳 Tree View', desc: 'Hierarchy' },
                  { mode: 'document', label: '📄 Full Doc', desc: 'Text + search' },
                  { mode: 'inspector', label: '🔍 Inspector', desc: 'Debug info' },
                  { mode: 'raw', label: '📝 Raw Text', desc: 'Extracted text' },
                ].map(({ mode, label, desc }) => (
                  <button
                    key={mode}
                    className={`view-mode-tab ${viewMode === mode ? 'active' : ''}`}
                    onClick={() => setViewMode(mode as typeof viewMode)}
                  >
                    <div className="tab-label">{label}</div>
                    <div className="tab-desc">{desc}</div>
                  </button>
                ))}
              </div>
            )}

            {/* Content based on view mode */}
            {!selectedDocumentId && (
              <div
                style={{
                  backgroundColor: 'var(--surface-color)',
                  borderRadius: 'var(--radius)',
                  padding: 60,
                  boxShadow: 'var(--shadow-md)',
                  textAlign: 'center',
                  color: 'var(--text-muted)',
                }}
              >
                <div style={{ fontSize: 48, marginBottom: 16, opacity: 0.4 }}>📄</div>
                <div style={{ fontSize: 16, fontWeight: 600, marginBottom: 4 }}>No Document Selected</div>
                <div style={{ fontSize: 13 }}>Select a document from the sidebar to view its parsed hierarchy</div>
              </div>
            )}

            {selectedDocumentId && !parsedData && (
              <div className="content-loading">
                <div className="spinner" />
                <div style={{ fontSize: 14 }}>Parsing document…</div>
              </div>
            )}

            {viewMode === 'tree' && parsedData && (
              <div
                ref={treeRef}
                style={{
                  backgroundColor: 'var(--surface-color)',
                  borderRadius: 'var(--radius)',
                  padding: 24,
                  boxShadow: 'var(--shadow-md)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                  <h2 style={{ margin: 0, fontSize: 18, color: 'var(--text-main)', fontWeight: 600 }}>
                    🌳 Document Hierarchy
                  </h2>
                  <span
                    style={{
                      fontSize: 12,
                      backgroundColor: 'var(--bg-color)',
                      color: 'var(--text-muted)',
                      padding: '4px 10px',
                      borderRadius: 16,
                      fontWeight: 600,
                      border: '1px solid var(--border-color)',
                    }}
                  >
                    {parsedData.totalNodes} Nodes
                  </span>
                </div>

                <div style={{ marginBottom: 12, fontSize: 14, fontWeight: 500, color: 'var(--text-main)' }}>
                  {parsedData.documentTitle}
                </div>

                {/* Anchors */}
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
                  {[
                    { label: 'Root', found: parsedData.anchors.root.found },
                    { label: `Roster (${parsedData.anchors.roster.speakers.length})`, found: parsedData.anchors.roster.found },
                    { label: 'Phase-Shift', found: parsedData.anchors.phaseShift.found },
                    { label: `${parsedData.anchors.turnTaking.count} Turns`, found: parsedData.anchors.turnTaking.found },
                  ].map(a => (
                    <span
                      key={a.label}
                      style={{
                        backgroundColor: a.found ? '#d1fae5' : '#fef3c7',
                        color: a.found ? '#065f46' : '#92400e',
                        padding: '4px 10px',
                        borderRadius: 16,
                        fontSize: 11,
                        fontWeight: 600,
                        border: `1px solid ${a.found ? '#a7f3d0' : '#fde68a'}`,
                      }}
                    >
                      {a.found ? '✓' : '?'} {a.label}
                    </span>
                  ))}
                </div>

                {/* Legend */}
                {traversal.navigationTrail.length > 0 && (
                  <div
                    style={{
                      display: 'flex',
                      gap: 16,
                      marginBottom: 12,
                      fontSize: 11,
                      color: 'var(--text-muted)',
                      flexWrap: 'wrap',
                    }}
                  >
                    <span>🔍 Scanning</span>
                    <span>👁️ Visited</span>
                    <span>✅ Selected</span>
                  </div>
                )}

                {/* Tree nodes */}
                <div
                  style={{ maxHeight: 600, overflowY: 'auto', paddingRight: 8 }}
                  className="custom-scroll"
                >
                  {parsedData.nodes.map((node, index) => renderNode(node, `${index}`, 0))}
                </div>

                {/* Navigation trail breadcrumb */}
                {renderNavigationTrail()}
              </div>
            )}

            {viewMode === 'document' && parsedData && (
              <div style={{
                backgroundColor: 'var(--surface-color)',
                borderRadius: 'var(--radius)',
                padding: 24,
                boxShadow: 'var(--shadow-md)',
                height: 800,
              }}>
                <FullDocumentViewer
                  parsedData={parsedData}
                  documentName={documents.find(d => d.id === selectedDocumentId)?.name || 'Document'}
                />
              </div>
            )}

            {viewMode === 'inspector' && parsedData && (
              <div style={{
                backgroundColor: 'var(--surface-color)',
                borderRadius: 'var(--radius)',
                padding: 24,
                boxShadow: 'var(--shadow-md)',
                height: 800,
              }}>
                <DocumentInspector
                  parsedData={parsedData}
                  rawText={currentRawText}
                />
              </div>
            )}

            {viewMode === 'raw' && currentRawText && (
              <div style={{
                backgroundColor: 'var(--surface-color)',
                borderRadius: 'var(--radius)',
                padding: 24,
                boxShadow: 'var(--shadow-md)',
                height: 800,
              }}>
                <RawTextView
                  rawText={currentRawText}
                  documentName={documents.find(d => d.id === selectedDocumentId)?.name || 'Document'}
                />
              </div>
            )}

            {/* Node detail panel - only show in tree view */}
            {viewMode === 'tree' && selectedNode && (
              <div
                className="animate-fade-in"
                style={{
                  marginTop: 24,
                  backgroundColor: 'var(--surface-color)',
                  borderRadius: 'var(--radius)',
                  padding: 24,
                  boxShadow: 'var(--shadow-md)',
                  border: '1px solid var(--border-color)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                  <h3 style={{ margin: 0, fontSize: 16, color: 'var(--text-main)' }}>
                    📝 {selectedNode.title}
                  </h3>
                  <button
                    onClick={() => setSelectedNode(null)}
                    style={{
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                      fontSize: 16,
                      color: 'var(--text-muted)',
                    }}
                  >
                    ✕
                  </button>
                </div>
                {selectedNode.speaker && (
                  <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 8 }}>
                    Speaker: <strong>{selectedNode.speaker}</strong>
                  </div>
                )}
                <div
                  style={{
                    fontSize: 13,
                    color: 'var(--text-main)',
                    lineHeight: 1.6,
                    maxHeight: 200,
                    overflowY: 'auto',
                    backgroundColor: 'var(--bg-color)',
                    padding: 16,
                    borderRadius: 'var(--radius)',
                    border: '1px solid var(--border-color)',
                    whiteSpace: 'pre-wrap',
                  }}
                  className="custom-scroll"
                >
                  {selectedNode.content || '(No content)'}
                </div>
              </div>
            )}
          </div>

          {/* ─── RIGHT: Query & Results ───────────────── */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
            {/* Ask box */}
            <div style={{ backgroundColor: 'var(--surface-color)', borderRadius: 'var(--radius)', padding: 28, boxShadow: 'var(--shadow-md)' }}>
              <h2 style={{ margin: '0 0 18px 0', fontSize: 20, color: 'var(--text-main)', fontWeight: 600 }}>🔍 Ask the Document</h2>

              {selectedDocumentId && (
                <div style={{ marginBottom: 16, padding: 10, backgroundColor: '#eff6ff', borderRadius: 'var(--radius)', border: '1px solid #bfdbfe' }}>
                  <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Querying: </span>
                  <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--primary-color)' }}>
                    {documents.find(d => d.id === selectedDocumentId)?.name || 'Selected Document'}
                  </span>
                </div>
              )}

              <div style={{ display: 'flex', gap: 10, marginBottom: 16 }}>
                <input
                  type="text"
                  value={customQuestion}
                  onChange={e => setCustomQuestion(e.target.value)}
                  onKeyPress={e => e.key === 'Enter' && handleCustomQuery()}
                  placeholder="Ask a question about the document…"
                  style={{
                    flex: 1,
                    padding: '12px 18px',
                    borderRadius: 'var(--radius)',
                    border: '1px solid var(--border-color)',
                    fontSize: 14,
                    outline: 'none',
                    fontFamily: 'var(--font-family)',
                    transition: 'border-color 0.2s',
                  }}
                  onFocus={e => (e.target.style.borderColor = 'var(--primary-color)')}
                  onBlur={e => (e.target.style.borderColor = 'var(--border-color)')}
                />
                <button
                  onClick={handleCustomQuery}
                  disabled={isLoading || !customQuestion.trim()}
                  style={{
                    padding: '12px 24px',
                    borderRadius: 'var(--radius)',
                    border: 'none',
                    backgroundColor: isLoading ? 'var(--text-muted)' : 'var(--primary-color)',
                    color: 'white',
                    fontSize: 14,
                    cursor: isLoading ? 'not-allowed' : 'pointer',
                    fontWeight: 600,
                    boxShadow: isLoading ? 'none' : 'var(--shadow-sm)',
                  }}
                >
                  {isLoading ? 'Thinking…' : 'Ask'}
                </button>
              </div>

              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 10, fontWeight: 500 }}>
                Or try sample questions:
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {sampleQueries.map((q, i) => (
                  <button
                    key={i}
                    onClick={() => { setCustomQuestion(q); runQuery(q); }}
                    disabled={isLoading}
                    style={{
                      padding: '8px 14px',
                      borderRadius: 20,
                      border: '1px solid var(--border-color)',
                      backgroundColor: 'var(--bg-color)',
                      fontSize: 12,
                      color: 'var(--text-main)',
                      cursor: isLoading ? 'not-allowed' : 'pointer',
                      fontWeight: 500,
                    }}
                  >
                    {q.length > 40 ? q.slice(0, 40) + '…' : q}
                  </button>
                ))}
              </div>
            </div>

            {/* Reasoning trace */}
            {reasoningStep !== 'idle' && (
              <div
                className="animate-fade-in"
                style={{
                  backgroundColor: 'var(--surface-color)',
                  borderRadius: 'var(--radius)',
                  padding: 28,
                  boxShadow: 'var(--shadow-md)',
                }}
              >
                <h3 style={{ margin: '0 0 18px 0', fontSize: 18, color: 'var(--text-main)', fontWeight: 600 }}>
                  ⚡ Visual Reasoning Trace
                </h3>
                {steps.map(([num, label, icon], i) =>
                  renderReasoningStep(
                    num,
                    label,
                    icon,
                    stepOrder[i] === reasoningStep,
                    currentIdx > i || reasoningStep === 'complete',
                    currentIdx < i && reasoningStep !== 'complete',
                  ),
                )}

                {/* Show traversal stats */}
                {traversal.navigationTrail.length > 0 && (
                  <div
                    style={{
                      marginTop: 16,
                      padding: 14,
                      backgroundColor: '#fefce8',
                      borderRadius: 'var(--radius)',
                      border: '1px solid #fde68a',
                      fontSize: 13,
                      color: '#854d0e',
                      lineHeight: 1.5,
                    }}
                  >
                    <strong>Traversal:</strong> Scanned {traversal.visitedPaths.size} nodes →
                    Selected {traversal.selectedPaths.size} relevant
                    {traversal.selectedPaths.size > 0 && (
                      <span>
                        {' '}
                        (
                        {[...traversal.selectedPaths].map((p, i) => (
                          <span key={p}>
                            <code style={{ backgroundColor: '#dcfce7', padding: '1px 4px', borderRadius: 4 }}>{p}</code>
                            {i < traversal.selectedPaths.size - 1 ? ', ' : ''}
                          </span>
                        ))}
                        )
                      </span>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Results */}
            {activeQuery && reasoningStep === 'complete' && (
              <div
                className="animate-fade-in"
                style={{
                  backgroundColor: 'var(--surface-color)',
                  borderRadius: 'var(--radius)',
                  padding: 28,
                  boxShadow: 'var(--shadow-md)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
                  <h3 style={{ margin: 0, fontSize: 18, color: 'var(--text-main)', fontWeight: 600 }}>🧠 Reasoning Result</h3>
                  <span
                    style={{
                      backgroundColor: activeQuery.source === 'mistral-large-latest' ? '#eff6ff' : 'var(--bg-color)',
                      color: activeQuery.source === 'mistral-large-latest' ? 'var(--primary-hover)' : 'var(--text-muted)',
                      padding: '5px 12px',
                      borderRadius: 20,
                      fontSize: 12,
                      fontWeight: 600,
                      border: '1px solid ' + (activeQuery.source === 'mistral-large-latest' ? '#bfdbfe' : 'var(--border-color)'),
                    }}
                  >
                    {activeQuery.source === 'mistral-large-latest' ? '🤖 Mistral Large' : '📋 Rule-based'}
                  </span>
                </div>

                {/* Relevant Nodes */}
                {activeQuery.relevantNodes && activeQuery.relevantNodes.length > 0 && (
                  <div style={{ marginBottom: 20 }}>
                    <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 8, fontWeight: 500 }}>
                      Selected Nodes:
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      {activeQuery.relevantNodes.map((node, i) => (
                        <span
                          key={i}
                          style={{
                            backgroundColor: '#dcfce7',
                            color: '#15803d',
                            border: '1px solid #86efac',
                            padding: '5px 12px',
                            borderRadius: 16,
                            fontSize: 12,
                            fontWeight: 500,
                          }}
                        >
                          {node}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* Navigation path */}
                {activeQuery.navigation && (
                  <div style={{ marginBottom: 20, padding: 14, backgroundColor: '#f0f9ff', borderRadius: 'var(--radius)', border: '1px solid #bae6fd' }}>
                    <div style={{ fontWeight: 600, fontSize: 12, color: '#0369a1', marginBottom: 4 }}>Navigation Path:</div>
                    <div style={{ fontSize: 13, color: '#0c4a6e' }}>{activeQuery.navigation}</div>
                  </div>
                )}

                {/* Reasoning */}
                {activeQuery.reasoning && (
                  <div style={{ marginBottom: 20 }}>
                    <div style={{ backgroundColor: '#fef3c7', padding: 18, borderRadius: 'var(--radius)', borderLeft: '4px solid #f59e0b' }}>
                      <div style={{ fontWeight: 600, fontSize: 13, color: '#b45309', marginBottom: 6 }}>LLM Reasoning:</div>
                      <div style={{ fontSize: 13, color: '#92400e', lineHeight: 1.5 }}>{activeQuery.reasoning}</div>
                    </div>
                  </div>
                )}

                {/* Answer */}
                <div style={{ marginBottom: 20 }}>
                  <div style={{ fontWeight: 600, fontSize: 14, color: 'var(--text-main)', marginBottom: 10 }}>Answer:</div>
                  <div
                    style={{
                      backgroundColor: 'var(--bg-color)',
                      padding: 20,
                      borderRadius: 'var(--radius)',
                      fontSize: 14,
                      color: 'var(--text-main)',
                      lineHeight: 1.7,
                      border: '1px solid var(--border-color)',
                      whiteSpace: 'pre-wrap',
                    }}
                  >
                    {activeQuery.answer}
                  </div>
                </div>

                {/* Token reduction */}
                {activeQuery.relevantNodes && activeQuery.relevantNodes.length > 0 && (
                  <div
                    style={{
                      padding: 14,
                      backgroundColor: 'var(--surface-color)',
                      border: '1px solid var(--border-color)',
                      borderRadius: 'var(--radius)',
                      fontSize: 12,
                      color: 'var(--text-muted)',
                      textAlign: 'center',
                    }}
                  >
                    <strong>Search Space:</strong> Full doc ~2000 tokens → Relevant nodes ~
                    {activeQuery.relevantNodes.length * 50} tokens ={' '}
                    <strong>~{Math.round(2000 / (activeQuery.relevantNodes.length * 50))}x reduction</strong>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default App;
