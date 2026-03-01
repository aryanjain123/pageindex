import fs from 'fs/promises';
import path from 'path';
import pdfParse from 'pdf-parse';

const PDF_DIR = path.join(__dirname, '../pdf');
const OLLAMA_MODEL = 'sam860/lfm2.5:1.2b-Q8_0';
const OLLAMA_ENDPOINT = 'http://localhost:11434/api/generate';

interface ExtractedData {
    company: string;
    financial_year: string | null;
    quarter: string | null;
}

const SYSTEM_PROMPT = `You are a data extraction assistant. You will be given the text of the first page of an earnings call transcript PDF.
Your goal is to extract the company name, the financial year, and the quarter from the text.

Normalize the data into this specific JSON structure:
{
  "company": "Company Name (without 'Limited' or 'Inc.')",
  "financial_year": "FY24" or corresponding year, or null if not found,
  "quarter": "Q1", "Q2", "Q3", "Q4", or null if not found
}

For example, if the text says "HEG Ltd Q3FY24 Earnings Conference Call", you output:
{
  "company": "HEG",
  "financial_year": "FY24",
  "quarter": "Q3"
}

Return ONLY the valid JSON object. Do not include markdown code block formatting like \`\`\`json.`;

async function queryOllama(prompt: string): Promise<string> {
    const response = await fetch(OLLAMA_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            model: OLLAMA_MODEL,
            prompt: `${SYSTEM_PROMPT}\n\nTEXT:\n${prompt}`,
            stream: false,
            temperature: 0.1
        })
    });

    if (!response.ok) {
        throw new Error(`Ollama API returned ${response.status}: ${await response.text()}`);
    }

    const data = await response.json() as { response: string };
    return data.response;
}

async function extractFirstPage(filePath: string): Promise<string> {
    const dataBuffer = await fs.readFile(filePath);
    const data = await pdfParse(dataBuffer, { max: 1 });
    // Truncate to first 1000 characters to save processing time
    return data.text.substring(0, 1000);
}

function normalizeFilename(data: ExtractedData): string {
    const company = data.company ? data.company.replace(/[^a-zA-Z0-9-]/g, '').toLowerCase() : 'unknown';
    const fy = data.financial_year ? data.financial_year.toLowerCase() : '';
    const q = data.quarter ? data.quarter.toLowerCase() : '';

    // Example: heg_fy24_q3.pdf
    const newName = [company, fy, q].filter(Boolean).join('_') + '.pdf';
    return newName;
}

// Ensure unique filenames by appending a number if necessary
async function getUniqueFilename(directory: string, proposedName: string): Promise<string> {
    const ext = path.extname(proposedName);
    const base = path.basename(proposedName, ext);
    let finalPath = path.join(directory, proposedName);
    let counter = 1;

    let exists = true;
    while (exists) {
        try {
            await fs.access(finalPath);
            // File exists, modify name
            const newName = `${base}_${counter}${ext}`;
            finalPath = path.join(directory, newName);
            counter++;
        } catch {
            exists = false;
        }
    }
    return finalPath;
}

async function run() {
    try {
        const files = await fs.readdir(PDF_DIR);
        // Only process files that look like UUIDs (skip already processed files)
        const pdfFiles = files.filter(f => f.toLowerCase().endsWith('.pdf'));

        console.log(`Found ${pdfFiles.length} original UUID PDFs to process.\n`);

        for (const pdffile of pdfFiles) {
            const oldPath = path.join(PDF_DIR, pdffile);

            try {
                const text = await extractFirstPage(oldPath);
                const llmResponse = await queryOllama(text);

                let parsedData: ExtractedData;
                try {
                    parsedData = JSON.parse(llmResponse.trim());
                } catch (jsonError) {
                    console.error(`[SKIP] ❌ Failed to parse JSON for ${pdffile}:`, llmResponse);
                    continue;
                }

                const normalizedName = normalizeFilename(parsedData);
                const newPath = await getUniqueFilename(PDF_DIR, normalizedName);

                await fs.rename(oldPath, newPath);
                console.log(`[SUCCESS] ✅ Renamed ${pdffile} -> ${path.basename(newPath)}`);

            } catch (err) {
                console.error(`[ERROR] 🚨 Error processing ${pdffile}:`, err);
            }
        }

        console.log('\nFinished processing all files.');

    } catch (error) {
        console.error('Fatal Error:', error);
    }
}

run();
