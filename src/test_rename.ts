import fs from 'fs/promises';
import path from 'path';
import pdfParse from 'pdf-parse';

const PDF_DIR = path.join(__dirname, '../pdfs');
const OLLAMA_MODEL = 'sam860/lfm2.5:1.2b-Q8_0';
const OLLAMA_ENDPOINT = 'http://localhost:11434/api/generate';

interface ExtractedData {
    company: string;
    financial_year: string | null;
    quarter: string | null;
}

// Prompt for the LLM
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

function normalizeFilename(data: ExtractedData, originalFile: string): string {
    const company = data.company ? data.company.replace(/[^a-zA-Z0-9-]/g, '').toLowerCase() : 'unknown';
    const fy = data.financial_year ? data.financial_year.toLowerCase() : '';
    const q = data.quarter ? data.quarter.toLowerCase() : '';

    // Example: heg_fy24_q3.pdf
    const newName = [company, fy, q].filter(Boolean).join('_') + '.pdf';
    return newName;
}

async function run() {
    try {
        const files = await fs.readdir(PDF_DIR);
        const pdfFiles = files.filter(f => f.toLowerCase().endsWith('.pdf'));

        console.log(`Found ${pdfFiles.length} PDFs. Testing the first 3...`);

        // Test only the first 3 PDFs initially
        for (const pdffile of pdfFiles.slice(0, 3)) {
            const filePath = path.join(PDF_DIR, pdffile);
            console.log(`\nProcessing: ${pdffile}`);

            try {
                const text = await extractFirstPage(filePath);
                const llmResponse = await queryOllama(text);

                console.log(`LLM Response: ${llmResponse}`);

                try {
                    const parsedData: ExtractedData = JSON.parse(llmResponse.trim());
                    const normalizedName = normalizeFilename(parsedData, pdffile);
                    console.log(`-> Proposed New Name: ${normalizedName}`);
                } catch (jsonError) {
                    console.error('Failed to parse JSON from LLM:', llmResponse);
                }
            } catch (err) {
                console.error(`Error processing ${pdffile}:`, err);
            }
        }

    } catch (error) {
        console.error('Fatal Error:', error);
    }
}

run();
