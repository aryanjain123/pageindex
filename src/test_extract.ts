import fs from 'fs/promises';
import path from 'path';
import pdfParse from 'pdf-parse';

const PDF_DIR = path.join(__dirname, '../pdfs');

async function extractFirstPage() {
    try {
        const files = await fs.readdir(PDF_DIR);
        const pdfFiles = files.filter(f => f.toLowerCase().endsWith('.pdf'));

        if (pdfFiles.length === 0) {
            console.log('No PDFs found in the directory.');
            return;
        }

        // Take the first PDF file for testing
        const samplePdf = pdfFiles[0];
        const filePath = path.join(PDF_DIR, samplePdf);

        console.log(`Processing: ${samplePdf}`);

        const dataBuffer = await fs.readFile(filePath);

        // Extract only the first page
        const data = await pdfParse(dataBuffer, { max: 1 });

        console.log('\n--- FIRST PAGE TEXT ---\n');
        console.log(data.text);

    } catch (error) {
        console.error('Error:', error);
    }
}

extractFirstPage();
