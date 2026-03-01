import { v4 as uuidv4 } from 'uuid';

export interface LayoutNode {
  id: string;
  type: 'root' | 'section' | 'subsection' | 'interaction' | 'content';
  title: string;
  pageNumber: number;
  content: string;
  children: LayoutNode[];
  speaker?: string;
  metadata?: Record<string, unknown>;
}

export interface LayoutIndex {
  documentTitle: string;
  totalNodes: number;
  nodes: LayoutNode[];
  anchors: Anchors;
}

export interface Anchors {
  root: { found: boolean; value?: string; page?: number };
  roster: { found: boolean; speakers: string[] };
  phaseShift: { found: boolean; page?: number; trigger?: string };
  turnTaking: { found: boolean; count: number };
}

export class LayoutAwareParser {
  // ─── Root anchor patterns ─────────────────────────────
  private readonly ROOT_ANCHOR_PATTERNS = [
    /^(.+?(?:Q[1-4]\s*FY\s*\d+|FY\s*\d+).*?(?:Earnings\s*(?:Call|Conference|Transcript)))/im,
    /^(.+?(?:Earnings\s*(?:Call|Conference|Transcript)).*?(?:Q[1-4]\s*FY\s*\d+|FY\s*\d+))/im,
    /(?:Subject|Sub)\s*:\s*(.+?(?:Earnings|Transcript|Conference).+?)$/im,
    /(?:Transcript\s+of\s+)?(.+?(?:Earnings|Conference)\s+(?:Call|Conference).+?)$/im,
    /^(.+?(?:Concall|Con\s*Call|Conference\s*Call).+?)$/im,
    /^(.+?(?:Results?\s*(?:Call|Conference|Presentation)).+?)$/im,
  ];

  // ─── Roster anchor patterns ───────────────────────────
  private readonly ROSTER_ANCHOR_PATTERNS = [
    /^MANAGEMENT\s*:\s*$/im,
    /^CHORUS\s+CALL\s*:\s*$/im,
    /^SPEAKERS\s*:\s*$/im,
    /^(?:KEY\s+)?PARTICIPANTS?\s*:\s*$/im,
    /^ANALYST[S]?\s*:\s*$/im,
    /^MANAGEMENT\s+(?:TEAM|PARTICIPANTS?)\s*:\s*$/im,
    /^CORPORATE\s+PARTICIPANTS?\s*:\s*$/im,
    /^CONFERENCE\s+CALL\s+PARTICIPANTS?\s*:\s*$/im,
  ];

  private readonly ROSTER_ENTRY_PATTERN = /^([A-Z][A-Z\s\.]+(?:\s*[-–]\s*.+)?)\s*$/m;

