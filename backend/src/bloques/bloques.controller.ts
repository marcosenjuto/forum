import { Controller, Get, Param, ParseIntPipe, Query, NotFoundException } from '@nestjs/common';
import { BloquesService } from './bloques.service';
import { Camara } from '@prisma/client';

@Controller('bloques')
export class BloquesController {
  constructor(private readonly bloquesService: BloquesService) {}

  @Get()
  findAll(@Query('camara') camara?: Camara, @Query('anio') anio?: number) {
    const anioNum = anio ? Number(anio) : undefined;
    return this.bloquesService.findAll(camara, anioNum);
  }

  @Get(':id/stats')
  async getStats(@Param('id', ParseIntPipe) id: number) {
    const stats = await this.bloquesService.getStats(id);
    if (!stats) throw new NotFoundException('Bloque no encontrado');
    return stats;
  }

  @Get(':id')
  async findOne(@Param('id', ParseIntPipe) id: number) {
    const bloque = await this.bloquesService.findOne(id);
    if (!bloque) throw new NotFoundException('Bloque no encontrado');
    return bloque;
  }
}