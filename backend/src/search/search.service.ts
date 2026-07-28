import { Injectable, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class SearchService {
  constructor(private readonly prisma: PrismaService) {}

  async search(q: string) {
    if (!q || q.length < 3) {
      throw new BadRequestException('La búsqueda debe tener al menos 3 caracteres');
    }

    const [legisladores, leyes] = await Promise.all([
      this.prisma.legislador.findMany({
        where: {
          camara: 'DIPUTADOS',
          fechaFin: null,
          OR: [
            { nombre: { contains: q, mode: 'insensitive' } },
            { apellido: { contains: q, mode: 'insensitive' } },
          ],
        },
        include: { provincia: true, bloque: true },
        take: 10,
      }),
      this.prisma.ley.findMany({
        where: {
          camara: 'DIPUTADOS',
          titulo: { contains: q, mode: 'insensitive' },
        },
        take: 10,
        orderBy: { fecha: 'desc' },
      }),
    ]);

    return { legisladores, leyes };
  }
}