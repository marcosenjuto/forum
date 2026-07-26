import { Controller, Post, Get, UseGuards } from '@nestjs/common';
import { EtlService, EtlStats } from './etl.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { Rol } from '@prisma/client';

@Controller('admin/etl')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Rol.ADMIN)
export class EtlController {
  constructor(private readonly etlService: EtlService) {}

  @Post('trigger')
  async trigger(): Promise<{ message: string; stats: EtlStats }> {
    const stats = await this.etlService.runFullEtl();
    return { message: 'ETL completed', stats };
  }

  @Get('status')
  getStatus(): ReturnType<EtlService['getStatus']> {
    return this.etlService.getStatus();
  }
}