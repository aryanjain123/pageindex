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
        max_tokens: 2048,
      }),
    });

    if (!response.ok) {
      throw new Error(`Mistral API error: ${response.status} ${response.statusText}`);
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
