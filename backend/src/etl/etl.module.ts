import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { EtlService } from './etl.service';
import { EtlController } from './etl.controller';
import { CkanClientService } from './ckan-client.service';
import { ScraperService } from './scraper.service';

@Module({
  imports: [HttpModule],
  providers: [EtlService, CkanClientService, ScraperService],
  controllers: [EtlController],
  exports: [EtlService],
})
export class EtlModule {}