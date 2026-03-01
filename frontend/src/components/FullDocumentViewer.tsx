import React, { useState, useRef, useEffect, useMemo } from 'react';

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

interface SearchResult {
  nodeId: string;
  nodePath: string;
  nodeTitle: string;
  speaker?: string;
  matches: Array<{
    start: number;
    end: number;
    text: string;
  }>;
  preview: string;
}

interface FullDocumentViewerProps {
  parsedData: LayoutIndex;
  documentName: string;
}

const FullDocumentViewer: React.FC<FullDocumentViewerProps> = ({ parsedData, documentName }) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [currentResultIndex, setCurrentResultIndex] = useState(0);
  const [isSearching, setIsSearching] = useState(false);
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);
  const resultRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  // Flatten all nodes into a linear array for display
  const flattenedNodes = useMemo(() => {
    const nodes: Array<{ node: LayoutNode; path: string; level: number }> = [];
    
    const traverse = (nodeList: LayoutNode[], parentPath: string, level: number) => {
      nodeList.forEach((node, index) => {
        const path = parentPath ? `${parentPath}.${index}` : `${index}`;
        nodes.push({ node, path, level });
        if (node.children.length > 0) {
          traverse(node.children, path, level + 1);
        }
      });
    };
    
    traverse(parsedData.nodes, '', 0);
    return nodes;
  }, [parsedData]);

  // Perform search
  const performSearch = () => {
    if (!searchQuery.trim()) {
      setSearchResults([]);
      return;
    }

    setIsSearching(true);
    const results: SearchResult[] = [];
    const query = caseSensitive ? searchQuery : searchQuery.toLowerCase();

    flattenedNodes.forEach(({ node, path }) => {
      const textToSearch = caseSensitive ? node.content : node.content.toLowerCase();
      const originalText = node.content;
      
      let regex: RegExp;
      if (wholeWord) {
        regex = new RegExp(`\\b${escapeRegex(searchQuery)}\\b`, caseSensitive ? 'g' : 'gi');
      } else {
        regex = new RegExp(escapeRegex(searchQuery), caseSensitive ? 'g' : 'gi');
      }

      const matches: Array<{ start: number; end: number; text: string }> = [];
      let match;
      
      while ((match = regex.exec(textToSearch)) !== null) {
        matches.push({
          start: match.index,
          end: match.index + match[0].length,
          text: originalText.substring(match.index, match.index + match[0].length),
        });
      }

      if (matches.length > 0) {
        // Create preview with context
        const firstMatch = matches[0];
        const contextStart = Math.max(0, firstMatch.start - 50);
        const contextEnd = Math.min(originalText.length, firstMatch.end + 50);
        const preview = originalText.substring(contextStart, contextEnd);

        results.push({
          nodeId: node.id,
          nodePath: path,
          nodeTitle: node.title,
          speaker: node.speaker,
          matches,
          preview,
        });
      }
    });

    setSearchResults(results);
    setCurrentResultIndex(0);
    setIsSearching(false);

    // Scroll to first result if found
    if (results.length > 0) {
      setTimeout(() => scrollToResult(0), 100);
    }
  };

  const escapeRegex = (string: string): string => {
    return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  };

  const scrollToResult = (index: number) => {
    if (index < 0 || index >= searchResults.length) return;
    
    const result = searchResults[index];
    const element = resultRefs.current.get(result.nodeId);
    
    if (element && contentRef.current) {
      element.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setCurrentResultIndex(index);
    }
  };

  const highlightText = (text: string, matches: Array<{ start: number; end: number }>) => {
    if (matches.length === 0) return text;

    const parts: JSX.Element[] = [];
    let lastIndex = 0;

    matches.forEach((match, idx) => {
      // Add text before match
      if (match.start > lastIndex) {
        parts.push(
          <span key={`before-${idx}`}>{text.substring(lastIndex, match.start)}</span>
        );
      }
      
      // Add highlighted match
      parts.push(
        <mark
          key={`match-${idx}`}
          style={{
            backgroundColor: '#fde047',
            color: '#854d0e',
            padding: '2px 4px',
            borderRadius: '3px',
            fontWeight: 600,
          }}
        >
          {text.substring(match.start, match.end)}
        </mark>
      );
      
      lastIndex = match.end;
    });

    // Add remaining text
    if (lastIndex < text.length) {
      parts.push(<span key="after">{text.substring(lastIndex)}</span>);
    }

    return parts;
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      performSearch();
    }
  };

  // Handle Ctrl+F
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'f') {
        e.preventDefault();
        const searchInput = document.getElementById('document-search-input');
        searchInput?.focus();
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, []);

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      {/* Search Bar */}
      <div
        style={{
          backgroundColor: '#f8fafc',
          padding: '16px',
          borderRadius: '8px',
          border: '1px solid #e2e8f0',
          marginBottom: '16px',
        }}
      >
        <div style={{ display: 'flex', gap: '12px', marginBottom: '12px' }}>
          <div style={{ flex: 1, position: 'relative' }}>
            <input
              id="document-search-input"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Search document content... (Ctrl+F)"
              style={{
                width: '100%',
                padding: '10px 14px 10px 40px',
                borderRadius: '6px',
                border: '1px solid #e2e8f0',
                fontSize: '14px',
                outline: 'none',
                boxSizing: 'border-box',
              }}
            />
            <span
              style={{
                position: 'absolute',
                left: '14px',
                top: '50%',
                transform: 'translateY(-50%)',
                color: '#94a3b8',
                fontSize: '16px',
              }}
            >
              🔍
            </span>
          </div>
          <button
            onClick={performSearch}
            disabled={!searchQuery.trim() || isSearching}
            style={{
              padding: '10px 24px',
              borderRadius: '6px',
              border: 'none',
              backgroundColor: !searchQuery.trim() || isSearching ? '#cbd5e1' : '#3b82f6',
              color: 'white',
              fontSize: '14px',
              fontWeight: 500,
              cursor: !searchQuery.trim() || isSearching ? 'not-allowed' : 'pointer',
            }}
          >
            {isSearching ? 'Searching...' : 'Search'}
          </button>
        </div>

        {/* Search Options */}
        <div style={{ display: 'flex', gap: '16px', alignItems: 'center' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', fontSize: '13px', color: '#64748b' }}>
            <input
              type="checkbox"
              checked={caseSensitive}
              onChange={(e) => setCaseSensitive(e.target.checked)}
              style={{ cursor: 'pointer' }}
            />
            Case sensitive
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', fontSize: '13px', color: '#64748b' }}>
            <input
              type="checkbox"
              checked={wholeWord}
              onChange={(e) => setWholeWord(e.target.checked)}
              style={{ cursor: 'pointer' }}
            />
            Whole word
          </label>
          
          {searchResults.length > 0 && (
            <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: '12px' }}>
              <span style={{ fontSize: '13px', color: '#64748b' }}>
                {currentResultIndex + 1} of {searchResults.length} results
              </span>
              <div style={{ display: 'flex', gap: '4px' }}>
                <button
                  onClick={() => scrollToResult(currentResultIndex - 1)}
                  disabled={currentResultIndex === 0}
                  style={{
                    padding: '6px 12px',
                    borderRadius: '4px',
                    border: '1px solid #e2e8f0',
                    backgroundColor: 'white',
                    fontSize: '12px',
                    cursor: currentResultIndex === 0 ? 'not-allowed' : 'pointer',
                    opacity: currentResultIndex === 0 ? 0.5 : 1,
                  }}
                >
                  ↑ Previous
                </button>
                <button
                  onClick={() => scrollToResult(currentResultIndex + 1)}
                  disabled={currentResultIndex === searchResults.length - 1}
                  style={{
                    padding: '6px 12px',
                    borderRadius: '4px',
                    border: '1px solid #e2e8f0',
                    backgroundColor: 'white',
                    fontSize: '12px',
                    cursor: currentResultIndex === searchResults.length - 1 ? 'not-allowed' : 'pointer',
                    opacity: currentResultIndex === searchResults.length - 1 ? 0.5 : 1,
                  }}
                >
                  Next ↓
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Search Results Summary */}
      {searchResults.length > 0 && (
        <div
          style={{
            backgroundColor: '#fefce8',
            padding: '12px 16px',
            borderRadius: '6px',
            border: '1px solid #fde68a',
            marginBottom: '16px',
          }}
        >
          <div style={{ fontSize: '13px', color: '#854d0e' }}>
            <strong>{searchResults.length}</strong> results found in{' '}
            <strong>{searchResults.length}</strong> sections
          </div>
        </div>
      )}

      {/* Document Content */}
      <div
        ref={contentRef}
        style={{
          flex: 1,
          overflow: 'auto',
          backgroundColor: 'white',
          borderRadius: '8px',
          border: '1px solid #e2e8f0',
          padding: '24px',
        }}
      >
        <div style={{ maxWidth: '900px', margin: '0 auto' }}>
          {/* Document Header */}
          <div style={{ marginBottom: '32px', paddingBottom: '24px', borderBottom: '2px solid #e2e8f0' }}>
            <h1 style={{ margin: '0 0 8px 0', fontSize: '24px', color: '#1e293b' }}>
              {parsedData.documentTitle}
            </h1>
            <div style={{ fontSize: '13px', color: '#64748b' }}>
              Document: {documentName} • {flattenedNodes.length} sections •{' '}
              {flattenedNodes.reduce((acc, { node }) => acc + node.content.length, 0).toLocaleString()} characters
            </div>
          </div>

          {/* Document Sections */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
            {flattenedNodes.map(({ node, path, level }) => {
              const searchResult = searchResults.find((r) => r.nodeId === node.id);
              const isActiveResult =
                searchResults.length > 0 && searchResults[currentResultIndex]?.nodeId === node.id;

              return (
                <div
                  key={node.id}
                  ref={(el) => {
                    if (el) resultRefs.current.set(node.id, el);
                  }}
                  style={{
                    padding: '20px',
                    backgroundColor: isActiveResult ? '#fefce8' : '#f8fafc',
                    borderRadius: '8px',
                    border: isActiveResult ? '2px solid #fbbf24' : '1px solid #e2e8f0',
                    marginLeft: level * 20,
                  }}
                >
                  {/* Section Header */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '12px',
                      marginBottom: '12px',
                      paddingBottom: '12px',
                      borderBottom: '1px solid #e2e8f0',
                    }}
                  >
                    <span
                      style={{
                        display: 'inline-block',
                        backgroundColor: getNodeTypeColor(node.type),
                        color: 'white',
                        padding: '3px 10px',
                        borderRadius: '4px',
                        fontSize: '10px',
                        fontWeight: 600,
                        textTransform: 'uppercase',
                      }}
                    >
                      {node.type}
                    </span>
                    <span style={{ fontWeight: 600, color: '#1e293b', fontSize: '15px' }}>
                      {node.title}
                    </span>
                    <span style={{ color: '#94a3b8', fontSize: '12px', marginLeft: 'auto' }}>
                      Path: {path} • Page {node.pageNumber}
                    </span>
                  </div>

                  {/* Speaker Tag */}
                  {node.speaker && (
                    <div
                      style={{
                        display: 'inline-block',
                        backgroundColor: '#dbeafe',
                        color: '#1e40af',
                        padding: '4px 12px',
                        borderRadius: '12px',
                        fontSize: '12px',
                        fontWeight: 500,
                        marginBottom: '12px',
                      }}
                    >
                      🎤 {node.speaker}
                    </div>
                  )}

                  {/* Content */}
                  <div
                    style={{
                      fontSize: '14px',
                      lineHeight: '1.7',
                      color: '#334155',
                      whiteSpace: 'pre-wrap',
                    }}
                  >
                    {searchResult
                      ? highlightText(node.content, searchResult.matches)
                      : node.content}
                  </div>

                  {/* Match Count Badge */}
                  {searchResult && (
                    <div
                      style={{
                        marginTop: '12px',
                        display: 'inline-block',
                        backgroundColor: '#fde047',
                        color: '#854d0e',
                        padding: '4px 10px',
                        borderRadius: '12px',
                        fontSize: '11px',
                        fontWeight: 600,
                      }}
                    >
                      {searchResult.matches.length} match{searchResult.matches.length > 1 ? 'es' : ''}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* End of Document */}
          <div
            style={{
              marginTop: '32px',
              paddingTop: '24px',
              borderTop: '2px solid #e2e8f0',
              textAlign: 'center',
              color: '#94a3b8',
              fontSize: '13px',
            }}
          >
            End of Document
          </div>
        </div>
      </div>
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

export default FullDocumentViewer;
