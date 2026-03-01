import React, { useState, useEffect, useRef, useCallback } from 'react';

interface Section {
  name: string;
  pageNumber: number;
  speakerName: string | null;
}

interface CallInfo {
  id: string;
  companyTicker: string;
  quarter: string;
  date: string;
  title?: string;
}

interface Page {
  id: string;
  pageNumber: number;
  sectionName: string | null;
  speakerName: string | null;
  content: string;
  startTimeSeconds: number | null;
}

interface EarningsCallViewerProps {
  callId: string;
  apiBaseUrl?: string;
}

export const EarningsCallViewer: React.FC<EarningsCallViewerProps> = ({ 
  callId,
  apiBaseUrl = '/api'
}) => {
  const [call, setCall] = useState<CallInfo | null>(null);
  const [sections, setSections] = useState<Section[]>([]);
  const [currentPage, setCurrentPage] = useState<Page | null>(null);
  const [pageNumber, setPageNumber] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [loading, setLoading] = useState(true);
  const [activeSection, setActiveSection] = useState<string | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const pageRefs = useRef<Map<number, HTMLDivElement>>(new Map());

  useEffect(() => {
    const fetchIndex = async () => {
      try {
        const response = await fetch(`${apiBaseUrl}/calls/${callId}/index`);
        if (!response.ok) throw new Error('Failed to fetch index');
        const data = await response.json();
        setCall(data.call);
        setSections(data.sections);
        setTotalPages(data.totalPages);
      } catch (error) {
        console.error('Error fetching index:', error);
      }
    };
    fetchIndex();
  }, [callId, apiBaseUrl]);

  useEffect(() => {
    const fetchPage = async () => {
      setLoading(true);
      try {
        const response = await fetch(`${apiBaseUrl}/calls/${callId}?page=${pageNumber}`);
        if (!response.ok) throw new Error('Failed to fetch page');
        const data = await response.json();
        setCurrentPage(data.page);
      } catch (error) {
        console.error('Error fetching page:', error);
      } finally {
        setLoading(false);
      }
    };
    fetchPage();
  }, [callId, pageNumber, apiBaseUrl]);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const pageNum = parseInt(entry.target.getAttribute('data-page') || '0', 10);
            setCurrentPage(pageNum);
            setPageNumber(pageNum);
            
            const section = sections.find(s => s.pageNumber === pageNum);
            if (section) {
              setActiveSection(section.name);
            }
          }
        });
      },
      { threshold: 0.5 }
    );

    pageRefs.current.forEach((el) => observer.observe(el));

    return () => observer.disconnect();
  }, [sections]);

  const handleSectionClick = useCallback((pageNum: number) => {
    setPageNumber(pageNum);
    const element = pageRefs.current.get(pageNum);
    element?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  const goToPage = useCallback((page: number) => {
    if (page >= 1 && page <= totalPages) {
      setPageNumber(page);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [totalPages]);

  if (!call) {
    return <div className="loading">Loading...</div>;
  }

  return (
    <div className="earnings-call-container">
      <aside className="sidebar-index">
        <div className="sidebar-header">
          <h3>{call.companyTicker} - {call.quarter}</h3>
          <p className="call-date">{new Date(call.date).toLocaleDateString()}</p>
        </div>
        
        <nav className="index-nav">
          <h4>Index</h4>
          <ul className="section-list">
            {sections.map((section) => (
              <li key={section.name}>
                <button
                  className={`section-link ${activeSection === section.name ? 'active' : ''}`}
                  onClick={() => handleSectionClick(section.pageNumber)}
                >
                  <span className="section-name">{section.name}</span>
                  <span className="page-num">Page {section.pageNumber}</span>
                </button>
              </li>
            ))}
          </ul>
        </nav>

        <div className="pagination-controls">
          <button 
            onClick={() => goToPage(pageNumber - 1)}
            disabled={pageNumber <= 1}
          >
            ← Previous
          </button>
          <span className="page-indicator">
            {pageNumber} / {totalPages}
          </span>
          <button 
            onClick={() => goToPage(pageNumber + 1)}
            disabled={pageNumber >= totalPages}
          >
            Next →
          </button>
        </div>
      </aside>

      <main className="transcript-content" ref={contentRef}>
        {loading ? (
          <div className="loading">Loading page...</div>
        ) : currentPage ? (
          <div 
            ref={(el) => {
              if (el) pageRefs.current.set(currentPage.pageNumber, el);
            }}
            data-page={currentPage.pageNumber}
            id={`page-${currentPage.pageNumber}`}
            className="page"
          >
            {currentPage.sectionName && (
              <div className="section-header">
                <h2>{currentPage.sectionName}</h2>
              </div>
            )}
            {currentPage.speakerName && (
              <div className="speaker-label">
                {currentPage.speakerName}
                {currentPage.startTimeSeconds && (
                  <span className="timestamp">
                    ({formatTime(currentPage.startTimeSeconds)})
                  </span>
                )}
              </div>
            )}
            <div className="page-content">
              {currentPage.content.split('\n').map((line, i) => (
                <p key={i}>{line}</p>
              ))}
            </div>
          </div>
        ) : (
          <div>No content</div>
        )}
      </main>
    </div>
  );
};

function formatTime(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export default EarningsCallViewer;
