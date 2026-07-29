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
   * Process all PDFs in a directory and extract all votaciones.
   * Delegates to Python script for PDF parsing.
   */
  async scrapeAllPdfs(pdfDir: string): Promise<RawVotacion[]> {
    const absoluteDir = path.resolve(pdfDir);
    if (!fs.existsSync(absoluteDir)) {
      this.logger.warn(`PDF directory not found: ${absoluteDir}`);
      return [];
    }

    // Path to the Python script — check multiple locations
    const possiblePaths = [
      path.join(__dirname, '..', '..', 'scripts', 'extract_votaciones.py'), // local dev
      '/app/scripts/extract_votaciones.py', // Docker container
      path.resolve(process.cwd(), 'scripts', 'extract_votaciones.py'), // cwd-based
    ];
    
    const scriptPath = possiblePaths.find(p => fs.existsSync(p));
    if (!scriptPath) {
      this.logger.error(`Python script not found in any of: ${possiblePaths.join(', ')}`);
      return [];
    }

    this.logger.log(`Running PDF extractor: python3 ${scriptPath} ${absoluteDir}`);

    try {
      // Run the Python script and capture JSON output from stdout
      const { stdout, stderr } = await execFileAsync(
        'python3',
        [scriptPath, absoluteDir],
        {
          maxBuffer: 1024 * 1024 * 500, // 500MB buffer for large JSON output
          timeout: 600000, // 10 minutes timeout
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
      this.logger.error(`PDF scraper failed: ${error}`);
      if (error.stderr) {
        this.logger.error(`[Python stderr] ${error.stderr}`);
      }
      return [];
    }
  }
}
