import { Controller, Post, Get, UseGuards, Query } from '@nestjs/common';
import { EtlService, EtlStats } from './etl.service';
import { SpeechScraperService } from './speech-scraper.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { Rol } from '@prisma/client';

@Controller('admin/etl')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Rol.ADMIN)
export class EtlController {
  constructor(
    private readonly etlService: EtlService,
    private readonly speechScraper: SpeechScraperService,
  ) {}

  @Post('trigger')
  async trigger(): Promise<{ message: string; stats: EtlStats }> {
    const stats = await this.etlService.runFullEtl();
    return { message: 'ETL completed', stats };
  }

  /**
   * Process a single PDF end-to-end for testing.
   * Pass ?pdf=/data/pdf/diario_202605203.pdf
   */
  @Post('single-pdf')
  async processSinglePdf(
    @Query('pdf') pdfPath: string,
  ): Promise<{ message: string; stats: EtlStats }> {
    if (!pdfPath) {
      return { message: 'Missing ?pdf= parameter', stats: this.etlService.getStatus().stats };
    }
    const stats = await this.etlService.processSinglePdf(pdfPath);
    return { message: 'Single PDF processed', stats };
  }

  /**
   * Process ALL PDFs in the configured PDF_DIR — PDF scraping only, no CKAN.
   */
  @Post('all-pdfs')
  async processAllPdfs(): Promise<{ message: string; stats: EtlStats }> {
    const pdfDir = process.env.PDF_DIR || '/data/pdf';
    const stats = await this.etlService.processAllPdfs(pdfDir);
    return { message: 'All PDFs processed', stats };
  }

  @Get('status')
  getStatus(): ReturnType<EtlService['getStatus']> {
    return this.etlService.getStatus();
  }

  /**
   * Extract speeches from a single PDF, match to legislators and leyes, persist.
   */
  @Post('speeches')
  async extractSpeeches(
    @Query('pdf') pdfPath: string,
  ): Promise<{ message: string; result: any }> {
    if (!pdfPath) {
      return { message: 'Missing ?pdf= parameter', result: null };
    }
    const result = await this.speechScraper.processSinglePdf(pdfPath);
    return { message: 'Speeches extracted', result };
  }
}