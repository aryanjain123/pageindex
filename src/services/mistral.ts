import { LayoutAwareParser } from '../parser/layoutAwareParser';
import { LayoutNode, LayoutIndex } from '../parser/layoutAwareParser';

interface LLMConfig {
  apiKey: string;
  baseURL: string;
  model: string;
}

export class MistralLLMService {
  private parser: LayoutAwareParser;
  private config: LLMConfig;

  constructor() {
    this.parser = new LayoutAwareParser();
    this.config = {
      apiKey: process.env.MISTRAL_API_KEY || '',
      baseURL: process.env.MISTRAL_BASE_URL || 'https://api.mistral.ai/v1',
      model: process.env.MISTRAL_MODEL || 'mistral-large-latest',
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
        max_tokens: 4096,
      }),
    });

    if (!response.ok) {
      const body = await response.text();
      throw new Error(`Mistral API error: ${response.status} ${response.statusText} - ${body}`);
    }

    const data = await response.json() as {
      choices: { message: { content: string } }[];
    };
    return data.choices[0].message.content;
  }

  parseDocument(text: string): LayoutIndex {
    return this.parser.parse(text);
  }

  // ──────────────────────────────────────────────
  // Build a tree summary where every node has a
  // deterministic, numeric path like "0", "0.1", "0.2.3"
  // ──────────────────────────────────────────────
  private buildTreeSummary(nodes: LayoutNode[], parentPath: string): string {
    let summary = '';

    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i];
      const currentPath = parentPath ? `${parentPath}.${i}` : `${i}`;
      const depth = currentPath.split('.').length - 1;
      const indent = '  '.repeat(depth);
      const typeInfo = node.speaker ? ` [Speaker: ${node.speaker}]` : '';
      const snippet = node.content
        ? node.content.replace(/\s+/g, ' ').substring(0, 200)
        : '';

      summary += `${indent}[${currentPath}] ${node.title}${typeInfo} (Page ${node.pageNumber})`;
      if (snippet) {
        summary += `\n${indent}  Preview: "${snippet}..."`;
      }
      summary += '\n';

      if (node.children.length > 0) {
        summary += this.buildTreeSummary(node.children, currentPath);
      }
    }

    return summary;
  }

  // ──────────────────────────────────────────────
  // Build a flat lookup table   path → LayoutNode
  // so we never fail to find a node by path
  // ──────────────────────────────────────────────
  private buildNodeMap(nodes: LayoutNode[], parentPath: string): Map<string, LayoutNode> {
    const map = new Map<string, LayoutNode>();

    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i];
      const currentPath = parentPath ? `${parentPath}.${i}` : `${i}`;
      map.set(currentPath, node);

      if (node.children.length > 0) {
        const childMap = this.buildNodeMap(node.children, currentPath);
        for (const [k, v] of childMap.entries()) {
          map.set(k, v);
        }
      }
    }

    return map;
  }

  // ──────────────────────────────────────────────
  // Step 1: Navigation — ask the LLM which nodes
  // are relevant to the user's question
  // ──────────────────────────────────────────────
  private buildNavigationPrompt(question: string, parsed: LayoutIndex): string {
    const treeSummary = this.buildTreeSummary(parsed.nodes, '');

    return `You are an AI that navigates earnings-call transcripts using a hierarchical, layout-aware tree.

DOCUMENT TREE (each node is labeled with its PATH in square brackets):
${treeSummary}

ANCHORS:
- Document title: ${parsed.anchors.root.value || 'Unknown'}
- Q&A phase shift: ${parsed.anchors.phaseShift.trigger || 'Not detected'}
- Turn-taking events: ${parsed.anchors.turnTaking.count}

USER QUESTION: "${question}"

INSTRUCTIONS:
1. Read the "Preview" snippets carefully. They contain actual transcript text.
2. Identify the PATHS (the numbers in square brackets like "0", "0.2", "0.2.3") whose content is relevant.
3. Return ONLY paths that exist exactly as shown in the tree above.
4. Use CASE-INSENSITIVE matching for speaker names.
5. Prefer specific leaf nodes (e.g. "0.2.3") over generic parent nodes (e.g. "0").
6. Select at most 5 of the most relevant nodes. Quality over quantity.

Respond with ONLY this JSON (no markdown, no backticks):
{
  "relevantNodes": ["0.2.3", "0.2.5"],
  "reasoning": "One sentence explaining why these nodes answer the question",
  "navigation": "Root → Section → Specific interaction"
}`;
  }

  // ──────────────────────────────────────────────
  // Step 2: Synthesis — answer the question using
  // the actual content of the selected nodes
  // ──────────────────────────────────────────────
  private buildSynthesisPrompt(
    question: string,
    relevantContent: string,
    reasoning: string,
  ): string {
    return `You are an expert analyst answering questions about earnings call transcripts.

CONTEXT (extracted from the most relevant sections of the transcript):
---
${relevantContent}
---

NAVIGATION REASONING: ${reasoning}

USER QUESTION: "${question}"

INSTRUCTIONS:
1. Answer the question using ONLY the content provided above.
2. Be specific — cite names, numbers, and direct quotes where possible.
3. If the content directly answers the question, provide a clear, detailed answer.
4. Structure your answer clearly. Use bullet points if there are multiple points.
5. If the content is insufficient, say what IS available and what is missing.`;
  }

  // ──────────────────────────────────────────────
  // Main entry: two-step reasoning chain
  // ──────────────────────────────────────────────
  async queryDocument(text: string, question: string): Promise<{
    relevantNodes: string[];
    reasoning: string;
    navigation: string;
    answer: string;
  }> {
    const parsed = this.parseDocument(text);
    const nodeMap = this.buildNodeMap(parsed.nodes, '');

    // ── Step 1: Navigation ──
    const navPrompt = this.buildNavigationPrompt(question, parsed);
    console.log(`[Mistral] Sending navigation prompt (${navPrompt.length} chars)…`);

    const navResponse = await this.chat([
      {
        role: 'system',
        content: 'You are a document-navigation assistant. Return only valid JSON.',
      },
      { role: 'user', content: navPrompt },
    ]);

    console.log('=== RAW MISTRAL NAV RESPONSE ===');
    console.log(navResponse);
    console.log('================================');

    let navigationResult: {
      relevantNodes: string[];
      reasoning: string;
      navigation: string;
    };

    try {
      const cleaned = navResponse.replace(/```json/g, '').replace(/```/g, '').trim();
      const start = cleaned.indexOf('{');
      const end = cleaned.lastIndexOf('}');
      if (start === -1 || end === -1) throw new Error('No JSON object found');
      navigationResult = JSON.parse(cleaned.substring(start, end + 1));

      // Normalise paths — strip leading "Node " if the LLM added it
      navigationResult.relevantNodes = (navigationResult.relevantNodes || []).map(
        (p: string) => p.replace(/^Node\s*/i, '').trim()
      );
    } catch (e) {
      console.error('[Mistral] JSON parse error:', e);
      navigationResult = {
        relevantNodes: ['0'],
        reasoning: 'Could not parse LLM navigation response',
        navigation: 'Fallback to root',
      };
    }

    // ── Extract content from identified nodes ──
    const contentParts: string[] = [];
    const resolvedPaths: string[] = [];

    for (const path of navigationResult.relevantNodes) {
      const node = nodeMap.get(path);
      if (node) {
        resolvedPaths.push(path);
        const header = `[${path}] ${node.title}${node.speaker ? ` — ${node.speaker}` : ''}`;
        contentParts.push(`${header}\n${node.content}`);
      } else {
        console.warn(`[Mistral] Node path "${path}" not found in nodeMap. Available keys: ${[...nodeMap.keys()].slice(0, 15).join(', ')}…`);
      }
    }

    // Fallback: if no nodes resolved, dump the root + first couple children
    if (contentParts.length === 0) {
      console.warn('[Mistral] No nodes resolved. Falling back to root content.');
      const rootNode = nodeMap.get('0');
      if (rootNode) {
        contentParts.push(`[0] ${rootNode.title}\n${rootNode.content}`);
        for (let i = 0; i < rootNode.children.length; i++) {
          const child = rootNode.children[i];
          contentParts.push(`[0.${i}] ${child.title}${child.speaker ? ` — ${child.speaker}` : ''}\n${child.content}`);
        }
        resolvedPaths.push('0 (fallback)');
      }
    }

    const relevantContent = contentParts.join('\n\n---\n\n');
    console.log(`[Mistral] Resolved ${resolvedPaths.length} nodes, content length: ${relevantContent.length} chars`);

    // ── Step 2: Synthesis ──
    const synthPrompt = this.buildSynthesisPrompt(
      question,
      relevantContent,
      navigationResult.reasoning,
    );

    const answer = await this.chat([
      {
        role: 'system',
        content:
          'You are an expert financial analyst. Answer questions accurately using only the provided transcript excerpts. Be specific and cite details.',
      },
      { role: 'user', content: synthPrompt },
    ]);

    // Return display-friendly node labels
    const displayNodes = resolvedPaths.map(p => {
      const node = nodeMap.get(p);
      return node ? `Node ${p}: ${node.title}` : `Node ${p}`;
    });

    return {
      relevantNodes: displayNodes,
      reasoning: navigationResult.reasoning,
      navigation: navigationResult.navigation,
      answer,
    };
  }
}

export const mistralService = new MistralLLMService();