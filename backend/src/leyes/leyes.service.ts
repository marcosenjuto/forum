import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { QueryLeyesDto } from './dto/query-leyes.dto';
import { Prisma } from '@prisma/client';

@Injectable()
export class LeyesService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(query: QueryLeyesDto) {
    const { page = 1, limit = 20, anio, tipo, search } = query;
    const skip = (page - 1) * limit;

    const where: Prisma.LeyWhereInput = { camara: 'DIPUTADOS' };
    if (anio) where.anio = anio;
    if (tipo) where.tipo = tipo;
    if (search) {
      where.titulo = { contains: search, mode: 'insensitive' };
    }

    const [data, total] = await Promise.all([
      this.prisma.ley.findMany({
        where,
        include: { sesion: { select: { id: true, fecha: true, tipo: true } } },
        skip,
        take: limit,
        orderBy: { fecha: 'desc' },
      }),
      this.prisma.ley.count({ where }),
    ]);

    return {
      data,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async findOne(id: number) {
    const ley = await this.prisma.ley.findUnique({
      where: { id },
      include: { sesion: true },
    });
    if (!ley) return null;

    const votosPorBloque = await this.prisma.voto.groupBy({
      by: ['valor'],
      where: { leyId: id },
      _count: true,
    });

    return { ...ley, votosResumen: votosPorBloque };
  }

  async findVotos(leyId: number, page = 1, limit = 50, valor?: string) {
    const skip = (page - 1) * limit;
    const where: Prisma.VotoWhereInput = { leyId };
    if (valor) where.valor = valor as any;

    const [data, total] = await Promise.all([
      this.prisma.voto.findMany({
        where,
        include: {
          legislador: { select: { id: true, nombre: true, apellido: true, bloque: true, provincia: true } },
        },
        skip,
        take: limit,
      }),
      this.prisma.voto.count({ where }),
    ]);

    return {
      data,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  /**
   * Get all speeches (intervenciones) for a ley, ordered by page.
   * Includes legislador data for hover highlight in the hemiciclo.
   * Presidencial speeches (legisladorId=null) keep their nombreSpeaker.
   */
  async findIntervenciones(leyId: number) {
    return this.prisma.intervencion.findMany({
      where: { leyId },
      include: {
        legislador: {
          select: { id: true, nombre: true, apellido: true, fotoUrl: true },
        },
      },
      orderBy: [{ pagina: 'asc' }, { id: 'asc' }],
    });
  }

  /** Lightweight endpoint for dropdown selectors — only leyes with votes */
  async findForSelector() {
    // Get distinct leyIds that have votes
    const votedLeyIds = await this.prisma.voto.findMany({
      select: { leyId: true },
      distinct: ['leyId'],
    });
    const ids = votedLeyIds.map((v) => v.leyId);

    const leyes = await this.prisma.ley.findMany({
      where: { camara: 'DIPUTADOS', id: { in: ids } },
      select: { id: true, titulo: true, anio: true },
      orderBy: { fecha: 'desc' },
    });
    return leyes;
  }
}