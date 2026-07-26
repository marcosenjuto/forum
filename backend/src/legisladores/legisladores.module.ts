import { Module } from '@nestjs/common';
import { LegisladoresService } from './legisladores.service';
import { LegisladoresController } from './legisladores.controller';

@Module({
  controllers: [LegisladoresController],
  providers: [LegisladoresService],
})
export class LegisladoresModule {}