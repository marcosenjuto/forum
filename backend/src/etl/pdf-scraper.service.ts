import { Injectable, Logger } from '@nestjs/common';
import { execFile } from 'child_process';
import { promisify } from 'util';
import * as path from 'path';
import * as fs from 'fs';
import type { RawVotacion } from './ckan-client.service';

const execFileAsync = promisify(execFile);

/**
 * Service to parse Argentine Chamber of Deputies session diary PDFs.
 * Uses a Python script (pdfplumber) to extract voting tables.
 *
 * The Python script is at backend/scripts/extract_votaciones.py
 * It outputs JSON to stdout which we parse here.
 */
@Injectable()
export class PdfScraperService {
  private readonly logger = new Logger(PdfScraperService.name);

  /**
   * Process a single PDF file and extract votaciones.
   * Used for testing — bypasses the directory-based main() function.
   */
  async scrapeSinglePdf(pdfPath: string): Promise<RawVotacion[]> {
    const absolutePath = path.resolve(pdfPath);
    if (!fs.existsSync(absolutePath)) {
      this.logger.warn(`PDF not found: ${absolutePath}`);
      return [];
    }

    const scriptPath = this.findScriptPath();
    if (!scriptPath) return [];

    // Run the Python process_pdf function for a single file
    const pythonCode = `
import sys, json
sys.path.insert(0, '/app/scripts')
from extract_votaciones import process_pdf
votes = process_pdf('${absolutePath}', '${path.basename(absolutePath)}')
print(json.dumps(votes, ensure_ascii=False))
`;

    this.logger.log(`Running single PDF extractor: ${absolutePath}`);

    try {
      const { stdout, stderr } = await execFileAsync(
        'python3',
        ['-c', pythonCode],
        { maxBuffer: 1024 * 1024 * 100, timeout: 300000 },
      );

      if (stderr) {
        stderr.split('\n').forEach((line) => {
          if (line.trim()) this.logger.warn(`[Python] ${line}`);
        });
      }

      const votaciones: RawVotacion[] = JSON.parse(stdout.trim() || '[]');
      this.logger.log(`Single PDF: extracted ${votaciones.length} votes`);
      return votaciones;
    } catch (error) {
      if (error.stdout) {
        try {
          const votaciones: RawVotacion[] = JSON.parse(error.stdout.trim() || '[]');
          if (votaciones.length > 0) {
            this.logger.warn(`Single PDF partial: ${votaciones.length} votes`);
            return votaciones;
          }
        } catch {}
      }
      this.logger.error(`Single PDF failed: ${error.message}`);
      return [];
    }
  }

  /**
   * Process all PDFs in a directory and extract all votaciones.
   * Delegates to Python script for PDF parsing.
   */
  async scrapeAllPdfs(pdfDir: string): Promise<RawVotacion[]> {
    const absoluteDir = path.resolve(pdfDir);
    if (!fs.existsSync(absoluteDir)) {
      this.logger.warn(`PDF directory not found: ${absoluteDir}`);
      return [];
    }

    const scriptPath = this.findScriptPath();
    if (!scriptPath) return [];

    this.logger.log(`Running PDF extractor: python3 ${scriptPath} ${absoluteDir}`);

    try {
      // Run the Python script and capture JSON output from stdout
      const { stdout, stderr } = await execFileAsync(
        'python3',
        [scriptPath, pdfDir],
        {
          maxBuffer: 1024 * 1024 * 500, // 500MB buffer for large JSON output
          timeout: 1200000, // 20 minutes timeout
        },
      );

      // Log progress from stderr
      if (stderr) {
        stderr.split('\n').forEach((line) => {
          if (line.trim()) this.logger.log(`[Python] ${line}`);
        });
      }

      // Parse JSON from stdout
      const votaciones: RawVotacion[] = JSON.parse(stdout);
      this.logger.log(`PDF scraper extracted ${votaciones.length} votes`);
      return votaciones;
    } catch (error) {
      // Even if the script exits non-zero, try to parse stdout for partial results
      if (error.stdout) {
        try {
          const votaciones: RawVotacion[] = JSON.parse(error.stdout);
          if (votaciones.length > 0) {
            this.logger.warn(`PDF scraper partially succeeded: ${votaciones.length} votes (script exited with error)`);
            return votaciones;
          }
        } catch {}
      }
      this.logger.error(`PDF scraper failed: ${error.message}`);
      if (error.stderr) {
        this.logger.error(`[Python stderr] ${error.stderr}`);
      }
      return [];
    }
  }

  private findScriptPath(): string | null {
    const possiblePaths = [
      path.join(__dirname, '..', '..', 'scripts', 'extract_votaciones.py'), // local dev
      '/app/scripts/extract_votaciones.py', // Docker container
      path.resolve(process.cwd(), 'scripts', 'extract_votaciones.py'), // cwd-based
    ];
    const found = possiblePaths.find(p => fs.existsSync(p));
    if (!found) {
      this.logger.error(`Python script not found in any of: ${possiblePaths.join(', ')}`);
    }
    return found || null;
  }
}
