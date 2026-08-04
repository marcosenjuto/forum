import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { EtlService } from './etl.service';
import { EtlController } from './etl.controller';
import { CkanClientService } from './ckan-client.service';
import { PdfScraperService } from './pdf-scraper.service';
import { SpeechScraperService } from './speech-scraper.service';
import { ScraperService } from './scraper.service';

@Module({
  imports: [HttpModule],
  providers: [EtlService, CkanClientService, PdfScraperService, SpeechScraperService, ScraperService],
  controllers: [EtlController],
  exports: [EtlService],
})
export class EtlModule {}