  // ─── Phase-shift patterns (Q&A transition) ────────────
  private readonly PHASE_SHIFT_PATTERNS = [
    /we\s+(?:will\s+)?now\s+begin\s+(?:the\s+)?question[\s-]?(?:and|&)\s+answer\s+session/i,
    /we\s+(?:will\s+)?now\s+begin\s+(?:the\s+)?Q\s*&\s*A\s+session/i,
    /with\s+this[,]?\s*we\s+(?:are\s+)?now\s+open\s+to\s+questions/i,
    /let\s+us\s+(?:now\s+)?begin\s+(?:the\s+)?Q\s*&\s*A/i,
    /we\s+will\s+(?:now\s+)?commence\s+(?:the\s+)?Q\s*&\s*A/i,
    /question[\s-]?(?:and|&)\s+answer\s+session\s+begins?/i,
    /now\s+(?:begin|commence)\s+(?:the\s+)?(?:question|Q\s*&\s*A)/i,
    /(?:please|we(?:'?re)?)\s+(?:now\s+)?(?:open|ready)\s+for\s+questions/i,
    // ── NEW broader patterns ──
    /open\s+(?:the\s+)?floor\s+(?:for\s+)?questions/i,
    /invite\s+(?:you\s+)?(?:for\s+)?questions/i,
    /(?:first|next)\s+question\s+(?:is\s+)?(?:from|comes?\s+from)/i,
    /(?:we\s+)?(?:can\s+)?(?:now\s+)?take\s+(?:the\s+)?(?:first|some)\s+questions/i,
    /(?:I|we)\s+(?:would\s+)?(?:now\s+)?(?:like\s+to\s+)?(?:invite|request)\s+(?:questions|queries)/i,
    /(?:now|shall)\s+(?:we\s+)?(?:move|proceed)\s+(?:to|into)\s+(?:the\s+)?(?:Q\s*&?\s*A|question)/i,
    /participants?\s+(?:may\s+)?(?:now\s+)?(?:ask|raise)\s+(?:their\s+)?questions/i,
    /hand\s+(?:it\s+)?over\s+(?:to\s+)?(?:the\s+)?(?:moderator|operator)\s+for\s+(?:the\s+)?Q\s*&?\s*A/i,
    /over\s+to\s+(?:the\s+)?(?:moderator|operator)\s+for\s+questions/i,
    /question[\s-]?(?:and|&)[\s-]?answer/i,
    /Q\s*&\s*A\s+(?:session|round|segment)/i,
  ];

  // ─── Speaker patterns ─────────────────────────────────
  // Match "FirstName LastName:" at start of line (broader than before)
  private readonly SPEAKER_PATTERN = /^([A-Z][A-Za-z]+(?:\s+[A-Z][A-Za-z]+){0,4}):\s*/m;
  // Also match "MR. FIRSTNAME LASTNAME" or "MR FIRSTNAME"
  private readonly FORMAL_SPEAKER_PATTERN = /^(?:MR\.?|MS\.?|MRS\.?|DR\.?|SHRI|SMT\.?)\s+([A-Z][A-Za-z]+(?:\s+[A-Z][A-Za-z]+){0,3})[\s:–-]/im;

  // ─── Closing patterns ─────────────────────────────────
  private readonly CLOSING_PATTERNS = [
    /thank\s+you\s+(?:for|everyone|all|ladies|gentlemen)/i,
    /that\s+concludes/i,
    /you\s+may\s+now\s+disconnect/i,
    /have\s+a\s+(?:great|good|nice|wonderful)\s+(?:day|evening|night|weekend)/i,
    /this\s+call\s+(?:is\s+)?(?:now\s+)?(?:concluded|over|ended)/i,
    /(?:conference|call)\s+(?:is\s+)?(?:now\s+)?(?:concluded|over|ended)/i,
    /on\s+behalf\s+of.*?(?:concludes?|ends?)\s+(?:this|the)\s+(?:call|conference)/i,
  ];

  // ─── Section heading patterns (for documents with clear headings) ──
  private readonly SECTION_HEADING_PATTERNS = [
    { name: 'Safe Harbor Statement', pattern: /^(?:safe\s+harbor|forward[- ]?looking\s+statements?)\s*$/im },
    { name: 'Financial Highlights', pattern: /^(?:financial\s+highlights?|key\s+financials?)\s*[:\-]?\s*$/im },
    { name: 'Operational Review', pattern: /^(?:operational?\s+(?:review|highlights?|performance))\s*[:\-]?\s*$/im },
    { name: 'Business Overview', pattern: /^(?:business\s+(?:overview|update|review))\s*[:\-]?\s*$/im },
    { name: 'Strategic Initiatives', pattern: /^(?:strategic?\s+(?:initiatives?|update|outlook))\s*[:\-]?\s*$/im },
    { name: 'Guidance & Outlook', pattern: /^(?:(?:guidance|outlook)\s*(?:&\s*(?:guidance|outlook))?)\s*[:\-]?\s*$/im },
  ];

  private readonly FOOTER_PATTERNS = [
    /page\s+\d+\s+of\s+\d+/i,
    /^\s*\d+\s*$/m,
  ];

  // ─── Main parse method ────────────────────────────────
  parse(text: string): LayoutIndex {
    const anchors = this.detectAnchors(text);
    const cleanText = this.removeLayoutNoise(text);
    const nodes = this.buildTree(cleanText, anchors);

    return {
      documentTitle: anchors.root.value || 'Untitled Document',
      totalNodes: this.countNodes(nodes),
      nodes,
      anchors,
    };
  }

  private removeLayoutNoise(text: string): string {
    let cleaned = text;
    cleaned = cleaned.replace(/Page\s+\d+\s+of\s+\d+/gi, '');
    cleaned = cleaned.replace(/^\s*\d+\s*$/gm, '');
    cleaned = cleaned.replace(/\n{3,}/g, '\n\n');
    return cleaned;
  }

  // ─── Anchor detection ─────────────────────────────────
  private detectAnchors(text: string): Anchors {
    const lines = text.split('\n');
    const anchors: Anchors = {
      root: { found: false, value: undefined, page: undefined },
      roster: { found: false, speakers: [] },
      phaseShift: { found: false, page: undefined, trigger: undefined },
      turnTaking: { found: false, count: 0 },
    };

    // Root anchor
    for (const pattern of this.ROOT_ANCHOR_PATTERNS) {
      const match = text.match(pattern);
      if (match) {
        let title = match[1].trim();
        // Clean up extracted title
        title = title.replace(/\s+/g, ' ').substring(0, 200);
        anchors.root = { found: true, value: title, page: 1 };
        break;
      }
    }

    // Roster anchor
    let inRosterSection = false;
    for (const line of lines) {
      if (this.ROSTER_ANCHOR_PATTERNS.some(p => p.test(line))) {
        inRosterSection = true;
        continue;
      }
      if (inRosterSection) {
        const speakerMatch = line.match(this.ROSTER_ENTRY_PATTERN);
        if (speakerMatch) {
          anchors.roster.speakers.push(speakerMatch[1].trim());
        }
        if (line.trim() === '' || /^[A-Z]+:\s*$/m.test(line)) {
          inRosterSection = false;
        }
      }
    }
    anchors.roster.found = anchors.roster.speakers.length > 0;

    // Phase-shift anchor
    for (const pattern of this.PHASE_SHIFT_PATTERNS) {
      const match = text.match(pattern);
      if (match) {
        const matchPos = text.indexOf(match[0]);
        const phaseShiftPage = Math.ceil(matchPos / 2000) || 1;
        anchors.phaseShift = {
          found: true,
          page: phaseShiftPage,
          trigger: match[0].substring(0, 100),
        };
        break;
      }
    }

    // Turn-taking
    const turnTakingMatches = text.match(/^([A-Z][A-Za-z]+(?:\s+[A-Z][A-Za-z]+)*):\s*/gm);
    anchors.turnTaking = {
      found: !!turnTakingMatches,
      count: turnTakingMatches?.length || 0,
    };

    return anchors;
  }

  // ─── Tree building ────────────────────────────────────
  private buildTree(text: string, anchors: Anchors): LayoutNode[] {
    const nodes: LayoutNode[] = [];
    const lines = text.split('\n');

    const rootNode: LayoutNode = {
      id: uuidv4(),
      type: 'root',
      title: anchors.root.value || 'Earnings Call',
      pageNumber: 1,
      content: '',
      children: [],
    };
    nodes.push(rootNode);

    // ── Step 1: Find intro end (roster section) ──
    let introEndIndex = 0;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (this.ROSTER_ANCHOR_PATTERNS.some(p => p.test(line))) {
        const nextSpeakerIdx = lines.findIndex((l, idx) =>
          idx > i && this.SPEAKER_PATTERN.test(l)
        );
        if (nextSpeakerIdx > i) {
          introEndIndex = nextSpeakerIdx;
        }
        break;
      }
    }

    // ── Step 2: Find phase-shift line index ──
    let phaseShiftLineIdx = -1;
    if (anchors.phaseShift.found) {
      for (let i = 0; i < lines.length; i++) {
        if (this.PHASE_SHIFT_PATTERNS.some(p => p.test(lines[i]))) {
          phaseShiftLineIdx = i;
          break;
        }
      }
    }

    // ── Step 3: Find closing remarks start ──
    let closingStartIdx = -1;
    for (let i = lines.length - 1; i >= Math.max(0, lines.length - 50); i--) {
      if (this.CLOSING_PATTERNS.some(p => p.test(lines[i]))) {
        closingStartIdx = i;
        break;
      }
    }

    // ── Step 4: Build sections based on what anchors we found ──

    // Introduction section
    if (introEndIndex > 0) {
      const introContent = lines.slice(0, introEndIndex).join('\n').trim();
      if (introContent) {
        rootNode.children.push({
          id: uuidv4(),
          type: 'section',
          title: 'Introduction & Disclaimers',
          pageNumber: 1,
          content: introContent,
          children: [],
        });
      }
    }

    // Determine management end
    const managementStart = introEndIndex > 0 ? introEndIndex : 0;
    const managementEnd = phaseShiftLineIdx > 0
      ? phaseShiftLineIdx
      : (closingStartIdx > 0 ? closingStartIdx : lines.length);

    // Management Presentation — split into speaker blocks
    const managementLines = lines.slice(managementStart, managementEnd);
    const managementSection = this.buildSpeakerSection(
      managementLines,
      'Management Presentation',
      1,
    );
    if (managementSection) {
      rootNode.children.push(managementSection);
    }

    // Q&A Session (only if phase-shift was found)
    if (phaseShiftLineIdx > 0) {
      const qaEnd = closingStartIdx > phaseShiftLineIdx ? closingStartIdx : lines.length;
      const qaLines = lines.slice(phaseShiftLineIdx, qaEnd);
      const qaSection = this.buildSpeakerSection(
        qaLines,
        'Q&A Session',
        Math.ceil(phaseShiftLineIdx / 50) || 2,
      );
      if (qaSection) {
        rootNode.children.push(qaSection);
      }
    }

    // ── Fallback when phase-shift NOT found ──
    // Try to detect Q&A by looking for a pattern change in speakers
    if (phaseShiftLineIdx < 0 && anchors.turnTaking.count > 5) {
      const fallbackQA = this.detectFallbackQA(lines, managementStart, closingStartIdx);
      if (fallbackQA) {
        // Remove the Management section we already added (it was too broad)
        const mgmtIdx = rootNode.children.findIndex(c => c.title === 'Management Presentation');
        if (mgmtIdx >= 0) {
          rootNode.children.splice(mgmtIdx, 1);
        }

        // Re-create management from start to fallback Q&A start
        const mgmtLines = lines.slice(managementStart, fallbackQA.startLine);
        const mgmt = this.buildSpeakerSection(mgmtLines, 'Management Presentation', 1);
        if (mgmt) rootNode.children.push(mgmt);

        // Create Q&A from fallback point to closing
        const qaEnd = closingStartIdx > fallbackQA.startLine ? closingStartIdx : lines.length;
        const qaLines = lines.slice(fallbackQA.startLine, qaEnd);
        const qa = this.buildSpeakerSection(
          qaLines,
          'Q&A Session (Detected)',
          Math.ceil(fallbackQA.startLine / 50) || 2,
        );
        if (qa) rootNode.children.push(qa);
      }
    }

    // Closing Remarks
    if (closingStartIdx > 0) {
      const closingContent = lines.slice(closingStartIdx).join('\n').trim();
      if (closingContent) {
        rootNode.children.push({
          id: uuidv4(),
          type: 'section',
          title: 'Closing Remarks',
          pageNumber: Math.ceil(closingStartIdx / 50) || 1,
          content: closingContent,
          children: [],
        });
      }
    }

    // ── Fallback: if root has 0 or 1 children, chunk by size ──
    if (rootNode.children.length <= 1) {
      rootNode.children = []; // clear whatever we got
      this.buildFallbackSections(rootNode, lines);
    }

    return nodes;
  }

  // ─── Build a section with speaker-based children ──────
  private buildSpeakerSection(
    lines: string[],
    sectionTitle: string,
    basePage: number,
  ): LayoutNode | null {
    const content = lines.join('\n').trim();
    if (!content || content.length < 20) return null;

    const section: LayoutNode = {
      id: uuidv4(),
      type: 'section',
      title: sectionTitle,
      pageNumber: basePage,
      content: content.length > 300 ? content.substring(0, 300) + '…' : content,
      children: [],
    };

    // Split lines into speaker blocks
    const speakerBlocks = this.splitLinesBySpeaker(lines);

    if (speakerBlocks.length > 1) {
      // We found multiple speakers — create child nodes
      speakerBlocks.forEach((block, index) => {
        if (block.content.trim().length < 10) return;

        section.children.push({
          id: uuidv4(),
          type: 'interaction',
          title: `Interaction - ${block.speaker}`,
          pageNumber: basePage + Math.floor(index / 3),
          content: block.content.trim(),
          speaker: block.speaker,
          children: [],
        });
      });
    } else if (content.length > 2000) {
      // No speakers found but long content — chunk into subsections by paragraphs
      const paragraphs = content.split(/\n\n+/).filter(p => p.trim().length > 50);
      const chunkSize = Math.ceil(paragraphs.length / Math.min(6, Math.ceil(paragraphs.length / 3)));

      for (let i = 0; i < paragraphs.length; i += chunkSize) {
        const chunk = paragraphs.slice(i, i + chunkSize).join('\n\n');
        const chunkNum = Math.floor(i / chunkSize) + 1;
        section.children.push({
          id: uuidv4(),
          type: 'content',
          title: `Part ${chunkNum}`,
          pageNumber: basePage + Math.floor(i / chunkSize),
          content: chunk.trim(),
          children: [],
        });
      }
    }

    // If still no children, just keep the section with its content
    if (section.children.length === 0) {
      section.content = content;
    }

    return section;
  }

  // ─── Split lines by speaker turns ─────────────────────
  private splitLinesBySpeaker(lines: string[]): { speaker: string; content: string }[] {
    const blocks: { speaker: string; content: string; startIdx: number }[] = [];
    let currentSpeaker: string | null = null;
    let currentContent: string[] = [];

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const speakerMatch = line.match(this.SPEAKER_PATTERN);

      if (speakerMatch) {
        // Save previous block
        if (currentSpeaker && currentContent.length > 0) {
          blocks.push({
            speaker: currentSpeaker,
            content: currentContent.join('\n'),
            startIdx: i - currentContent.length,
          });
        }
        currentSpeaker = speakerMatch[1].trim();
        currentContent = [line];
      } else {
        currentContent.push(line);
      }
    }

    // Save last block
    if (currentSpeaker && currentContent.length > 0) {
      blocks.push({
        speaker: currentSpeaker,
        content: currentContent.join('\n'),
        startIdx: lines.length - currentContent.length,
      });
    }

    // If no speakers detected at all, try formal speaker pattern
    if (blocks.length === 0) {
      currentSpeaker = null;
      currentContent = [];
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const formalMatch = line.match(this.FORMAL_SPEAKER_PATTERN);
        if (formalMatch) {
          if (currentSpeaker && currentContent.length > 0) {
            blocks.push({
              speaker: currentSpeaker,
              content: currentContent.join('\n'),
              startIdx: i - currentContent.length,
            });
          }
          currentSpeaker = formalMatch[1].trim();
          currentContent = [line];
        } else {
          currentContent.push(line);
        }
      }
      if (currentSpeaker && currentContent.length > 0) {
        blocks.push({
          speaker: currentSpeaker,
          content: currentContent.join('\n'),
          startIdx: lines.length - currentContent.length,
        });
      }
    }

