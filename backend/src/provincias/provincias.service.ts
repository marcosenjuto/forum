import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class ProvinciasService {
  constructor(private readonly prisma: PrismaService) {}

  findAll() {
    return this.prisma.provincia.findMany({
      include: { _count: { select: { legisladores: { where: { fechaFin: null } } } } },
      orderBy: { nombre: 'asc' },
    });
  }

  findOne(id: number) {
    return this.prisma.provincia.findUnique({
      where: { id },
      include: { _count: { select: { legisladores: { where: { fechaFin: null } } } } },
    });
  }
}