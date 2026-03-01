import { LayoutAwareParser } from '../parser/layoutAwareParser';
import { LayoutNode, LayoutIndex } from '../parser/layoutAwareParser';

interface LLMConfig {
  apiKey: string;
  baseURL: string;
  model: string;
}

export class KimiLLMService {
  private parser: LayoutAwareParser;
  private config: LLMConfig;

  constructor() {
    this.parser = new LayoutAwareParser();
    this.config = {
      apiKey: process.env.KIMI_API_KEY || '',
      baseURL: process.env.KIMI_BASE_URL || 'https://api.moonshot.cn/v1',
      model: 'k2.5',
    };
  }

  async chat(messages: { role: 'system' | 'user' | 'assistant'; content: string }[]): Promise<string> {
    const response = await fetch(`${this.config.baseURL}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.config.apiKey}`,
      },
      body: JSON.stringify({
        model: this.config.model,
        messages,
        temperature: 0.3,
        max_tokens: 2048,
      }),
    });

    if (!response.ok) {
      throw new Error(`Kimi API error: ${response.status} ${response.statusText}`);
    }

    const data = await response.json() as {
      choices: { message: { content: string } }[];
    };
    return data.choices[0].message.content;
  }

  parseDocument(text: string): LayoutIndex {
    return this.parser.parse(text);
  }

  private extractAllSpeakers(nodes: LayoutNode[]): string[] {
    const speakers = new Set<string>();
    
    const traverse = (nodeList: LayoutNode[]) => {
      for (const node of nodeList) {
        if (node.speaker) {
          speakers.add(node.speaker);
        }
        if (node.children.length > 0) {
          traverse(node.children);
        }
      }
    };
    
    traverse(nodes);
    return Array.from(speakers);
  }

  private buildSpeakerToNodesMapping(nodes: LayoutNode[]): Map<string, string[]> {
    const mapping = new Map<string, string[]>();
    
    const traverse = (nodeList: LayoutNode[], path: string) => {
      for (let i = 0; i < nodeList.length; i++) {
        const node = nodeList[i];
        const currentPath = path ? `${path}.${i}` : `${i}`;
        
        if (node.speaker) {
          const existing = mapping.get(node.speaker) || [];
          existing.push(currentPath);
          mapping.set(node.speaker, existing);
        }
        
        if (node.children.length > 0) {
          traverse(node.children, currentPath);
        }
      }
    };
    
    traverse(nodes, '');
    return mapping;
  }

  buildNavigationPrompt(question: string, parsed: LayoutIndex): string {
    const treeSummary = this.buildTreeSummary(parsed.nodes, 0);
    const allSpeakers = this.extractAllSpeakers(parsed.nodes);
    const speakerMapping = this.buildSpeakerToNodesMapping(parsed.nodes);
    
    let speakerNodesInfo = '';
    for (const [speaker, paths] of speakerMapping.entries()) {
      speakerNodesInfo += `  - "${speaker}" appears in nodes: ${paths.map(p => `Node ${p}`).join(', ')}\n`;
    }

    return `You are an AI that navigates earnings call transcripts using a hierarchical layout-aware approach.

CRITICAL INSTRUCTIONS:
1. The user may ask about speakers using different casing (e.g., "rohit gupta" vs "ROHIT GUPTA"). You MUST use CASE-INSENSITIVE matching when looking for speakers.
2. Speakers appear in node titles like "Interaction - [SPEAKER NAME]" and in the tree structure below.
3. Look at ALL nodes, not just the Management Roster.

The document has been parsed into this tree structure:
${treeSummary}

SPEAKER-TO-NODE MAPPING (use this to find speakers):
${speakerNodesInfo || '  No speakers found in document'}

Document anchors detected:
- Root: ${parsed.anchors.root.value || 'Unknown'}
- Management Roster (formal list): ${parsed.anchors.roster.speakers.join(', ') || 'None detected'}
- All Speakers in Document: ${allSpeakers.join(', ') || 'None detected'}
- Q&A starts at: ${parsed.anchors.phaseShift.trigger || 'Not detected'}
- Turn-taking events: ${parsed.anchors.turnTaking.count}

User Question: "${question}"

Your task: Identify which nodes contain the relevant information to answer the question. 
Use the SPEAKER-TO-NODE MAPPING above to locate speakers mentioned in the question.
Remember: Match speaker names CASE-INSENSITIVELY.

Return a JSON object with:
{
  "relevantNodes": ["Node path like 'Node 0.2.1'"],
  "reasoning": "Brief explanation of why these nodes are relevant",
  "navigation": "The path taken through the tree"
}

Only return the raw JSON object, without any markdown formatting, backticks, or other conversational text.`;
  }

  private buildTreeSummary(nodes: LayoutNode[], depth: number): string {
    let summary = '';
    const indent = '  '.repeat(depth);

    for (const node of nodes) {
      const typeInfo = node.speaker ? ` [${node.speaker}]` : '';
      summary += `${indent}Node ${depth === 0 ? nodes.indexOf(node) : ''}: ${node.title}${typeInfo} (Page ${node.pageNumber})\n`;

      if (node.children.length > 0) {
        summary += this.buildTreeSummary(node.children, depth + 1);
      }
    }

    return summary;
  }

  async queryDocument(text: string, question: string): Promise<{
    relevantNodes: string[];
    reasoning: string;
    navigation: string;
    answer: string;
  }> {
    const parsed = this.parseDocument(text);
    const prompt = this.buildNavigationPrompt(question, parsed);

    const response = await this.chat([
      { role: 'system', content: 'You are a document navigation assistant that uses hierarchical tree structures to find relevant information efficiently.' },
      { role: 'user', content: prompt },
    ]);

    let navigationResult;

    console.log("=== RAW LLM RESPONSE ===");
    console.log(response);
    console.log("========================");

    try {
      const cleanedResponse = response.replace(/```json/g, '').replace(/```/g, '').trim();

      const startIndex = cleanedResponse.indexOf('{');
      const endIndex = cleanedResponse.lastIndexOf('}');
      if (startIndex !== -1 && endIndex !== -1) {
        navigationResult = JSON.parse(cleanedResponse.substring(startIndex, endIndex + 1));
      } else {
        throw new Error("No JSON found in response");
      }
    } catch {
      navigationResult = {
        relevantNodes: ['Node 0'],
        reasoning: 'Could not parse LLM response: ' + response,
        navigation: 'Root',
      };
    }

    const relevantContent = this.extractRelevantContent(parsed, navigationResult.relevantNodes);

    const answerPrompt = `Based on the following content extracted from an earnings call transcript, answer the question.

Question: ${question}

Relevant Content:
${relevantContent}

Provide a clear, concise answer to the question based only on the provided content.`;

    const answer = await this.chat([
      { role: 'system', content: 'You are a helpful assistant that answers questions about earnings calls based on the provided transcript content.' },
      { role: 'user', content: answerPrompt },
    ]);

    return {
      relevantNodes: navigationResult.relevantNodes,
      reasoning: navigationResult.reasoning,
      navigation: navigationResult.navigation,
      answer,
    };
  }

  private extractRelevantContent(parsed: LayoutIndex, nodePaths: string[]): string {
    const contentParts: string[] = [];

    for (const path of nodePaths) {
      const node = this.findNodeByPath(parsed.nodes, path);
      if (node) {
        contentParts.push(`[${node.title}${node.speaker ? ` - ${node.speaker}` : ''}]\n${node.content}`);
      }
    }

    return contentParts.join('\n\n') || 'No relevant content found.';
  }

  private findNodeByPath(nodes: LayoutNode[], path: string): LayoutNode | null {
    const cleanPath = path.replace('Node ', '').split('.').map(Number);
    let current: LayoutNode | undefined;

    for (let i = 0; i < cleanPath.length; i++) {
      const idx = cleanPath[i];
      if (i === 0) {
        current = nodes[idx];
      } else {
        current = current?.children[idx];
      }
      if (!current) return null;
    }

    return current || null;
  }
}

export const kimillmService = new KimiLLMService();