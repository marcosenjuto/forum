import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Camara } from '@prisma/client';

@Injectable()
export class BloquesService {
  constructor(private readonly prisma: PrismaService) {}

  findAll(camara?: Camara, anio?: number) {
    const legisladorWhere: any = { fechaFin: null };

    if (anio) {
      // Count only legislators active during that year
      legisladorWhere.AND = [
        { fechaInicio: { lte: new Date(anio, 11, 31) } },
        {
          OR: [
            { fechaFin: null },
            { fechaFin: { gte: new Date(anio, 0, 1) } },
          ],
        },
      ];
      delete legisladorWhere.fechaFin;
    }

    return this.prisma.bloque.findMany({
      where: camara ? { camara } : undefined,
      include: { _count: { select: { legisladores: { where: legisladorWhere } } } },
      orderBy: { nombre: 'asc' },
    });
  }

  findOne(id: number) {
    return this.prisma.bloque.findUnique({
      where: { id },
      include: { _count: { select: { legisladores: { where: { fechaFin: null } } } } },
    });
  }

  async getStats(id: number) {
    const bloque = await this.prisma.bloque.findUnique({
      where: { id },
      include: {
        legisladores: {
          select: { id: true, nombre: true, apellido: true, fotoUrl: true, provincia: { select: { nombre: true } } },
          orderBy: { apellido: 'asc' },
        },
      },
    });
    if (!bloque) return null;

    const legisladorIds = bloque.legisladores.map((l) => l.id);

    // Vote breakdown for this block
    const votosStats = await this.prisma.voto.groupBy({
      by: ['valor'],
      where: { legisladorId: { in: legisladorIds } },
      _count: true,
    });

    const totalVotos = votosStats.reduce((sum, s) => sum + s._count, 0);
    const afirmativos = votosStats.find((s) => s.valor === 'AFIRMATIVO')?._count || 0;
    const negativos = votosStats.find((s) => s.valor === 'NEGATIVO')?._count || 0;
    const abstenciones = votosStats.find((s) => s.valor === 'ABSTENCION')?._count || 0;
    const ausentes = votosStats.find((s) => s.valor === 'AUSENTE')?._count || 0;

    // Leyes where this block voted (distinct)
    const leyesVotadas = await this.prisma.voto.findMany({
      where: { legisladorId: { in: legisladorIds } },
      select: { leyId: true },
      distinct: ['leyId'],
    });
    const leyIds = leyesVotadas.map((l) => l.leyId);

    // Similarity with other blocks
    const otrosBloques = await this.prisma.bloque.findMany({
      where: { id: { not: id }, camara: bloque.camara },
      include: { legisladores: { select: { id: true } } },
    });

    const similitudes: Array<{ bloqueId: number; nombre: string; color: string; similitud: number }> = [];

    for (const otro of otrosBloques) {
      const otrosIds = otro.legisladores.map((l) => l.id);
      if (otrosIds.length === 0) continue;

      // For each law, determine majority vote for both blocks
      let coincidencias = 0;
      let totalComparadas = 0;

      for (const leyId of leyIds) {
        const votosBloque = await this.prisma.voto.findMany({
          where: { leyId, legisladorId: { in: legisladorIds } },
          select: { valor: true },
        });
        const votosOtro = await this.prisma.voto.findMany({
          where: { leyId, legisladorId: { in: otrosIds } },
          select: { valor: true },
        });

        if (votosBloque.length === 0 || votosOtro.length === 0) continue;
        totalComparadas++;

        const mayoriaBloque = getMayoria(votosBloque.map((v) => v.valor));
        const mayoriaOtro = getMayoria(votosOtro.map((v) => v.valor));
        if (mayoriaBloque && mayoriaOtro && mayoriaBloque === mayoriaOtro) {
          coincidencias++;
        }
      }

      if (totalComparadas > 0) {
        similitudes.push({
          bloqueId: otro.id,
          nombre: otro.nombre,
          color: otro.color,
          similitud: Math.round((coincidencias / totalComparadas) * 100),
        });
      }
    }

    similitudes.sort((a, b) => b.similitud - a.similitud);

    return {
      bloque: { id: bloque.id, nombre: bloque.nombre, color: bloque.color },
      legisladores: bloque.legisladores,
      stats: {
        totalVotos,
        afirmativos,
        negativos,
        abstenciones,
        ausentes,
        presentismo: totalVotos > 0
          ? ((totalVotos - ausentes) / totalVotos * 100).toFixed(1)
          : '0',
        leyesVotadas: leyIds.length,
      },
      similitudes,
    };
  }
}

function getMayoria(valores: string[]): string | null {
  const counts: Record<string, number> = {};
  for (const v of valores) {
    if (v === 'AUSENTE' || v === 'PRESIDENTE') continue;
    counts[v] = (counts[v] || 0) + 1;
  }
  let max = 0;
  let mayoria: string | null = null;
  for (const [k, c] of Object.entries(counts)) {
    if (c > max) { max = c; mayoria = k; }
  }
  return mayoria;
}