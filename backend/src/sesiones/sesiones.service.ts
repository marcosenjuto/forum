import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Camara } from '@prisma/client';

@Injectable()
export class SesionesService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(page = 1, limit = 20, camara?: Camara, periodo?: number) {
    const skip = (page - 1) * limit;
    const where: any = {};
    if (camara) where.camara = camara;
    if (periodo) where.periodo = periodo;

    const [data, total] = await Promise.all([
      this.prisma.sesion.findMany({
        where,
        include: { _count: { select: { leyes: true } } },
        skip,
        take: limit,
        orderBy: { fecha: 'desc' },
      }),
      this.prisma.sesion.count({ where }),
    ]);

    return {
      data,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async findOne(id: number) {
    return this.prisma.sesion.findUnique({
      where: { id },
      include: { leyes: { select: { id: true, titulo: true, fecha: true, tipo: true } } },
    });
  }
}