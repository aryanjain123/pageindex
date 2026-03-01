import { v4 as uuidv4 } from 'uuid';

export interface CallPage {
  id: string;
  pageNumber: number;
  sectionName: string | null;
  speakerName: string | null;
  content: string;
  startTimeSeconds: number | null;
  wordCount: number;
}

export interface EarningsCall {
  id: string;
  companyTicker: string;
  quarter: string;
  date: Date;
  title?: string;
}

export interface TranscriptIndex {
  call: EarningsCall;
  pages: CallPage[];
  sections: SectionIndex[];
}

export interface SectionIndex {
  name: string;
  pageNumber: number;
  speakerName: string | null;
}

const SECTION_PATTERNS = [
  { name: 'Safe Harbor', pattern: /safe\s+harbor|forward[- ]?looking\s+statements?/i },
  { name: 'Introduction', pattern: /^(?:introduction|opening\s+remarks?)\s*[:\-]?\s*/im },
  { name: 'CEO Remarks', pattern: /CEO[:\s]+remarks?|CEO.*statement|CHIEF\s+EXECUTIVE\s+OFFICER/im },
  { name: 'CFO Remarks', pattern: /CFO[:\s]+remarks?|CFO.*statement|CHIEF\s+FINANCIAL\s+OFFICER/im },
  { name: 'Financial Overview', pattern: /financial\s+overview/im },
  { name: 'Prepared Remarks', pattern: /prepared\s+remarks/im },
  { name: 'Q&A Session', pattern: /Q\s*&\s*A|questions?\s+and\s+answers?|question\s+and\s+answer\s+session/im },
  { name: 'Closing Remarks', pattern: /closing\s+remarks|concluding\s+remarks/im },
];

const SPEAKER_PATTERN = /^([A-Z][A-Z\s\.]+(?:(?:\s+(?:CEO|CFO|President|Analyst|Operator|Vice\s+President))?))\s*[:\-]\s*/;
const TIMESTAMP_PATTERN = /\((\d{1,2}:\d{2}(?::\d{2})?)\)/;

export class TranscriptParser {
  private wordsPerPage: number;

  constructor(wordsPerPage: number = 500) {
    this.wordsPerPage = wordsPerPage;
  }

  parse(transcript: string, callInfo: Partial<EarningsCall>): TranscriptIndex {
    const call: EarningsCall = {
      id: callInfo.id || uuidv4(),
      companyTicker: callInfo.companyTicker || '',
      quarter: callInfo.quarter || '',
      date: callInfo.date || new Date(),
      title: callInfo.title,
    };

    const pages = this.chunkTranscript(transcript);
    const sections = this.extractSections(pages);

    return { call, pages, sections };
  }

  private chunkTranscript(transcript: string): CallPage[] {
    const paragraphs = transcript.split(/\n\n+/).filter(p => p.trim());
    const pages: CallPage[] = [];
    let currentPageContent: string[] = [];
    let currentWordCount = 0;
    let pageNumber = 1;

    for (const paragraph of paragraphs) {
      const words = paragraph.split(/\s+/).length;
      const speakerMatch = paragraph.match(SPEAKER_PATTERN);

      if (currentWordCount + words > this.wordsPerPage && currentPageContent.length > 0) {
        pages.push(this.createPage(pageNumber, currentPageContent.join('\n\n')));
        pageNumber++;
        currentPageContent = [];
        currentWordCount = 0;
      }

      currentPageContent.push(paragraph);
      currentWordCount += words;
    }

    if (currentPageContent.length > 0) {
      pages.push(this.createPage(pageNumber, currentPageContent.join('\n\n')));
    }

    return pages;
  }

  private createPage(pageNumber: number, content: string): CallPage {
    const speakerMatch = content.match(SPEAKER_PATTERN);
    const timestampMatch = content.match(TIMESTAMP_PATTERN);
    const words = content.split(/\s+/).filter(w => w.length > 0);

    return {
      id: uuidv4(),
      pageNumber,
      sectionName: null,
      speakerName: speakerMatch ? speakerMatch[1].trim() : null,
      content: content.trim(),
      startTimeSeconds: timestampMatch ? this.parseTimestamp(timestampMatch[1]) : null,
      wordCount: words.length,
    };
  }

  private extractSections(pages: CallPage[]): SectionIndex[] {
    const sections: SectionIndex[] = [];
    const paragraphs = pages.map(p => p.content).join('\n\n');

    for (const section of SECTION_PATTERNS) {
      const match = paragraphs.match(section.pattern);
      if (match) {
        const matchPos = match.index || 0;
        const pageWithSection = pages.find(page => {
          const pageStart = paragraphs.indexOf(page.content);
          return pageStart <= matchPos && matchPos < pageStart + page.content.length;
        });
        
        if (pageWithSection && !sections.find(s => s.name === section.name)) {
          sections.push({
            name: section.name,
            pageNumber: pageWithSection.pageNumber,
            speakerName: pageWithSection.speakerName,
          });
          pageWithSection.sectionName = section.name;
        }
      }
    }

    return sections;
  }

  private parseTimestamp(timestamp: string): number {
    const parts = timestamp.split(':').map(Number);
    if (parts.length === 2) {
      return parts[0] * 60 + parts[1];
    } else if (parts.length === 3) {
      return parts[0] * 3600 + parts[1] * 60 + parts[2];
    }
    return 0;
  }

  getSectionPageNumbers(pages: CallPage[]): Map<string, number> {
    const sectionMap = new Map<string, number>();

    for (const page of pages) {
      if (page.sectionName && !sectionMap.has(page.sectionName)) {
        sectionMap.set(page.sectionName, page.pageNumber);
      }
    }

    return sectionMap;
  }
}

export function detectSpeaker(text: string): string | null {
  const match = text.match(SPEAKER_PATTERN);
  return match ? match[1].trim() : null;
}

export function extractTimestamp(text: string): number | null {
  const match = text.match(TIMESTAMP_PATTERN);
  if (!match) return null;

  const parser = new TranscriptParser();
  return parser['parseTimestamp'](match[1]);
}
