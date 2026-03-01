import { Router, Request, Response } from 'express';
import fs from 'fs/promises';
import path from 'path';
// @ts-ignore
import pdfParse from 'pdf-parse';
import { LayoutAwareParser } from '../parser/layoutAwareParser';
import { getCachedParse, setCachedParse, deleteCachedParse, getCacheStatus } from '../services/parseCache';

const router = Router();
const pdfsDir = path.join(__dirname, '../../pdfs');
const parser = new LayoutAwareParser();

router.get('/documents', async (req: Request, res: Response) => {
    try {
        const files = await fs.readdir(pdfsDir);
        const pdfFiles = files.filter(f => f.toLowerCase().endsWith('.pdf'));

        const documents = pdfFiles.map(filename => ({
            id: filename,
            name: filename,
        }));

        res.json({ documents });
    } catch (error) {
        console.error('Error reading PDF directory:', error);
        res.status(500).json({ error: 'Failed to list documents' });
    }
});

// Get cache status for all documents
router.get('/documents/cache-status', async (req: Request, res: Response) => {
    try {
        const status = await getCacheStatus();
        res.json({ status });
    } catch (error) {
        console.error('Error getting cache status:', error);
        res.status(500).json({ error: 'Failed to get cache status' });
    }
});

// Parse a document (uses cache if available)
router.post('/documents/:id/parse', async (req: Request, res: Response) => {
    try {
        const { id } = req.params;
        const filePath = path.join(pdfsDir, id);

        // Security check to prevent directory traversal
        if (!filePath.startsWith(pdfsDir)) {
            return res.status(400).json({ error: 'Invalid file ID' });
        }

        // Check cache first
        const cached = await getCachedParse(id);
        if (cached) {
            return res.json({
                text: cached.rawText,
                parsedData: cached.parsedData,
                fromCache: true,
                parsedAt: cached.parsedAt,
            });
        }

        // Not cached — extract and parse
        const dataBuffer = await fs.readFile(filePath);
        const data = await pdfParse(dataBuffer);
        const rawText = data.text;

        // Parse with layout-aware parser
        const parsedData = parser.parse(rawText);

        // Save to cache
        await setCachedParse(id, parsedData, rawText);

        res.json({
            text: rawText,
            parsedData,
            fromCache: false,
            parsedAt: new Date().toISOString(),
        });
    } catch (error) {
        console.error('Error reading/parsing PDF:', error);
        res.status(500).json({ error: 'Failed to parse document' });
    }
});

// Force re-parse (bust cache)
router.post('/documents/:id/reparse', async (req: Request, res: Response) => {
    try {
        const { id } = req.params;
        const filePath = path.join(pdfsDir, id);

        if (!filePath.startsWith(pdfsDir)) {
            return res.status(400).json({ error: 'Invalid file ID' });
        }

        // Delete existing cache
        await deleteCachedParse(id);

        // Re-extract and re-parse
        const dataBuffer = await fs.readFile(filePath);
        const data = await pdfParse(dataBuffer);
        const rawText = data.text;
        const parsedData = parser.parse(rawText);

        // Save to cache
        await setCachedParse(id, parsedData, rawText);

        res.json({
            text: rawText,
            parsedData,
            fromCache: false,
            parsedAt: new Date().toISOString(),
        });
    } catch (error) {
        console.error('Error re-parsing document:', error);
        res.status(500).json({ error: 'Failed to re-parse document' });
    }
});

export default router;
