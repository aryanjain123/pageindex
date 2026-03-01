import { LayoutAwareParser } from '../parser/layoutAwareParser';

const SAMPLE_EARNINGS_CALL = `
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

describe('LayoutAwareParser', () => {
  let parser: LayoutAwareParser;

  beforeEach(() => {
    parser = new LayoutAwareParser();
  });

  test('should detect root anchor (document title)', () => {
    const result = parser.parse(SAMPLE_EARNINGS_CALL);

    expect(result.anchors.root.found).toBe(true);
    expect(result.anchors.root.value).toContain('CSL Finance');
    expect(result.anchors.root.value).toContain('Q2 FY24');
  });

  test('should detect roster anchor (management speakers)', () => {
    const result = parser.parse(SAMPLE_EARNINGS_CALL);

    expect(result.anchors.roster.found).toBe(true);
    expect(result.anchors.roster.speakers.length).toBeGreaterThan(0);
  });

  test('should detect phase-shift anchor (Q&A start)', () => {
    const result = parser.parse(SAMPLE_EARNINGS_CALL);

    expect(result.anchors.phaseShift.found).toBe(true);
    expect(result.anchors.phaseShift.trigger).toMatch(/question|Q&A|begin/i);
  });

  test('should detect turn-taking anchors (speaker changes)', () => {
    const result = parser.parse(SAMPLE_EARNINGS_CALL);

    expect(result.anchors.turnTaking.found).toBe(true);
    expect(result.anchors.turnTaking.count).toBeGreaterThan(0);
  });

  test('should create hierarchical tree structure', () => {
    const result = parser.parse(SAMPLE_EARNINGS_CALL);

    expect(result.nodes.length).toBeGreaterThan(0);
    expect(result.nodes[0].type).toBe('root');
    expect(result.nodes[0].children.length).toBeGreaterThan(0);
  });

  test('should have Introduction & Disclaimers section', () => {
    const result = parser.parse(SAMPLE_EARNINGS_CALL);
    const rootNode = result.nodes[0];

    const introNode = rootNode.children.find(c => c.title.includes('Introduction'));
    expect(introNode).toBeDefined();
    expect(introNode?.type).toBe('section');
  });

  test('should have Management Presentation section', () => {
    const result = parser.parse(SAMPLE_EARNINGS_CALL);
    const rootNode = result.nodes[0];

    const managementNode = rootNode.children.find(c => c.title.includes('Management'));
    expect(managementNode).toBeDefined();
    expect(managementNode?.type).toBe('section');
  });

  test('should have Q&A Session section', () => {
    const result = parser.parse(SAMPLE_EARNINGS_CALL);
    const rootNode = result.nodes[0];

    const qaNode = rootNode.children.find(c => c.title.includes('Q&A'));
    expect(qaNode).toBeDefined();
    expect(qaNode?.type).toBe('section');
  });

  test('should have Q&A interactions with speakers', () => {
    const result = parser.parse(SAMPLE_EARNINGS_CALL);
    const rootNode = result.nodes[0];

    const qaNode = rootNode.children.find(c => c.title.includes('Q&A'));
    expect(qaNode?.children.length).toBeGreaterThan(0);

    const firstInteraction = qaNode?.children[0];
    expect(firstInteraction?.type).toBe('interaction');
    expect(firstInteraction?.speaker).toBeDefined();
  });

  test('should have Closing Remarks section', () => {
    const result = parser.parse(SAMPLE_EARNINGS_CALL);
    const rootNode = result.nodes[0];

    const closingNode = rootNode.children.find(c => c.title.includes('Closing'));
    expect(closingNode).toBeDefined();
  });

  test('should remove layout noise (page numbers)', () => {
    const result = parser.parse(SAMPLE_EARNINGS_CALL);
    const rootNode = result.nodes[0];

    const content = rootNode.children.map(c => c.content).join(' ');
    expect(content).not.toContain('Page 1 of 15');
  });

  test('should find node by speaker name', () => {
    const result = parser.parse(SAMPLE_EARNINGS_CALL);

    const dhwanilNode = parser.findNodeBySpeaker(result.nodes, 'Dhwanil');
    expect(dhwanilNode).toBeDefined();
    expect(dhwanilNode?.speaker).toContain('Dhwanil');
  });

  test('should find node by title', () => {
    const result = parser.parse(SAMPLE_EARNINGS_CALL);

    const managementNode = parser.findNodeByTitle(result.nodes, 'Management');
    expect(managementNode).toBeDefined();
    expect(managementNode?.title).toContain('Management');
  });

  test('should correctly count total nodes', () => {
    const result = parser.parse(SAMPLE_EARNINGS_CALL);

    expect(result.totalNodes).toBeGreaterThan(result.nodes.length);
  });

  test('should set document title from root anchor', () => {
    const result = parser.parse(SAMPLE_EARNINGS_CALL);

    expect(result.documentTitle).toContain('CSL Finance');
    expect(result.documentTitle).toContain('Q2 FY24');
  });
});
