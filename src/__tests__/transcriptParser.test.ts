import { TranscriptParser } from '../parser/transcriptParser';

const SAMPLE_TRANSCRIPT = `
Safe Harbor Statement

OPERATOR: Good afternoon. My name is Sarah, and I will be your conference operator today. At this time, I would like to welcome everyone to the Q3 2025 Earnings Call for TechCorp Inc. All lines have been placed in mute to prevent any background noise. After the speakers' remarks, there will be an opportunity to ask questions.

INTRODUCTION

Welcome to TechCorp's Third Quarter 2025 Earnings Conference Call. I'm John Smith, VP of Investor Relations, and with me today are our CEO, Jane Williams, and CFO, Michael Chen.

CEO REMARKS

JANE WILLiams: Thank you, John. Good afternoon, everyone. We're thrilled to report another strong quarter. Our revenue grew 15% year-over-year, reaching $2.3 billion. We saw particular strength in our cloud segment, which grew 28% compared to last year.

Key highlights this quarter:
- Launched our new AI-powered analytics platform
- Expanded into three new international markets
- Achieved 99.99% uptime for enterprise customers

Looking ahead, we expect continued momentum in Q4 and are raising our full-year guidance.

CFO REMARKS

MICHAEL CHEN: Thank you, Jane. Let me walk you through the financial details. Our gross margin improved to 68%, up 200 basis points from Q3 last year. Operating income was $450 million, representing a 22% margin.

Free cash flow was $380 million, giving us significant flexibility for strategic investments. Our balance sheet remains strong with $2.8 billion in cash and equivalents.

Financial Overview

Revenue by segment:
- Cloud Services: $920 million (40% of total)
- Software Licenses: $680 million (30%)
- Professional Services: $420 million (18%)
- Hardware: $280 million (12%)

We continue to expect full-year revenue growth of 12-14%.

Q&A SESSION

OPERATOR: Thank you. We will now begin the question-and-answer session. Our first question comes from Mark Thompson with Goldman Sachs.

MARK THOMPSON: Thanks for taking my question. Jane, can you talk about the competitive dynamics in the cloud market? How are you seeing pricing pressure?

JANE WILLIAMS: Mark, great question. We're seeing strong demand despite increased competition. Our differentiation comes from enterprise-grade security and compliance. We're not competing on price - we're competing on value and reliability.

MARK THOMPSON: That's helpful. And Michael, can you update us on the share repurchase program?

MICHAEL CHEN: Mark, we repurchased $150 million of shares in Q3. We have $850 million remaining under our authorization and expect to continue opportunistic buys.

OPERATOR: Our next question comes from Lisa Park with Morgan Stanley.

LISA PARK: Hi, thanks for taking my question. I wanted to ask about the AI platform you launched. What's the early customer feedback been like?

JANE WILLIAMS: Lisa, the response has been outstanding. We've already signed 45 enterprise customers in the first month. Average contract value is $180,000 annually. We're seeing interest across financial services, healthcare, and retail verticals.

LISA PARK: That's impressive. What's your expectation for that segment next year?

JANE WILLIAMS: We expect AI services to contribute $150-200 million in revenue next year. It's still early, but the trajectory is very promising.

OPERATOR: We have time for one more question. Our final question comes from David Lee with JP Morgan.

DAVID LEE: Thanks for squeezing me in. Michael, can you talk about the margin outlook? Should we expect further expansion?

MICHAEL CHEN: David, we expect gross margins to remain in the 67-69% range. Operating margins should expand modestly as we scale the AI platform. We're investing heavily in R&D, which will pressure margins slightly in the near term, but these investments should pay off in 2026 and beyond.

CLOSING REMARKS

JANE WILLIAMS: Thank you all for joining us today. We're excited about our trajectory and look forward to updating you on our progress. Have a great evening.

OPERATOR: This concludes today's conference call. You may now disconnect.
`;

