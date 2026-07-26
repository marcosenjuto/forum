import { Controller, Get, Param, ParseIntPipe, Query, NotFoundException } from '@nestjs/common';
import { LegisladoresService } from './legisladores.service';
import { QueryLegisladoresDto } from './dto/query-legisladores.dto';

@Controller('legisladores')
export class LegisladoresController {
  constructor(private readonly legisladoresService: LegisladoresService) {}

  @Get()
  findAll(@Query() query: QueryLegisladoresDto) {
    return this.legisladoresService.findAll(query);
  }

  @Get(':id')
  async findOne(@Param('id', ParseIntPipe) id: number) {
    const legislador = await this.legisladoresService.findOne(id);
    if (!legislador) throw new NotFoundException('Legislador no encontrado');
    return legislador;
  }

  @Get(':id/votos')
  async findVotos(
    @Param('id', ParseIntPipe) id: number,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
    @Query('anio') anio?: number,
  ) {
    return this.legisladoresService.findVotos(id, page || 1, limit || 20, anio);
  }
}