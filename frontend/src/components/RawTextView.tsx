import React, { useState, useRef, useEffect } from 'react';

interface RawTextViewProps {
  rawText: string;
  documentName: string;
}

const RawTextView: React.FC<RawTextViewProps> = ({ rawText, documentName }) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [currentMatchIndex, setCurrentMatchIndex] = useState(0);
  const [matches, setMatches] = useState<Array<{ start: number; end: number }>>([]);
  const [caseSensitive, setCaseSensitive] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLPreElement>(null);

  const performSearch = () => {
    if (!searchQuery.trim()) {
      setMatches([]);
      return;
    }

    const textToSearch = caseSensitive ? rawText : rawText.toLowerCase();
    const query = caseSensitive ? searchQuery : searchQuery.toLowerCase();
    const foundMatches: Array<{ start: number; end: number }> = [];

    let index = 0;
    while ((index = textToSearch.indexOf(query, index)) !== -1) {
      foundMatches.push({ start: index, end: index + query.length });
      index += query.length;
    }

    setMatches(foundMatches);
    setCurrentMatchIndex(0);

    if (foundMatches.length > 0) {
      scrollToMatch(0, foundMatches);
    }
  };

  const scrollToMatch = (index: number, matchList = matches) => {
    if (index < 0 || index >= matchList.length || !textRef.current) return;

    const match = matchList[index];
    const textContent = textRef.current.textContent || '';
    
    // Find the text node containing the match
    const walker = document.createTreeWalker(
      textRef.current,
      NodeFilter.SHOW_TEXT,
      null
    );

    let currentOffset = 0;
    let textNode;
    
    while ((textNode = walker.nextNode())) {
      const nodeLength = textNode.textContent?.length || 0;
      if (currentOffset + nodeLength > match.start) {
        // Found the node containing our match
        const range = document.createRange();
        const offsetInNode = match.start - currentOffset;
        range.setStart(textNode, offsetInNode);
        range.setEnd(textNode, offsetInNode + (match.end - match.start));
        
        const selection = window.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(range);
        
        // Scroll into view
        const rect = range.getBoundingClientRect();
        if (contentRef.current) {
          const containerRect = contentRef.current.getBoundingClientRect();
          const relativeTop = rect.top - containerRect.top + contentRef.current.scrollTop;
          contentRef.current.scrollTo({
            top: relativeTop - 100,
            behavior: 'smooth',
          });
        }
        break;
      }
      currentOffset += nodeLength;
    }

    setCurrentMatchIndex(index);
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
        const searchInput = document.getElementById('raw-text-search-input');
        searchInput?.focus();
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, []);

  // Highlight search matches
  const renderHighlightedText = () => {
    if (matches.length === 0) {
      return rawText;
    }

    const parts: JSX.Element[] = [];
    let lastIndex = 0;

    matches.forEach((match, idx) => {
      // Add text before match
      if (match.start > lastIndex) {
        parts.push(
          <span key={`text-${idx}`}>{rawText.substring(lastIndex, match.start)}</span>
        );
      }

      // Add highlighted match
      const isCurrentMatch = idx === currentMatchIndex;
      parts.push(
        <mark
          key={`match-${idx}`}
          style={{
            backgroundColor: isCurrentMatch ? '#fbbf24' : '#fde047',
            color: '#854d0e',
            padding: isCurrentMatch ? '2px 4px' : '2px 0',
            borderRadius: '3px',
            fontWeight: isCurrentMatch ? 700 : 600,
            boxShadow: isCurrentMatch ? '0 0 0 2px #f59e0b' : 'none',
          }}
        >
          {rawText.substring(match.start, match.end)}
        </mark>
      );

      lastIndex = match.end;
    });

    // Add remaining text
    if (lastIndex < rawText.length) {
      parts.push(<span key="text-end">{rawText.substring(lastIndex)}</span>
      );
    }

    return parts;
  };

  const lineCount = rawText.split('\n').length;
  const charCount = rawText.length;
  const wordCount = rawText.split(/\s+/).filter((w) => w.length > 0).length;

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
              id="raw-text-search-input"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Search raw text... (Ctrl+F)"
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
            disabled={!searchQuery.trim()}
            style={{
              padding: '10px 24px',
              borderRadius: '6px',
              border: 'none',
              backgroundColor: !searchQuery.trim() ? '#cbd5e1' : '#3b82f6',
              color: 'white',
              fontSize: '14px',
              fontWeight: 500,
              cursor: !searchQuery.trim() ? 'not-allowed' : 'pointer',
            }}
          >
            Search
          </button>
        </div>

        {/* Search Options & Navigation */}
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
          
          {matches.length > 0 && (
            <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: '12px' }}>
              <span style={{ fontSize: '13px', color: '#64748b' }}>
                {currentMatchIndex + 1} of {matches.length} matches
              </span>
              <div style={{ display: 'flex', gap: '4px' }}>
                <button
                  onClick={() => scrollToMatch(currentMatchIndex - 1)}
                  disabled={currentMatchIndex === 0}
                  style={{
                    padding: '6px 12px',
                    borderRadius: '4px',
                    border: '1px solid #e2e8f0',
                    backgroundColor: 'white',
                    fontSize: '12px',
                    cursor: currentMatchIndex === 0 ? 'not-allowed' : 'pointer',
                    opacity: currentMatchIndex === 0 ? 0.5 : 1,
                  }}
                >
                  ↑ Previous
                </button>
                <button
                  onClick={() => scrollToMatch(currentMatchIndex + 1)}
                  disabled={currentMatchIndex === matches.length - 1}
                  style={{
                    padding: '6px 12px',
                    borderRadius: '4px',
                    border: '1px solid #e2e8f0',
                    backgroundColor: 'white',
                    fontSize: '12px',
                    cursor: currentMatchIndex === matches.length - 1 ? 'not-allowed' : 'pointer',
                    opacity: currentMatchIndex === matches.length - 1 ? 0.5 : 1,
                  }}
                >
                  Next ↓
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Document Stats */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, 1fr)',
          gap: '12px',
          marginBottom: '16px',
        }}
      >
        <div
          style={{
            backgroundColor: '#f0fdf4',
            padding: '12px',
            borderRadius: '6px',
            border: '1px solid #bbf7d0',
            textAlign: 'center',
          }}
        >
          <div style={{ fontSize: '20px', fontWeight: 700, color: '#166534' }}>{lineCount.toLocaleString()}</div>
          <div style={{ fontSize: '11px', color: '#15803d' }}>Lines</div>
        </div>
        <div
          style={{
            backgroundColor: '#eff6ff',
            padding: '12px',
            borderRadius: '6px',
            border: '1px solid #bfdbfe',
            textAlign: 'center',
          }}
        >
          <div style={{ fontSize: '20px', fontWeight: 700, color: '#1e40af' }}>{wordCount.toLocaleString()}</div>
          <div style={{ fontSize: '11px', color: '#1d4ed8' }}>Words</div>
        </div>
        <div
          style={{
            backgroundColor: '#fef3c7',
            padding: '12px',
            borderRadius: '6px',
            border: '1px solid #fde68a',
            textAlign: 'center',
          }}
        >
          <div style={{ fontSize: '20px', fontWeight: 700, color: '#92400e' }}>{charCount.toLocaleString()}</div>
          <div style={{ fontSize: '11px', color: '#b45309' }}>Characters</div>
        </div>
      </div>

      {/* Raw Text Content */}
      <div
        ref={contentRef}
        style={{
          flex: 1,
          overflow: 'auto',
          backgroundColor: '#1e293b',
          borderRadius: '8px',
          border: '1px solid #334155',
        }}
      >
        <div style={{ padding: '24px' }}>
          <div
            style={{
              marginBottom: '16px',
              paddingBottom: '16px',
              borderBottom: '1px solid #334155',
            }}
          >
            <div style={{ color: '#94a3b8', fontSize: '12px', marginBottom: '4px' }}>
              Raw Extracted Text
            </div>
            <div style={{ color: '#f1f5f9', fontSize: '14px', fontWeight: 500 }}>
              {documentName}
            </div>
          </div>

          <pre
            ref={textRef}
            style={{
              margin: 0,
              color: '#e2e8f0',
              fontSize: '13px',
              lineHeight: '1.6',
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
              whiteSpace: 'pre-wrap',
              wordWrap: 'break-word',
            }}
          >
            {matches.length > 0 ? renderHighlightedText() : rawText}
          </pre>
        </div>
      </div>
    </div>
  );
};

export default RawTextView;
