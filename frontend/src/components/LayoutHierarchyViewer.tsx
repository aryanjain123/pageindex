import React, { useState, useEffect } from 'react';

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
  reasoning: string;
  relevantNodes: string[];
  answer: string;
}

const DEMO_DOCUMENT = `
CSL Finance Limited Q2 FY24 Earnings Conference Call

Page 1 of 15

MANAGEMENT:
MR. ROHIT GUPTA - WHOLE TIME DIRECTOR
MS. SARAH JAIN - CHIEF FINANCIAL OFFICER

CHORUS CALL:
MR. VIKRAM SHARMA - INVESTOR RELATIONS

Good afternoon, everyone. Welcome to the CSL Finance Limited Q2 FY24 Earnings Conference Call. I'm Sayam Pokharna from Chorus Call. Before we proceed, I would like to remind you that this call may contain forward-looking statements. Actual results may differ materially from those projected.

Safe Harbor Statement

This presentation contains forward-looking statements within the meaning of applicable securities laws and regulations. These statements involve risks and uncertainties that could cause actual results to differ materially from those contemplated.

ROHIT GUPTA: Thank you, Sayam. Good afternoon, everyone. We are pleased to report another strong quarter. Our loan book has grown to 858 crores, with Q2 disbursements of 215 crores. We continue to see strong demand across our retail and MSME segments.

Key highlights:
- Loan book growth of 28% year-over-year
- Asset quality remains stable with GNPA at 2.1%
- Expanded our presence to 12 new locations

Looking ahead, we remain confident in achieving our target of 1000 crores loan book by FY24 end.

SARAH JAIN: Thank you, Rohit. Let me walk you through the financial performance. Revenue for Q2 grew 22% to 156 crores. Our margin expanded by 150 basis points to 68%. Operating leverage continues to improve.

We will now begin the question-and-answer session.

Dhwanil Desai: Thank you for the opportunity. My question is about the 1000 crore target. How confident are you in achieving this by FY24 end?

ROHIT GUPTA: Dhwanil, thanks for the question. We are tracking well towards our target. The pipeline is strong with 400 crores in approved applications. We expect disbursements to accelerate in H2.

Dhwanil Desai: That seems helpful. What about the competition from banks?

ROHIT GUPTA: Good question. Our differentiation is in customer service and faster turnaround times. We don't compete on rate primarily.

Sanjay Ladha: Thanks for taking my question. Can you elaborate on the wholesale segment performance?

ROHIT GUPTA: Sanjay, the wholesale segment contributed 35% of our disbursements this quarter. We see good opportunity in the supply chain financing space.

Sanjay Ladha: What about the Suvidha loans product? How is that performing?

ROHIT GUPTA: Suvidha has been our fastest growing product. It now represents 25% of our portfolio. Customer retention is excellent at 85%.

Priya Sharma: Thank you. What's the outlook for margin expansion?

SARAH JAIN: Priya, we expect margins to remain stable. We'll continue to focus on cost optimization.

Thank you everyone for joining us today. Have a great evening.

This concludes today's conference call. You may now disconnect.
`;

const SAMPLE_QUERIES: { question: string; reasoning: string; relevantNodes: string[]; answer: string }[] = [
  {
    question: "What did Sanjay Ladha ask about Suvidha loans?",
    reasoning: "Navigation: Root → Node 3 (Q&A Session) → Node 3.2 (Interaction - Sanjay Ladha). The parser identified this by detecting the turn-taking anchor 'Sanjay Ladha:' and extracting the specific Q&A exchange.",
    relevantNodes: ["Node 0", "Node 3", "Node 3.2"],
    answer: "Sanjay Ladha asked about the Suvidha loans product performance. Rohit Gupta responded that Suvidha has been their fastest growing product, representing 25% of their portfolio with excellent customer retention at 85%."
  },
  {
    question: "What is the loan book target for FY24?",
    reasoning: "Navigation: Root → Node 2 (Management Presentation). The parser detected Rohit Gupta's remarks section where he mentioned the 1000 crore target.",
    relevantNodes: ["Node 0", "Node 2"],
    answer: "The loan book target for FY24 is 1000 crores. Rohit Gupta mentioned they are confident in achieving this target with a pipeline of 400 crores in approved applications."
  },
  {
    question: "Who asked about competition from banks?",
    reasoning: "Navigation: Root → Node 3 ( → Node 3.1Q&A Session) (Interaction - Dhwanil Desai). The turn-taking anchor detected Dhwanil Desai's follow-up question about bank competition.",
    relevantNodes: ["Node 0", "Node 3", "Node 3.1"],
    answer: "Dhwanil Desai asked about competition from banks. Rohit Gupta responded that their differentiation is in customer service and faster turnaround times, and they don't compete on rate primarily."
  }
];

