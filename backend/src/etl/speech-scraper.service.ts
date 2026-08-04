import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { PdfScraperService } from './pdf-scraper.service';
import * as path from 'path';

interface RawSpeech {
  speaker: string;
  title: string;
  text: string;
  page: number;
  od: string | null;
  source: string;
}

/**
 * Extracts debate speeches from session diary PDFs,
 * matches speakers to legislators and O.D. references to leyes,
 * and persists to the intervenciones table.
 */
@Injectable()
export class SpeechScraperService {
  private readonly logger = new Logger(SpeechScraperService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly pdfScraper: PdfScraperService,
  ) {}

  /**
   * Process a single PDF: extract speeches, match, persist.
   */
  async processSinglePdf(pdfPath: string): Promise<{ extracted: number; persisted: number; matched: number }> {
    const absolutePath = path.resolve(pdfPath);
    const filename = path.basename(absolutePath);

    // 1. Extract speeches via Python
    const speeches = await this.extractSpeeches(absolutePath);
    this.logger.log(`Extracted ${speeches.length} speeches from ${filename}`);

    if (speeches.length === 0) return { extracted: 0, persisted: 0, matched: 0 };

    // 2. Match speakers to legislators
    const { matched, unmatched } = await this.matchSpeakers(speeches);
    this.logger.log(`Matched ${matched}/${speeches.length} speakers`);

    // 3. Match O.D. references to leyes
    await this.matchLeyes(speeches);

    // 4. Persist
    const persisted = await this.persistSpeeches(speeches, filename);
    this.logger.log(`Persisted ${persisted} intervenciones`);

    return { extracted: speeches.length, persisted, matched };
  }

  private async extractSpeeches(pdfPath: string): Promise<RawSpeech[]> {
    // Use extract_speeches.py (not extract_votaciones.py)
    const scriptPath = '/app/scripts/extract_speeches.py';

    const { execFile } = require('child_process');
    const { promisify } = require('util');
    const execFileAsync = promisify(execFile);

    try {
      const { stdout, stderr } = await execFileAsync(
        'python3',
        [scriptPath, pdfPath],
        { maxBuffer: 1024 * 1024 * 100, timeout: 300000 },
      );

      if (stderr) {
        stderr.split('\n').forEach((line: string) => {
          if (line.trim()) this.logger.log(`[Python] ${line}`);
        });
      }

      return JSON.parse(stdout.trim() || '[]');
    } catch (error: any) {
      if (error.stdout) {
        try {
          return JSON.parse(error.stdout.trim() || '[]');
        } catch {}
      }
      this.logger.error(`Speech extraction failed: ${error.message}`);
      return [];
    }
  }

  private async matchSpeakers(speeches: RawSpeech[]): Promise<{ matched: number; unmatched: string[] }> {
    // Load all legislators into a name cache (same logic as ETL)
    const legisladores = await this.prisma.legislador.findMany({
      select: { id: true, apellido: true, nombre: true },
    });

    const nameToId = new Map<string, number>();
    for (const l of legisladores) {
      const strip = (s: string) =>
        s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim();
      const nn = `${strip(l.apellido)} ${strip(l.nombre)}`.replace(/\s+/g, ' ');
      nameToId.set(nn, l.id);
    }

    let matched = 0;
    const unmatched = new Set<string>();

    for (const s of speeches) {
      const speaker = s.speaker;

      // Try exact match first
      if (nameToId.has(speaker)) {
        (s as any).legisladorId = nameToId.get(speaker);
        (s as any).nombreSpeaker = null;
        matched++;
        continue;
      }

      // Try prefix match with full first word(s) as apellido.
      // Handles compound surnames: "CORREA LLANO" should match "Correa Llano" not "Correa".
      // Iterate from longest apellido candidate to shortest to prefer specific matches
      // (e.g., "CORREA LLANO" before "CORREA", avoiding false match with "CORREA Walter").
      const parts = speaker.split(' ');
      let found = false;

      for (let wordCount = Math.min(3, parts.length); wordCount >= 1; wordCount--) {
        const apellidoCandidate = parts.slice(0, wordCount).join(' ');
        for (const [dbName, id] of nameToId) {
          const dbParts = dbName.split(' ');
          if (dbParts.length < wordCount) continue;
          // First N words of DB must match the apellidoCandidate
          let match = true;
          for (let i = 0; i < wordCount; i++) {
            if (dbParts[i] !== apellidoCandidate.split(' ')[i]) {
              match = false;
              break;
            }
          }
          if (match) {
            (s as any).legisladorId = id;
            (s as any).nombreSpeaker = null;
            matched++;
            found = true;
            break;
          }
        }
        if (found) break;
      }

      if (!found) {
        // Presidente / Secretario / unmatched → keep raw name for display
        (s as any).legisladorId = null;
        const title = (s as any).title || '';
        const displayName = title ? `${title} ${speaker}` : speaker;
        (s as any).nombreSpeaker = displayName;
        unmatched.add(speaker);
      }
    }

    if (unmatched.size > 0) {
      this.logger.warn(`Speeches without legislator (will show as "${unmatched.size} role-based entries"): ${[...unmatched].slice(0, 5).join(', ')}`);
    }

    return { matched, unmatched: [...unmatched] };
  }

  private async matchLeyes(speeches: RawSpeech[]): Promise<void> {
    // Load leyes with O.D. references
    const leyes = await this.prisma.ley.findMany({
      where: {
        titulo: { contains: 'O.D.' },
      },
      select: { id: true, titulo: true },
    });

    const odToLeyId = new Map<string, number>();
    for (const l of leyes) {
      const match = l.titulo.match(/O\.?\s*D\.?\s*(\d+)/i);
      if (match) {
        odToLeyId.set(`O.D. ${match[1]}`, l.id);
      }
    }

    for (const s of speeches) {
      if (s.od && odToLeyId.has(s.od)) {
        (s as any).leyId = odToLeyId.get(s.od);
      } else {
        (s as any).leyId = null;
      }
    }
  }

  private async persistSpeeches(speeches: RawSpeech[], source: string): Promise<number> {
    // Bulk insert ALL speeches (with or without matched legislator).
    // Presidencia/Secretaría speeches have legisladorId=null but keep nombreSpeaker for display.
    const data = speeches.map((s: any, i: number) => ({
      legisladorId: s.legisladorId || null,
      leyId: s.leyId || null,
      texto: s.text,
      pagina: s.page,
      ordenDia: s.od || null,
      fuente: source,
      nombreSpeaker: s.nombreSpeaker || null,
      externoId: `speech-${source.replace('.pdf', '')}-${s.page}-${i}`,
    }));

    let total = 0;
    for (let i = 0; i < data.length; i += 5000) {
      const batch = data.slice(i, i + 5000);
      const result = await this.prisma.intervencion.createMany({
        data: batch,
        skipDuplicates: true,
      });
      total += result.count;
    }

    return total;
  }
}