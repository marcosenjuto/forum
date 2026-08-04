import { Controller, Get, Param, ParseIntPipe, Query, NotFoundException } from '@nestjs/common';
import { LeyesService } from './leyes.service';
import { QueryLeyesDto } from './dto/query-leyes.dto';

@Controller('leyes')
export class LeyesController {
  constructor(private readonly leyesService: LeyesService) {}

  @Get('selector')
  findForSelector() {
    return this.leyesService.findForSelector();
  }

  @Get()
  findAll(@Query() query: QueryLeyesDto) {
    return this.leyesService.findAll(query);
  }

  @Get(':id')
  async findOne(@Param('id', ParseIntPipe) id: number) {
    const ley = await this.leyesService.findOne(id);
    if (!ley) throw new NotFoundException('Ley no encontrada');
    return ley;
  }

  @Get(':id/votos')
  findVotos(
    @Param('id', ParseIntPipe) id: number,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
    @Query('valor') valor?: string,
  ) {
    return this.leyesService.findVotos(id, page || 1, limit || 50, valor);
  }

  @Get(':id/intervenciones')
  findIntervenciones(
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.leyesService.findIntervenciones(id);
  }
}