    return blocks;
  }

  // ─── Fallback Q&A detection ───────────────────────────
  // Look for a pattern shift: after a stretch of mostly one speaker,
  // we suddenly get alternating speakers (question/answer pattern)
  private detectFallbackQA(
    lines: string[],
    startFrom: number,
    endAt: number,
  ): { startLine: number } | null {
    const end = endAt > 0 ? endAt : lines.length;
    const speakerLines: { line: number; speaker: string }[] = [];

    for (let i = startFrom; i < end; i++) {
      const match = lines[i].match(this.SPEAKER_PATTERN);
      if (match) {
        speakerLines.push({ line: i, speaker: match[1].trim() });
      }
    }

    if (speakerLines.length < 4) return null;

    // Find where speaker diversity increases (Q&A tends to have more unique speakers)
    // Use a sliding window: count unique speakers in windows of 6
    const windowSize = 6;
    let bestDiversityIdx = -1;
    let bestDiversityScore = 0;

    for (let i = 0; i <= speakerLines.length - windowSize; i++) {
      const window = speakerLines.slice(i, i + windowSize);
      const uniqueSpeakers = new Set(window.map(s => s.speaker)).size;
      const diversityScore = uniqueSpeakers / windowSize;

      // Look for a significant jump in diversity
      if (diversityScore > 0.5 && diversityScore > bestDiversityScore) {
        bestDiversityScore = diversityScore;
        bestDiversityIdx = i;
      }
    }

    if (bestDiversityIdx >= 0) {
      return { startLine: speakerLines[bestDiversityIdx].line };
    }

    // Fallback: if document is long enough, assume roughly 60% management, 40% Q&A
    if (end - startFrom > 100) {
      const qaStart = startFrom + Math.floor((end - startFrom) * 0.55);
      // Find the nearest speaker line
      for (let i = qaStart; i < end; i++) {
        if (this.SPEAKER_PATTERN.test(lines[i])) {
          return { startLine: i };
        }
      }
    }

    return null;
  }

  // ─── Fallback: chunk by size when nothing else works ──
  private buildFallbackSections(rootNode: LayoutNode, lines: string[]): void {
    const nonEmptyLines = lines.filter(l => l.trim());
    if (nonEmptyLines.length === 0) return;

    const text = nonEmptyLines.join('\n');

    // Try splitting by detected section headings first
    const headingSections = this.splitByHeadings(lines);
    if (headingSections.length > 1) {
      headingSections.forEach((section, idx) => {
        rootNode.children.push({
          id: uuidv4(),
          type: 'section',
          title: section.title,
          pageNumber: Math.ceil((idx + 1) * (lines.length / headingSections.length) / 50) || 1,
          content: section.content.trim(),
          children: [],
        });
      });
      return;
    }

    // Last resort: chunk into roughly equal sections by character count
    const charsPerSection = 3000;
    const chunks: string[] = [];
    let current = '';

    for (const line of nonEmptyLines) {
      current += line + '\n';
      if (current.length >= charsPerSection) {
        chunks.push(current.trim());
        current = '';
      }
    }
    if (current.trim()) chunks.push(current.trim());

    const totalChunks = chunks.length;
    chunks.forEach((chunk, idx) => {
      const firstLine = chunk.split('\n')[0].trim();
      const title = totalChunks <= 4
        ? `Section ${idx + 1}`
        : `Pages ${Math.floor(idx * (lines.length / totalChunks / 50)) + 1}–${Math.floor((idx + 1) * (lines.length / totalChunks / 50)) + 1}`;

      rootNode.children.push({
        id: uuidv4(),
        type: 'section',
        title,
        pageNumber: idx + 1,
        content: chunk,
        children: [],
        metadata: {
          charCount: chunk.length,
          preview: firstLine.substring(0, 100),
        },
      });
    });
  }

  // ─── Split by detected heading patterns ───────────────
  private splitByHeadings(lines: string[]): { title: string; content: string }[] {
    const sections: { title: string; content: string; startLine: number }[] = [];

    for (let i = 0; i < lines.length; i++) {
      for (const heading of this.SECTION_HEADING_PATTERNS) {
        if (heading.pattern.test(lines[i])) {
          sections.push({
            title: heading.name,
            content: '',
            startLine: i,
          });
          break;
        }
      }
    }

    if (sections.length === 0) return [];

    // Fill in content between headings
    for (let i = 0; i < sections.length; i++) {
      const start = sections[i].startLine;
      const end = i + 1 < sections.length ? sections[i + 1].startLine : lines.length;
      sections[i].content = lines.slice(start, end).join('\n');
    }

    // If first heading doesn't start at line 0, add opening section
    if (sections[0].startLine > 5) {
      const beforeContent = lines.slice(0, sections[0].startLine).join('\n').trim();
      if (beforeContent) {
        sections.unshift({
          title: 'Opening',
          content: beforeContent,
          startLine: 0,
        });
      }
    }

    return sections;
  }

  // ─── Utility methods ──────────────────────────────────
  private countNodes(nodes: LayoutNode[]): number {
    let count = nodes.length;
    for (const node of nodes) {
      count += this.countNodes(node.children);
    }
    return count;
  }

  getNodeByPath(nodes: LayoutNode[], path: number[]): LayoutNode | null {
    if (path.length === 0) return null;
    let current: LayoutNode | undefined = nodes[path[0]];
    for (let i = 1; i < path.length && current; i++) {
      current = current.children[path[i]];
    }
    return current || null;
  }

  findNodeBySpeaker(nodes: LayoutNode[], speakerName: string): LayoutNode | null {
    for (const node of nodes) {
      if (node.speaker?.toLowerCase().includes(speakerName.toLowerCase())) {
        return node;
      }
      if (node.children.length > 0) {
        const found = this.findNodeBySpeaker(node.children, speakerName);
        if (found) return found;
      }
    }
    return null;
  }

  findNodeByTitle(nodes: LayoutNode[], title: string): LayoutNode | null {
    for (const node of nodes) {
      if (node.title.toLowerCase().includes(title.toLowerCase())) {
        return node;
      }
      if (node.children.length > 0) {
        const found = this.findNodeByTitle(node.children, title);
        if (found) return found;
      }
    }
    return null;
  }
}
