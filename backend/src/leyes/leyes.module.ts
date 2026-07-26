import { Module } from '@nestjs/common';
import { LeyesService } from './leyes.service';
import { LeyesController } from './leyes.controller';

@Module({
  controllers: [LeyesController],
  providers: [LeyesService],
})
export class LeyesModule {}