describe('TranscriptParser', () => {
  let parser: TranscriptParser;

  beforeEach(() => {
    parser = new TranscriptParser(200);
  });

  test('should parse transcript and create pages', () => {
    const result = parser.parse(SAMPLE_TRANSCRIPT, {
      companyTicker: 'TCCP',
      quarter: 'Q3 2025',
      date: new Date('2025-10-15'),
    });

    expect(result.call.companyTicker).toBe('TCCP');
    expect(result.call.quarter).toBe('Q3 2025');
    expect(result.pages.length).toBeGreaterThan(0);
    expect(result.pages[0].pageNumber).toBe(1);
  });

  test('should detect Safe Harbor section', () => {
    const result = parser.parse(SAMPLE_TRANSCRIPT, {
      companyTicker: 'TCCP',
      quarter: 'Q3 2025',
      date: new Date('2025-10-15'),
    });

    const safeHarborPage = result.pages.find(p => 
      p.content.toLowerCase().includes('safe harbor')
    );
    expect(safeHarborPage).toBeDefined();
  });

  test('should detect Q&A section', () => {
    const result = parser.parse(SAMPLE_TRANSCRIPT, {
      companyTicker: 'TCCP',
      quarter: 'Q3 2025',
      date: new Date('2025-10-15'),
    });

    const qaSection = result.sections.find(s => s.name === 'Q&A Session');
    expect(qaSection).toBeDefined();
    expect(qaSection?.pageNumber).toBeGreaterThan(1);
  });

  test('should detect CEO and CFO speakers', () => {
    const result = parser.parse(SAMPLE_TRANSCRIPT, {
      companyTicker: 'TCCP',
      quarter: 'Q3 2025',
      date: new Date('2025-10-15'),
    });

    const ceoPage = result.pages.find(p => 
      p.speakerName?.includes('CEO') || p.content.includes('JANE WILLIAMS')
    );
    const cfoPage = result.pages.find(p => 
      p.speakerName?.includes('CFO') || p.content.includes('MICHAEL CHEN')
    );

    expect(ceoPage).toBeDefined();
    expect(cfoPage).toBeDefined();
  });

  test('should create section index with page numbers', () => {
    const result = parser.parse(SAMPLE_TRANSCRIPT, {
      companyTicker: 'TCCP',
      quarter: 'Q3 2025',
      date: new Date('2025-10-15'),
    });

    expect(result.sections.length).toBeGreaterThan(0);
    
    const sectionNames = result.sections.map(s => s.name);
    expect(sectionNames).toContain('Safe Harbor');
    expect(sectionNames).toContain('CEO Remarks');
    expect(sectionNames).toContain('CFO Remarks');
    expect(sectionNames).toContain('Q&A Session');

    result.sections.forEach(section => {
      expect(section.pageNumber).toBeGreaterThan(0);
    });
  });

  test('should assign unique IDs to pages', () => {
    const result = parser.parse(SAMPLE_TRANSCRIPT, {
      companyTicker: 'TCCP',
      quarter: 'Q3 2025',
      date: new Date('2025-10-15'),
    });

    const ids = result.pages.map(p => p.id);
    const uniqueIds = new Set(ids);
    expect(uniqueIds.size).toBe(result.pages.length);
  });

  test('should count words correctly', () => {
    const result = parser.parse(SAMPLE_TRANSCRIPT, {
      companyTicker: 'TCCP',
      quarter: 'Q3 2025',
      date: new Date('2025-10-15'),
    });

    result.pages.forEach(page => {
      expect(page.wordCount).toBeGreaterThan(0);
      expect(page.wordCount).toBeLessThanOrEqual(250);
    });
  });

  test('should handle different chunk sizes', () => {
    const smallChunkParser = new TranscriptParser(100);
    const largeChunkParser = new TranscriptParser(500);

    const smallResult = smallChunkParser.parse(SAMPLE_TRANSCRIPT, {
      companyTicker: 'TCCP',
      quarter: 'Q3 2025',
      date: new Date('2025-10-15'),
    });

    const largeResult = largeChunkParser.parse(SAMPLE_TRANSCRIPT, {
      companyTicker: 'TCCP',
      quarter: 'Q3 2025',
      date: new Date('2025-10-15'),
    });

    expect(smallResult.pages.length).toBeGreaterThan(largeResult.pages.length);
  });
});
