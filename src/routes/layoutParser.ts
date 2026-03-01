import { Router, Request, Response } from 'express';
import { LayoutAwareParser } from '../parser/layoutAwareParser';
import { mistralService } from '../services/mistral';

const router = Router();
const parser = new LayoutAwareParser();

router.post('/parse-layout', async (req: Request, res: Response) => {
  try {
    const { text } = req.body;

    if (!text) {
      return res.status(400).json({ error: 'Text is required' });
    }

    const result = parser.parse(text);

    res.json(result);
  } catch (error) {
    console.error('Error parsing layout:', error);
    res.status(500).json({ error: 'Failed to parse layout' });
  }
});

router.post('/query', async (req: Request, res: Response) => {
  try {
    const { text, question, useLLM } = req.body;

    if (!text || !question) {
      return res.status(400).json({ error: 'Text and question are required' });
    }

    if (useLLM) {
      const result = await mistralService.queryDocument(text, question);
      res.json({
        question,
        ...result,
        source: 'mistral-large-latest',
      });
    } else {
      const parsed = parser.parse(text);
      
      const questionLower = question.toLowerCase();
      let relevantNodes: string[] = [];
      let answer = '';

      if (questionLower.includes('suvidha')) {
        const node = parsed.nodes.flatMap(n => n.children).flatMap(n => n.children)
          .find(c => c.speaker?.toLowerCase().includes('sanjay'));
        if (node) {
          relevantNodes = ['Node 0', 'Node 3', 'Node 3.2'];
          answer = node.content;
        }
      } else if (questionLower.includes('loan book') || questionLower.includes('target') || questionLower.includes('1000')) {
        const node = parsed.nodes.flatMap(n => n.children)
          .find(c => c.title.toLowerCase().includes('management'));
        if (node) {
          relevantNodes = ['Node 0', 'Node 2'];
          answer = node.content;
        }
      } else if (questionLower.includes('bank') || questionLower.includes('competition')) {
        const node = parsed.nodes.flatMap(n => n.children).flatMap(n => n.children)
          .find(c => c.speaker?.toLowerCase().includes('dhwanil'));
        if (node) {
          relevantNodes = ['Node 0', 'Node 3', 'Node 3.1'];
          answer = node.content;
        }
      }

      res.json({
        question,
        relevantNodes,
        answer: answer || 'Could not find relevant information in the document.',
        navigation: parsed.nodes.map((n, i) => ({ path: `Node ${i}`, title: n.title })),
        source: 'rule-based',
      });
    }
  } catch (error) {
    console.error('Error querying:', error);
    res.status(500).json({ error: 'Failed to query document' });
  }
});

router.post('/query-llm', async (req: Request, res: Response) => {
  try {
    const { text, question } = req.body;

    if (!text || !question) {
      return res.status(400).json({ error: 'Text and question are required' });
    }

    const result = await mistralService.queryDocument(text, question);

    res.json({
      question,
      ...result,
      source: 'mistral-large-latest',
    });
  } catch (error) {
    console.error('Error with LLM query:', error);
    res.status(500).json({ error: 'Failed to query with LLM' });
  }
});

export default router;
