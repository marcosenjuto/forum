import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { QueryLegisladoresDto } from './dto/query-legisladores.dto';
import { Prisma } from '@prisma/client';

@Injectable()
export class LegisladoresService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(query: QueryLegisladoresDto) {
    const { page = 1, limit = 20, provinciaId, bloqueId, search, incluirHistoricos, anio } = query;
    const skip = (page - 1) * limit;

    const where: Prisma.LegisladorWhereInput = { camara: 'DIPUTADOS' };

    if (anio) {
      // Filter legislators active during that year:
      // started on or before Dec 31 of that year, and not finished or finished on or after Jan 1
      where.AND = [
        { fechaInicio: { lte: new Date(anio, 11, 31) } },
        {
          OR: [
            { fechaFin: null },
            { fechaFin: { gte: new Date(anio, 0, 1) } },
          ],
        },
      ];
    } else if (!incluirHistoricos) {
      where.fechaFin = null;
    }

    if (provinciaId) where.provinciaId = provinciaId;
    if (bloqueId) where.bloqueId = bloqueId;
    if (search) {
      where.OR = [
        { nombre: { contains: search, mode: 'insensitive' } },
        { apellido: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [data, total] = await Promise.all([
      this.prisma.legislador.findMany({
        where,
        include: { provincia: true, bloque: true },
        skip,
        take: limit,
        orderBy: { apellido: 'asc' },
      }),
      this.prisma.legislador.count({ where }),
    ]);

    return {
      data,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async findOne(id: number) {
    const legislador = await this.prisma.legislador.findUnique({
      where: { id },
      include: { provincia: true, bloque: true },
    });
    if (!legislador) return null;

    const stats = await this.prisma.voto.groupBy({
      by: ['valor'],
      where: { legisladorId: id },
      _count: true,
    });

    const totalVotos = stats.reduce((sum, s) => sum + s._count, 0);
    const afirmativos = stats.find((s) => s.valor === 'AFIRMATIVO')?._count || 0;
    const negativos = stats.find((s) => s.valor === 'NEGATIVO')?._count || 0;
    const abstenciones = stats.find((s) => s.valor === 'ABSTENCION')?._count || 0;
    const ausentes = stats.find((s) => s.valor === 'AUSENTE')?._count || 0;

    const fechaInicio = legislador.fechaInicio ? new Date(legislador.fechaInicio) : null;
    const aniosTrabajando = fechaInicio
      ? Math.max(0, new Date().getFullYear() - fechaInicio.getFullYear())
      : 0;

    return {
      ...legislador,
      stats: {
        totalVotos,
        afirmativos,
        negativos,
        abstenciones,
        ausentes,
        presentismo: totalVotos > 0 ? ((totalVotos - ausentes) / totalVotos * 100).toFixed(1) : 0,
        aniosTrabajando,
        proyectosPresentados: totalVotos,
      },
    };
  }

  async findVotos(legisladorId: number, page = 1, limit = 20, anio?: number) {
    const skip = (page - 1) * limit;
    const where: Prisma.VotoWhereInput = { legisladorId };
    if (anio) {
      where.ley = { anio };
    }

    const [data, total] = await Promise.all([
      this.prisma.voto.findMany({
        where,
        include: { ley: { select: { id: true, titulo: true, fecha: true, tipo: true, anio: true } } },
        skip,
        take: limit,
        orderBy: { ley: { fecha: 'desc' } },
      }),
      this.prisma.voto.count({ where }),
    ]);

    return {
      data,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }
}