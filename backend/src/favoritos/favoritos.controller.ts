import { Controller, Get, Post, Param, ParseIntPipe, UseGuards } from '@nestjs/common';
import { FavoritosService } from './favoritos.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';

@Controller('favoritos')
@UseGuards(JwtAuthGuard)
export class FavoritosController {
  constructor(private readonly favoritosService: FavoritosService) {}

  @Get()
  findAll(@CurrentUser() user: { id: number }) {
    return this.favoritosService.findAll(user.id);
  }

  @Post('legislador/:id')
  toggleLegislador(
    @CurrentUser() user: { id: number },
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.favoritosService.toggle(user.id, 'LEGISLADOR', id);
  }

  @Post('ley/:id')
  toggleLey(
    @CurrentUser() user: { id: number },
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.favoritosService.toggle(user.id, 'LEY', id);
  }
}