import { Controller, Get, Param, ParseIntPipe, NotFoundException } from '@nestjs/common';
import { ProvinciasService } from './provincias.service';

@Controller('provincias')
export class ProvinciasController {
  constructor(private readonly provinciasService: ProvinciasService) {}

  @Get()
  findAll() {
    return this.provinciasService.findAll();
  }

  @Get(':id')
  async findOne(@Param('id', ParseIntPipe) id: number) {
    const provincia = await this.provinciasService.findOne(id);
    if (!provincia) throw new NotFoundException('Provincia no encontrada');
    return provincia;
  }
}