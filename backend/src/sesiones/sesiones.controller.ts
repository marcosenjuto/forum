import { Controller, Get, Param, ParseIntPipe, Query, NotFoundException } from '@nestjs/common';
import { SesionesService } from './sesiones.service';
import { Camara } from '@prisma/client';

@Controller('sesiones')
export class SesionesController {
  constructor(private readonly sesionesService: SesionesService) {}

  @Get()
  findAll(
    @Query('page') page?: number,
    @Query('limit') limit?: number,
    @Query('camara') camara?: Camara,
    @Query('periodo') periodo?: number,
  ) {
    return this.sesionesService.findAll(page || 1, limit || 20, camara, periodo);
  }

  @Get(':id')
  async findOne(@Param('id', ParseIntPipe) id: number) {
    const sesion = await this.sesionesService.findOne(id);
    if (!sesion) throw new NotFoundException('Sesión no encontrada');
    return sesion;
  }
}