export const LayoutHierarchyViewer: React.FC = () => {
  const [parsedData, setParsedData] = useState<LayoutIndex | null>(null);
  const [selectedNode, setSelectedNode] = useState<LayoutNode | null>(null);
  const [activeQuery, setActiveQuery] = useState<QueryResult | null>(null);
  const [showReasoning, setShowReasoning] = useState(false);

  useEffect(() => {
    const parseDocument = async () => {
      try {
        const response = await fetch('/api/parse-layout', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: DEMO_DOCUMENT })
        });
        const data = await response.json();
        setParsedData(data);
      } catch {
        setParsedData(null);
      }
    };
    parseDocument();
  }, []);

  const renderNode = (node: LayoutNode, path: string, depth: number = 0) => {
    const isSelected = selectedNode?.id === node.id;
    const isRelevant = activeQuery?.relevantNodes.some(n => path.includes(n));

    return (
      <div key={node.id} style={{ marginLeft: depth * 20 }}>
        <div
          onClick={() => setSelectedNode(node)}
          style={{
            padding: '8px 12px',
            margin: '4px 0',
            borderRadius: '6px',
            cursor: 'pointer',
            backgroundColor: isSelected 
              ? '#4a90d9' 
              : isRelevant 
                ? '#d4edda' 
                : depth === 0 
                  ? '#f8f9fa' 
                  : 'transparent',
            color: isSelected ? 'white' : '#1a1a2e',
            border: isRelevant ? '2px solid #28a745' : '1px solid transparent',
            fontWeight: node.type === 'root' ? 600 : 400,
            fontSize: depth === 0 ? '14px' : '13px',
            transition: 'all 0.2s ease',
          }}
        >
          <span style={{ opacity: 0.6, marginRight: 8 }}>{path}</span>
          {node.type === 'interaction' && node.speaker && (
            <span style={{ 
              backgroundColor: isSelected ? '#357abd' : '#e9ecef',
              padding: '2px 8px',
              borderRadius: '4px',
              fontSize: '11px',
              marginLeft: 8
            }}>
              {node.speaker}
            </span>
          )}
          {node.type !== 'root' && (
            <span style={{ opacity: 0.5, marginLeft: 8, fontSize: '11px' }}>
              Page {node.pageNumber}
            </span>
          )}
        </div>
        {node.children.map((child, index) => 
          renderNode(child, `${path}.${index + 1}`, depth + 1)
        )}
      </div>
    );
  };

  const handleQuery = (query: typeof SAMPLE_QUERIES[0]) => {
    setActiveQuery(query);
    setShowReasoning(true);
  };

  if (!parsedData) {
    return <div style={{ padding: 40, textAlign: 'center' }}>Loading document hierarchy...</div>;
  }

  return (
    <div style={{ fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif' }}>
      <div style={{ 
        maxWidth: 1400, 
        margin: '0 auto', 
        padding: 24,
        display: 'grid',
        gridTemplateColumns: '1fr 1fr',
        gap: 24
      }}>
        <div>
          <div style={{ 
            backgroundColor: 'white', 
            borderRadius: 12, 
            padding: 24,
            boxShadow: '0 2px 8px rgba(0,0,0,0.08)'
          }}>
            <h2 style={{ margin: '0 0 16px 0', fontSize: 20, color: '#1a1a2e' }}>
              📄 Document Hierarchy Tree
            </h2>
            <p style={{ color: '#6c757d', fontSize: 14, marginBottom: 16 }}>
              {parsedData.documentTitle}
            </p>
            
            <div style={{ marginBottom: 24 }}>
              <h4 style={{ fontSize: 13, color: '#6c757d', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                Detected Anchors
              </h4>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ 
                  backgroundColor: parsedData.anchors.root.found ? '#d4edda' : '#f8d7da',
                  color: parsedData.anchors.root.found ? '#155724' : '#721c24',
                  padding: '4px 12px',
                  borderRadius: 16,
                  fontSize: 12
                }}>
                  ✓ Root Anchor
                </span>
                <span style={{ 
                  backgroundColor: parsedData.anchors.roster.found ? '#d4edda' : '#f8d7da',
                  color: parsedData.anchors.roster.found ? '#155724' : '#721c24',
                  padding: '4px 12px',
                  borderRadius: 16,
                  fontSize: 12
                }}>
                  ✓ Roster Anchor
                </span>
                <span style={{ 
                  backgroundColor: parsedData.anchors.phaseShift.found ? '#d4edda' : '#f8d7da',
                  color: parsedData.anchors.phaseShift.found ? '#155724' : '#721c24',
                  padding: '4px 12px',
                  borderRadius: 16,
                  fontSize: 12
                }}>
                  ✓ Phase-Shift
                </span>
                <span style={{ 
                  backgroundColor: parsedData.anchors.turnTaking.found ? '#d4edda' : '#f8d7da',
                  color: parsedData.anchors.turnTaking.found ? '#155724' : '#721c24',
                  padding: '4px 12px',
                  borderRadius: 16,
                  fontSize: 12
                }}>
                  ✓ {parsedData.anchors.turnTaking.count} Turn-Taking
                </span>
              </div>
            </div>

            <div style={{ maxHeight: 500, overflow: 'auto' }}>
              {parsedData.nodes.map((node, index) => renderNode(node, `Node ${index}`))}
            </div>
          </div>
        </div>

        <div>
          <div style={{ 
            backgroundColor: 'white', 
            borderRadius: 12, 
            padding: 24,
            boxShadow: '0 2px 8px rgba(0,0,0,0.08)',
            marginBottom: 24
          }}>
            <h2 style={{ margin: '0 0 16px 0', fontSize: 20, color: '#1a1a2e' }}>
              🔍 Model Reasoning Demo
            </h2>
            <p style={{ color: '#6c757d', fontSize: 14 }}>
              Click a query to see how the model navigates the hierarchy
            </p>
            
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {SAMPLE_QUERIES.map((q, i) => (
                <button
                  key={i}
                  onClick={() => handleQuery(q)}
                  style={{
                    padding: '16px',
                    borderRadius: 8,
                    border: activeQuery?.question === q.question ? '2px solid #4a90d9' : '1px solid #e1e4e8',
                    backgroundColor: activeQuery?.question === q.question ? '#f0f7ff' : 'white',
                    cursor: 'pointer',
                    textAlign: 'left',
                    fontSize: 14,
                    color: '#1a1a2e',
                    transition: 'all 0.2s ease'
                  }}
                >
                  <div style={{ fontWeight: 500 }}>{q.question}</div>
                  <div style={{ fontSize: 12, color: '#6c757d', marginTop: 4 }}>
                    Navigates: {q.relevantNodes.join(' → ')}
                  </div>
                </button>
              ))}
            </div>
          </div>

          {activeQuery && (
            <div style={{ 
              backgroundColor: 'white', 
              borderRadius: 12, 
              padding: 24,
              boxShadow: '0 2px 8px rgba(0,0,0,0.08)'
            }}>
              <h3 style={{ margin: '0 0 16px 0', fontSize: 18, color: '#1a1a2e' }}>
                🧠 Reasoning Path
              </h3>
              
              <div style={{ marginBottom: 20 }}>
                <div style={{ 
                  backgroundColor: '#fff3cd', 
                  padding: 12, 
                  borderRadius: 8,
                  borderLeft: '4px solid #ffc107'
                }}>
                  <div style={{ fontWeight: 600, fontSize: 13, color: '#856404', marginBottom: 8 }}>
                    Model Navigation Reasoning:
                  </div>
                  <div style={{ fontSize: 13, color: '#856404' }}>
                    {activeQuery.reasoning}
                  </div>
                </div>
              </div>

              <div>
                <div style={{ fontWeight: 600, fontSize: 14, color: '#1a1a2e', marginBottom: 8 }}>
                  Extracted Answer:
                </div>
                <div style={{ 
                  backgroundColor: '#f8f9fa', 
                  padding: 16, 
                  borderRadius: 8,
                  fontSize: 14,
                  color: '#374151',
                  lineHeight: 1.6
                }}>
                  {activeQuery.answer}
                </div>
              </div>

              <div style={{ marginTop: 16, padding: 12, backgroundColor: '#e9ecef', borderRadius: 8 }}>
                <div style={{ fontSize: 12, color: '#6c757d' }}>
                  <strong>Search Space Reduced:</strong> Instead of embedding the entire document (~2000 tokens), 
                  the model only processes <strong>Node 3.2</strong> (~50 tokens) - a <strong>40x reduction</strong> in context.
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default LayoutHierarchyViewer;
