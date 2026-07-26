import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class FavoritosService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(userId: number) {
    return this.prisma.favorito.findMany({
      where: { usuarioId: userId },
      include: {
        legislador: { include: { provincia: true, bloque: true } },
        ley: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async toggle(userId: number, tipo: 'LEGISLADOR' | 'LEY', targetId: number) {
    const existing = await this.prisma.favorito.findFirst({
      where: {
        usuarioId: userId,
        legisladorId: tipo === 'LEGISLADOR' ? targetId : null,
        leyId: tipo === 'LEY' ? targetId : null,
      },
    });

    if (existing) {
      await this.prisma.favorito.delete({ where: { id: existing.id } });
      return { favorited: false };
    }

    // Verify target exists
    if (tipo === 'LEGISLADOR') {
      const leg = await this.prisma.legislador.findUnique({ where: { id: targetId } });
      if (!leg) throw new NotFoundException('Legislador no encontrado');
    } else {
      const ley = await this.prisma.ley.findUnique({ where: { id: targetId } });
      if (!ley) throw new NotFoundException('Ley no encontrada');
    }

    await this.prisma.favorito.create({
      data: {
        usuarioId: userId,
        legisladorId: tipo === 'LEGISLADOR' ? targetId : null,
        leyId: tipo === 'LEY' ? targetId : null,
        tipo,
      },
    });

    return { favorited: true };
  }
}