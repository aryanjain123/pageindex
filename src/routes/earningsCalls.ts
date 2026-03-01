import { Router, Request, Response } from 'express';
import { Pool } from 'pg';
import { TranscriptParser, CallPage, EarningsCall, SectionIndex } from '../parser/transcriptParser';
import { v4 as uuidv4 } from 'uuid';

const router = Router();
const parser = new TranscriptParser(500);

const pool = new Pool({
  connectionString: process.env.DATABASE_URL || 'postgresql://localhost:5432/earnings_calls',
});

interface CallIndexResponse {
  call: EarningsCall;
  sections: SectionIndex[];
  totalPages: number;
}

interface PageResponse {
  page: CallPage;
  nextPage: number | null;
  prevPage: number | null;
}

router.get('/calls', async (req: Request, res: Response) => {
  try {
    const result = await pool.query(
      'SELECT id, company_ticker, quarter, date, title FROM earnings_calls ORDER BY date DESC'
    );
    res.json(result.rows);
  } catch (error) {
    console.error('Error fetching calls:', error);
    res.status(500).json({ error: 'Failed to fetch calls' });
  }
});

router.get('/calls/:id/index', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const callResult = await pool.query(
      'SELECT id, company_ticker, quarter, date, title FROM earnings_calls WHERE id = $1',
      [id]
    );

    if (callResult.rows.length === 0) {
      return res.status(404).json({ error: 'Call not found' });
    }

    const call = callResult.rows[0];

    const sectionsResult = await pool.query(
      `SELECT DISTINCT section_name, MIN(page_number) as page_number, MAX(speaker_name) as speaker_name
       FROM call_pages
       WHERE call_id = $1 AND section_name IS NOT NULL
       GROUP BY section_name
       ORDER BY MIN(page_number)`,
      [id]
    );

    const countResult = await pool.query(
      'SELECT MAX(page_number) as total FROM call_pages WHERE call_id = $1',
      [id]
    );

    const response: CallIndexResponse = {
      call,
      sections: sectionsResult.rows.map(row => ({
        name: row.section_name,
        pageNumber: parseInt(row.page_number),
        speakerName: row.speaker_name,
      })),
      totalPages: parseInt(countResult.rows[0]?.total || '0'),
    };

    res.json(response);
  } catch (error) {
    console.error('Error fetching index:', error);
    res.status(500).json({ error: 'Failed to fetch index' });
  }
});

router.get('/calls/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const page = parseInt(req.query.page as string) || 1;

    const result = await pool.query(
      `SELECT id, call_id, page_number, section_name, speaker_name, content, start_time_seconds, word_count
       FROM call_pages
       WHERE call_id = $1 AND page_number = $2`,
      [id, page]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Page not found' });
    }

    const currentPage = result.rows[0];

    const prevResult = await pool.query(
      'SELECT page_number FROM call_pages WHERE call_id = $1 AND page_number < $2 ORDER BY page_number DESC LIMIT 1',
      [id, page]
    );

    const nextResult = await pool.query(
      'SELECT page_number FROM call_pages WHERE call_id = $1 AND page_number > $2 ORDER BY page_number ASC LIMIT 1',
      [id, page]
    );

    const response: PageResponse = {
      page: currentPage,
      prevPage: prevResult.rows[0]?.page_number || null,
      nextPage: nextResult.rows[0]?.page_number || null,
    };

    res.json(response);
  } catch (error) {
    console.error('Error fetching page:', error);
    res.status(500).json({ error: 'Failed to fetch page' });
  }
});

router.post('/calls/parse', async (req: Request, res: Response) => {
  try {
    const { transcript, companyTicker, quarter, date, title } = req.body;

    if (!transcript || !companyTicker || !quarter || !date) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    const parsed = parser.parse(transcript, {
      companyTicker,
      quarter,
      date: new Date(date),
      title,
    });

    const callId = uuidv4();

    await pool.query(
      'INSERT INTO earnings_calls (id, company_ticker, quarter, date, title) VALUES ($1, $2, $3, $4, $5)',
      [callId, companyTicker, quarter, date, title]
    );

    for (const page of parsed.pages) {
      await pool.query(
        `INSERT INTO call_pages (id, call_id, page_number, section_name, speaker_name, content, start_time_seconds, word_count)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [page.id, callId, page.pageNumber, page.sectionName, page.speakerName, page.content, page.startTimeSeconds, page.wordCount]
      );
    }

    res.status(201).json({
      callId,
      totalPages: parsed.pages.length,
      sections: parsed.sections,
    });
  } catch (error) {
    console.error('Error parsing transcript:', error);
    res.status(500).json({ error: 'Failed to parse transcript' });
  }
});

export default router;
