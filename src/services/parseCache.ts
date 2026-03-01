import fs from 'fs/promises';
import path from 'path';

const CACHE_DIR = path.join(__dirname, '../../cache');

export interface CachedParseResult {
    parsedData: any;
    rawText: string;
    parsedAt: string;
    version: number; // bump this to invalidate all caches when parser changes
}

const CACHE_VERSION = 2; // increment when parser logic changes

async function ensureCacheDir(): Promise<void> {
    try {
        await fs.mkdir(CACHE_DIR, { recursive: true });
    } catch {
        // directory already exists
    }
}

function getCacheFilePath(pdfFilename: string): string {
    const baseName = pdfFilename.replace(/\.pdf$/i, '');
    return path.join(CACHE_DIR, `${baseName}.json`);
}

export async function getCachedParse(pdfFilename: string): Promise<CachedParseResult | null> {
    try {
        const filePath = getCacheFilePath(pdfFilename);
        const content = await fs.readFile(filePath, 'utf-8');
        const cached: CachedParseResult = JSON.parse(content);

        // Invalidate if cache version doesn't match
        if (cached.version !== CACHE_VERSION) {
            return null;
        }

        return cached;
    } catch {
        return null;
    }
}

export async function setCachedParse(
    pdfFilename: string,
    parsedData: any,
    rawText: string,
): Promise<void> {
    await ensureCacheDir();
    const filePath = getCacheFilePath(pdfFilename);

    const cached: CachedParseResult = {
        parsedData,
        rawText,
        parsedAt: new Date().toISOString(),
        version: CACHE_VERSION,
    };

    await fs.writeFile(filePath, JSON.stringify(cached, null, 2), 'utf-8');
}

export async function deleteCachedParse(pdfFilename: string): Promise<void> {
    try {
        const filePath = getCacheFilePath(pdfFilename);
        await fs.unlink(filePath);
    } catch {
        // file doesn't exist, that's fine
    }
}

export async function getCacheStatus(): Promise<Record<string, { cached: boolean; parsedAt?: string }>> {
    await ensureCacheDir();
    const status: Record<string, { cached: boolean; parsedAt?: string }> = {};

    try {
        const files = await fs.readdir(CACHE_DIR);
        for (const file of files) {
            if (file.endsWith('.json')) {
                try {
                    const content = await fs.readFile(path.join(CACHE_DIR, file), 'utf-8');
                    const cached: CachedParseResult = JSON.parse(content);
                    const pdfName = file.replace(/\.json$/, '.pdf');
                    status[pdfName] = {
                        cached: cached.version === CACHE_VERSION,
                        parsedAt: cached.parsedAt,
                    };
                } catch {
                    // corrupted cache file
                }
            }
        }
    } catch {
        // cache dir empty
    }

    return status;
}
