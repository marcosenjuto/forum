import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CkanClientService, RawDiputado, RawBloque, RawVotacion, RawProyecto, RawSesion } from './ckan-client.service';
import { PdfScraperService } from './pdf-scraper.service';
import { ValorVoto } from '@prisma/client';

// ─── Mandate inference for ghost legislators ───

interface MandatePeriod {
  start: Date;
  end: Date;
}

/** Generate Argentine deputy mandate periods (Dec 10 → Dec 9, 4-year terms, odd election years) */
function generateMandatePeriods(fromYear: number, toYear: number): MandatePeriod[] {
  const periods: MandatePeriod[] = [];
  for (let year = fromYear; year <= toYear; year++) {
    if (year % 2 === 0) continue;
    periods.push({
      start: new Date(year, 11, 10),       // Dec 10
      end: new Date(year + 4, 11, 9, 23, 59, 59), // Dec 9, 4 years later
    });
  }
  return periods;
}

/** Infer fechaInicio/fechaFin from vote dates by mapping to mandate periods */
function inferMandateFromVoteDates(
  voteDates: Date[],
  periods: MandatePeriod[],
): { fechaInicio: Date; fechaFin: Date | null } {
  if (voteDates.length === 0) {
    return { fechaInicio: new Date('2000-01-01'), fechaFin: new Date('2000-01-02') };
  }
  const sorted = [...voteDates].sort((a, b) => a.getTime() - b.getTime());
  const minDate = sorted[0];
  const maxDate = sorted[sorted.length - 1];

  let fechaInicio = new Date('2000-01-01');
  for (const p of periods) {
    if (minDate >= p.start && minDate <= p.end) {
      fechaInicio = p.start;
      break;
    }
  }

  let fechaFin: Date | null = null;
  for (const p of periods) {
    if (maxDate >= p.start && maxDate <= p.end) {
      fechaFin = p.end;
      break;
    }
  }

  return { fechaInicio, fechaFin };
}

export interface EtlStats {
  legisladoresCreated: number;
  legisladoresUpdated: number;
  bloquesCreated: number;
  bloquesUpdated: number;
  provinciasCreated: number;
  leyesCreated: number;
  leyesUpdated: number;
  sesionesCreated: number;
  sesionesUpdated: number;
  votosCreated: number;
  votosUpdated: number;
}

@Injectable()
export class EtlService {
  private readonly logger = new Logger(EtlService.name);
  private currentJob: { status: 'IDLE' | 'RUNNING' | 'COMPLETED' | 'FAILED'; stats: EtlStats; error?: string; startedAt?: Date; completedAt?: Date } = {
    status: 'IDLE',
    stats: this.emptyStats(),
  };

  // Cache for name-based lookups
  private legisladorByName = new Map<string, number>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly ckan: CkanClientService,
    private readonly pdfScraper: PdfScraperService,
  ) {}

  private emptyStats(): EtlStats {
    return {
      legisladoresCreated: 0, legisladoresUpdated: 0,
      bloquesCreated: 0, bloquesUpdated: 0,
      provinciasCreated: 0,
      leyesCreated: 0, leyesUpdated: 0,
      sesionesCreated: 0, sesionesUpdated: 0,
      votosCreated: 0, votosUpdated: 0,
    };
  }

  getStatus() {
    return this.currentJob;
  }

  /**
   * Process a single PDF end-to-end: extract → upsert leyes → upsert votos.
   * Used for testing the PDF scraping pipeline before scaling to all PDFs.
   */
  async processSinglePdf(pdfPath: string): Promise<EtlStats> {
    const stats = this.emptyStats();
    this.legisladorByName.clear();

    // Prime the name cache from existing legislators in DB
    const existingLegisladores = await this.prisma.legislador.findMany({
      select: { id: true, nombre: true, apellido: true },
    });
    for (const l of existingLegisladores) {
      const nn = this.normalizeLegisladorNombre(l.apellido, l.nombre);
      this.legisladorByName.set(nn, l.id);
    }
    this.logger.log(`Primed name cache with ${this.legisladorByName.size} legislators`);

    // Extract votes from PDF
    const votaciones = await this.pdfScraper.scrapeSinglePdf(pdfPath);
    this.logger.log(`Single PDF: extracted ${votaciones.length} votes`);

    if (votaciones.length === 0) return stats;

    // Upsert leyes from voting headers
    await this.upsertLeyesFromVotaciones(votaciones);
    stats.leyesCreated = this.currentJob.stats.leyesCreated;
    stats.leyesUpdated = this.currentJob.stats.leyesUpdated;

    // Upsert votos
    await this.upsertVotos(votaciones);
    stats.votosCreated = this.currentJob.stats.votosCreated;
    stats.legisladoresCreated = this.currentJob.stats.legisladoresCreated;

    return stats;
  }

  /**
   * Process all PDFs in the configured directory — PDF scraping only, no CKAN.
   * Uses Python script to batch-process all PDFs at once.
   */
  async processAllPdfs(pdfDir: string): Promise<EtlStats> {
    const stats = this.emptyStats();
    this.legisladorByName.clear();

    // Prime the name cache from existing legislators
    const existingLegisladores = await this.prisma.legislador.findMany({
      select: { id: true, nombre: true, apellido: true },
    });
    for (const l of existingLegisladores) {
      const nn = this.normalizeLegisladorNombre(l.apellido, l.nombre);
      this.legisladorByName.set(nn, l.id);
    }
    this.logger.log(`Primed name cache with ${this.legisladorByName.size} legislators`);

    // Extract all votes from all PDFs
    const votaciones = await this.pdfScraper.scrapeAllPdfs(pdfDir);
    this.logger.log(`All PDFs: extracted ${votaciones.length} votes`);

    if (votaciones.length === 0) {
      this.logger.error('No votes extracted from PDFs');
      return stats;
    }

    // Upsert leyes from voting headers
    await this.upsertLeyesFromVotaciones(votaciones);
    stats.leyesCreated = this.currentJob.stats.leyesCreated;
    stats.leyesUpdated = this.currentJob.stats.leyesUpdated;

    // Upsert votos
    await this.upsertVotos(votaciones);
    stats.votosCreated = this.currentJob.stats.votosCreated;
    stats.legisladoresCreated = this.currentJob.stats.legisladoresCreated;

    return stats;
  }

  async runFullEtl(): Promise<EtlStats> {
    if (this.currentJob.status === 'RUNNING') {
      throw new Error('ETL already running');
    }

    this.currentJob = { status: 'RUNNING', stats: this.emptyStats(), startedAt: new Date() };
    this.legisladorByName.clear();
    this.logger.log('Starting full ETL...');

    try {
      // 1. Fetch raw data
      const [diputados, bloques, votaciones, proyectos, sesiones] = await Promise.all([
        this.ckan.fetchDiputados(),
        this.ckan.fetchBloques(),
        this.ckan.fetchVotaciones(),
        this.ckan.fetchProyectos(),
        this.ckan.fetchSesiones(),
      ]);

      this.logger.log(`Fetched: ${diputados.length} diputados, ${bloques.length} bloques, ${votaciones.length} votos, ${proyectos.length} proyectos, ${sesiones.length} sesiones`);

      // 2. Upsert provincias, bloques, legisladores
      await this.upsertProvincias(diputados);
      await this.upsertBloques(bloques);
      await this.upsertLegisladores(diputados);

      // 3. Upsert sesiones
      await this.upsertSesiones(sesiones);

      // 4. Upsert leyes from votacion cabeceras (acta_id) AND proyectos
      await this.upsertLeyesFromVotaciones(votaciones);
      await this.upsertLeyes(proyectos);

      // 5. Upsert votos
      await this.upsertVotos(votaciones);

      // 6. Process PDF diarios de sesiones (2010-2026) — local, no ban risk
      this.logger.log('Processing PDF diarios de sesiones...');
      const pdfDir = process.env.PDF_DIR || '../forum-data/pdf';
      const pdfVotaciones = await this.pdfScraper.scrapeAllPdfs(pdfDir);
      this.logger.log(`PDF scraper extracted ${pdfVotaciones.length} votos`);
      if (pdfVotaciones.length > 0) {
        await this.upsertLeyesFromVotaciones(pdfVotaciones);
        await this.upsertVotos(pdfVotaciones);
      }

      this.currentJob.status = 'COMPLETED';
      this.currentJob.completedAt = new Date();
      this.logger.log('ETL completed successfully');
    } catch (error) {
      this.currentJob.status = 'FAILED';
      this.currentJob.error = String(error);
      this.logger.error('ETL failed', error);
    }

    return this.currentJob.stats;
  }

  // ─── Provincia ───────────────────────────────────

  private async upsertProvincias(diputados: RawDiputado[]) {
    const nombres = [...new Set(diputados.map((d) => this.mapProvinciaNombre(d.provincia)))];
    for (const nombre of nombres) {
      if (!nombre) continue;
      const existing = await this.prisma.provincia.findUnique({ where: { nombre } });
      if (!existing) {
        await this.prisma.provincia.create({
          data: { nombre, codigo: this.provinciaToCodigo(nombre) },
        });
        this.currentJob.stats.provinciasCreated++;
      }
    }
    this.logger.log(`Upserted ${nombres.length} provincias`);
  }

  // ─── Bloque ──────────────────────────────────────

  private async upsertBloques(bloques: RawBloque[]) {
    for (const raw of bloques) {
      const nombre = this.mapBloqueNombre(raw.nombre);
      if (!nombre) continue;
      const existing = await this.prisma.bloque.findUnique({
        where: { nombre_camara: { nombre, camara: 'DIPUTADOS' } },
      });
      await this.prisma.bloque.upsert({
        where: { nombre_camara: { nombre, camara: 'DIPUTADOS' } },
        update: { color: raw.color || this.randomColor() },
        create: { nombre, color: raw.color || this.randomColor(), camara: 'DIPUTADOS' },
      });
      if (existing) {
        this.currentJob.stats.bloquesUpdated++;
      } else {
        this.currentJob.stats.bloquesCreated++;
      }
    }
    this.logger.log(`Upserted ${bloques.length} bloques`);
  }

  // ─── Legislador ──────────────────────────────────

  private async upsertLegisladores(diputados: RawDiputado[]) {
    for (const raw of diputados) {
      const provinciaNombre = this.mapProvinciaNombre(raw.provincia);
      const bloqueNombre = this.mapBloqueNombre(raw.bloque);

      const provincia = await this.prisma.provincia.findUnique({
        where: { nombre: provinciaNombre },
      });
      const bloque = await this.prisma.bloque.findUnique({
        where: { nombre_camara: { nombre: bloqueNombre, camara: 'DIPUTADOS' } },
      });

      if (!provincia || !bloque) {
        this.logger.warn(`Skipping legislador ${raw.nombre} ${raw.apellido}: provincia="${provinciaNombre}" bloque="${bloqueNombre}" (prov=${!!provincia} blq=${!!bloque})`);
        continue;
      }

      const existing = await this.prisma.legislador.findUnique({
        where: { externoId: raw.id },
      });

      const legislador = await this.prisma.legislador.upsert({
        where: { externoId: raw.id },
        update: {
          nombre: raw.nombre,
          apellido: raw.apellido,
          fotoUrl: raw.foto,
          provinciaId: provincia.id,
          bloqueId: bloque.id,
          fechaInicio: raw.fecha_inicio ? new Date(raw.fecha_inicio) : new Date(),
          // Only overwrite fechaFin if we have a real value (not null).
          // If raw.fecha_fin is null, keep the existing fechaFin (preserving ghost-scraper dates).
          ...(raw.fecha_fin != null ? { fechaFin: new Date(raw.fecha_fin) } : {}),
          email: raw.email,
        },
        create: {
          externoId: raw.id,
          nombre: raw.nombre,
          apellido: raw.apellido,
          fotoUrl: raw.foto,
          provinciaId: provincia.id,
          bloqueId: bloque.id,
          camara: 'DIPUTADOS',
          fechaInicio: raw.fecha_inicio ? new Date(raw.fecha_inicio) : new Date(),
          fechaFin: raw.fecha_fin ? new Date(raw.fecha_fin) : null,
          email: raw.email,
        },
      });

      // Cache by normalized name for vote matching
      const normalizedName = this.normalizeLegisladorNombre(raw.apellido, raw.nombre);
      this.legisladorByName.set(normalizedName, legislador.id);

      if (existing) {
        this.currentJob.stats.legisladoresUpdated++;
      } else {
        this.currentJob.stats.legisladoresCreated++;
      }
    }
    this.logger.log(`Upserted ${diputados.length} legisladores, cached ${this.legisladorByName.size} names`);
  }

  // ─── Sesion ──────────────────────────────────────

  private async upsertSesiones(sesiones: RawSesion[]) {
    for (const raw of sesiones) {
      if (!raw.fecha) continue;
      const existing = await this.prisma.sesion.findUnique({
        where: { externoId: raw.id },
      });
      try {
        await this.prisma.sesion.upsert({
          where: { externoId: raw.id },
          update: { fecha: new Date(raw.fecha), tipo: raw.tipo, periodo: parseInt(raw.periodo) || 0 },
          create: {
            externoId: raw.id,
            fecha: new Date(raw.fecha),
            camara: 'DIPUTADOS',
            tipo: raw.tipo,
            periodo: parseInt(raw.periodo) || 0,
          },
        });
        if (existing) {
          this.currentJob.stats.sesionesUpdated++;
        } else {
          this.currentJob.stats.sesionesCreated++;
        }
      } catch {
        this.logger.warn(`Skipping sesion ${raw.id}: invalid date or duplicate`);
      }
    }
    this.logger.log(`Upserted ${sesiones.length} sesiones`);
  }

  // ─── Leyes from votacion cabeceras (BATCH) ───────

  private async upsertLeyesFromVotaciones(votaciones: RawVotacion[]) {
    const leyesMap = new Map<string, { titulo: string; fecha: string; tipo: string; sesion_id: string | null }>();

    for (const v of votaciones) {
      if (!leyesMap.has(v.ley_id) && v.ley_titulo && v.ley_fecha) {
        leyesMap.set(v.ley_id, {
          titulo: v.ley_titulo,
          fecha: v.ley_fecha,
          tipo: v.ley_tipo,
          sesion_id: v.sesion_id,
        });
      }
    }

    const entries = Array.from(leyesMap.entries());
    if (entries.length === 0) return;

    // Get all existing externoIds in one query
    const externoIds = entries.map(([id]) => id);
    const existing = await this.prisma.ley.findMany({
      where: { externoId: { in: externoIds } },
      select: { externoId: true },
    });
    const existingIds = new Set(existing.map((l) => l.externoId));

    // Separate new vs existing
    const newLeyes = entries.filter(([id]) => !existingIds.has(id));
    const existingLeyes = entries.filter(([id]) => existingIds.has(id));

    // Bulk insert new ones
    if (newLeyes.length > 0) {
      const data = newLeyes.map(([id, info]) => ({
        externoId: id,
        titulo: info.titulo,
        fecha: new Date(info.fecha),
        anio: new Date(info.fecha).getFullYear(),
        camara: 'DIPUTADOS' as const,
        tipo: info.tipo,
      }));
      
      // Insert in batches of 5000
      for (let i = 0; i < data.length; i += 5000) {
        const batch = data.slice(i, i + 5000);
        const result = await this.prisma.ley.createMany({ data: batch, skipDuplicates: true });
        this.currentJob.stats.leyesCreated += result.count;
      }
    }

    // Batch update existing ones
    if (existingLeyes.length > 0) {
      for (let i = 0; i < existingLeyes.length; i += 1000) {
        const batch = existingLeyes.slice(i, i + 1000);
        await this.prisma.$transaction(
          batch.map(([id, info]) =>
            this.prisma.ley.updateMany({
              where: { externoId: id },
              data: {
                titulo: info.titulo,
                fecha: new Date(info.fecha),
                anio: new Date(info.fecha).getFullYear(),
                tipo: info.tipo,
              },
            }),
          ),
        );
        this.currentJob.stats.leyesUpdated += batch.length;
      }
    }

    this.logger.log(`Upserted ${leyesMap.size} leyes from votaciones (${newLeyes.length} new, ${existingLeyes.length} updated)`);
  }

  // ─── Ley (BATCH) ────────────────────────────────

  private async upsertLeyes(proyectos: RawProyecto[]) {
    const valid = proyectos.filter((p) => p.id && p.titulo && p.fecha);
    if (valid.length === 0) return;

    const externoIds = valid.map((p) => p.id);
    const existing = await this.prisma.ley.findMany({
      where: { externoId: { in: externoIds } },
      select: { externoId: true },
    });
    const existingIds = new Set(existing.map((l) => l.externoId));

    const newProyectos = valid.filter((p) => !existingIds.has(p.id));
    const existingProyectos = valid.filter((p) => existingIds.has(p.id));

    // Bulk insert new ones
    if (newProyectos.length > 0) {
      const data = newProyectos.map((p) => ({
        externoId: p.id,
        titulo: p.titulo,
        fecha: new Date(p.fecha),
        anio: new Date(p.fecha).getFullYear(),
        camara: 'DIPUTADOS' as const,
        tipo: p.tipo,
        resultado: p.resultado,
        expediente: p.expediente,
      }));

      for (let i = 0; i < data.length; i += 5000) {
        const batch = data.slice(i, i + 5000);
        const result = await this.prisma.ley.createMany({ data: batch, skipDuplicates: true });
        this.currentJob.stats.leyesCreated += result.count;
      }
    }

    // Batch update existing
    if (existingProyectos.length > 0) {
      for (let i = 0; i < existingProyectos.length; i += 1000) {
        const batch = existingProyectos.slice(i, i + 1000);
        await this.prisma.$transaction(
          batch.map((p) =>
            this.prisma.ley.updateMany({
              where: { externoId: p.id },
              data: {
                titulo: p.titulo,
                fecha: new Date(p.fecha),
                anio: new Date(p.fecha).getFullYear(),
                tipo: p.tipo,
                resultado: p.resultado,
                expediente: p.expediente,
              },
            }),
          ),
        );
        this.currentJob.stats.leyesUpdated += batch.length;
      }
    }

    this.logger.log(`Upserted ${valid.length} proyectos as leyes (${newProyectos.length} new, ${existingProyectos.length} updated)`);
  }

  // ─── Voto (BATCH) ────────────────────────────────

  private async upsertVotos(votaciones: RawVotacion[]) {
    if (votaciones.length === 0) return;

    // Pre-load all leyes into a map
    const leyExternoIds = [...new Set(votaciones.map((v) => v.ley_id))];
    const leyes = await this.prisma.ley.findMany({
      where: { externoId: { in: leyExternoIds } },
      select: { id: true, externoId: true },
    });
    const leyMap = new Map(leyes.map((l) => [l.externoId!, l.id]));

    // Pre-load provincias & bloques for auto-creating legislators
    const provincias = await this.prisma.provincia.findMany();
    const provinciaMap = new Map(provincias.map((p) => [p.nombre.toUpperCase(), p.id]));
    const bloques = await this.prisma.bloque.findMany({ where: { camara: 'DIPUTADOS' } });
    const bloqueMap = new Map(bloques.map((b) => [b.nombre.toUpperCase(), b.id]));
    const defaultProvinciaId = provinciaMap.get('CIUDAD AUTÓNOMA DE BUENOS AIRES') || provincias[0]?.id || 1;
    const defaultBloqueId = bloqueMap.get('OTROS') || bloques[0]?.id || 1;

    // Collect unique unmatched names to create legislators
    const unmatchedNames = new Map<string, { rawName: string; bloque: string; distrito: string }>();
    const unmatchedVoteDates = new Map<string, Date[]>();
    const voteRows: Array<{ legisladorId: number; leyId: number; valor: string }> = [];
    let skipped = 0;

    for (const raw of votaciones) {
      let legisladorId = this.findLegisladorByName(raw.legislador_id);
      const leyId = leyMap.get(raw.ley_id);

      if (!leyId) { skipped++; continue; }

      if (!legisladorId) {
        const key = raw.legislador_id.trim().toUpperCase();
        if (!unmatchedNames.has(key)) {
          unmatchedNames.set(key, { rawName: raw.legislador_id.trim(), bloque: raw.bloque || '', distrito: raw.distrito || '' });
          unmatchedVoteDates.set(key, []);
        }
        // Collect vote date for mandate inference
        if (raw.ley_fecha) {
          const parsed = new Date(raw.ley_fecha);
          if (!isNaN(parsed.getTime())) {
            unmatchedVoteDates.get(key)!.push(parsed);
          }
        }
        legisladorId = -(unmatchedNames.size); // placeholder
      }

      voteRows.push({ legisladorId, leyId, valor: raw.voto });
    }

    // Bulk create unmatched legislators
    if (unmatchedNames.size > 0) {
      const currentYear = new Date().getFullYear();
      const mandatePeriods = generateMandatePeriods(2015, currentYear + 4);

      // Build externoId → rawName mapping for resolution
      const externoIdToRawName = new Map<string, string>();

      const batch: Array<{
        externoId: string; nombre: string; apellido: string;
        provinciaId: number; bloqueId: number; camara: 'DIPUTADOS'; fechaInicio: Date; fechaFin: Date | null;
      }> = [];

      for (const [rawName, info] of unmatchedNames) {
        const provinciaNombre = this.mapProvinciaNombre(info.distrito);
        const bloqueNombre = this.mapBloqueNombre(info.bloque);
        const provinciaId = provinciaMap.get(provinciaNombre.toUpperCase()) || defaultProvinciaId;
        const bloqueId = bloqueMap.get(bloqueNombre.toUpperCase()) || defaultBloqueId;

        const voteDates = unmatchedVoteDates.get(rawName) || [];
        const { fechaInicio, fechaFin } = inferMandateFromVoteDates(voteDates, mandatePeriods);

        // Use the raw PDF name: split on comma first ("DE LA SOTA, NATALIA" → apellido="DE LA SOTA", nombre="NATALIA")
        // Fall back to whitespace split if no comma
        let apellido: string;
        let nombre: string;
        if (info.rawName.includes(',')) {
          const [ape, ...nomParts] = info.rawName.split(',');
          apellido = ape.trim();
          nombre = nomParts.join(',').trim();
        } else {
          const parts = info.rawName.split(/\s+/);
          apellido = parts[0] || info.rawName;
          nombre = parts.slice(1).join(' ') || info.rawName;
        }

        const externoId = `hist-${rawName.replace(/\s+/g, '_')}`;
        externoIdToRawName.set(externoId, rawName);

        batch.push({
          externoId,
          nombre,
          apellido,
          provinciaId,
          bloqueId,
          camara: 'DIPUTADOS',
          fechaInicio,
          fechaFin,
        });
      }

      for (let i = 0; i < batch.length; i += 5000) {
        const chunk = batch.slice(i, i + 5000);
        await this.prisma.legislador.createMany({ data: chunk, skipDuplicates: true });
      }

      // Resolve IDs by externoId (reliable) instead of normalized name (brittle)
      const created = await this.prisma.legislador.findMany({
        where: { externoId: { in: batch.map((b) => b.externoId) } },
        select: { id: true, externoId: true, apellido: true, nombre: true },
      });

      const externoIdToRealId = new Map<string, number>();
      for (const l of created) {
        if (l.externoId) {
          externoIdToRealId.set(l.externoId, l.id);
          // Also cache by normalized name for future lookups
          const nn = this.normalizeLegisladorNombre(l.apellido, l.nombre);
          this.legisladorByName.set(nn, l.id);
        }
      }

      // Fix placeholder IDs using externoId mapping
      let idx = 0;
      let unresolvedCount = 0;
      for (const [rawName] of unmatchedNames) {
        idx++;
        const externoId = `hist-${rawName.replace(/\s+/g, '_')}`;
        const realId = externoIdToRealId.get(externoId);
        if (realId) {
          for (const row of voteRows) {
            if (row.legisladorId === -idx) row.legisladorId = realId;
          }
        } else {
          unresolvedCount++;
          if (unresolvedCount <= 10) {
            this.logger.warn(`Unresolved: raw="${rawName}" externoId="${externoId}"`);
          }
        }
      }
      if (unresolvedCount > 0) {
        this.logger.warn(`${unresolvedCount}/${unmatchedNames.size} legislators could not be resolved`);
      }

      this.currentJob.stats.legisladoresCreated += created.length;
      this.logger.log(`Auto-created ${created.length} legislators from vote data`);
    }

    // Remove unresolved votes
    const validVotes = voteRows.filter((v) => v.legisladorId > 0);
    const unresolved = voteRows.length - validVotes.length;

    if (validVotes.length === 0) {
      this.logger.log(`Votos: 0 valid, ${skipped + unresolved} skipped`);
      return;
    }

    // Bulk insert votes
    let totalCreated = 0;
    const data = validVotes.map((v) => ({
      legisladorId: v.legisladorId,
      leyId: v.leyId,
      valor: this.mapValorVoto(v.valor),
    }));

    for (let i = 0; i < data.length; i += 5000) {
      const batch = data.slice(i, i + 5000);
      const result = await this.prisma.voto.createMany({ data: batch, skipDuplicates: true });
      totalCreated += result.count;
    }
    this.currentJob.stats.votosCreated += totalCreated;

    // Update vote counters
    const affectedLeyIds = [...new Set(validVotes.map((v) => v.leyId))];
    for (const leyId of affectedLeyIds) {
      await this.actualizarContadoresVotos(leyId);
    }

    this.logger.log(`Votos: ${totalCreated} created, ${skipped + unresolved} skipped, counters for ${affectedLeyIds.length} leyes`);
  }

  private async actualizarContadoresVotos(leyId: number) {
    const agrupado = await this.prisma.voto.groupBy({
      by: ['valor'],
      where: { leyId },
      _count: { valor: true },
    });

    let votosAfirmativos = 0;
    let votosNegativos = 0;
    let abstenciones = 0;
    let ausentes = 0;

    for (const g of agrupado) {
      switch (g.valor) {
        case 'AFIRMATIVO': votosAfirmativos = g._count.valor; break;
        case 'NEGATIVO': votosNegativos = g._count.valor; break;
        case 'ABSTENCION': abstenciones = g._count.valor; break;
        case 'AUSENTE': ausentes = g._count.valor; break;
      }
    }

    await this.prisma.ley.update({
      where: { id: leyId },
      data: { votosAfirmativos, votosNegativos, abstenciones, ausentes },
    });
  }

  // ─── Name matching ───────────────────────────────

  /**
   * Normalize a legislador name for matching.
   * CKAN votaciones use format: "APELLIDO Nombre" (e.g., "HERRERA Luis Beder")
   * CKAN composicion uses: APELLIDO + NOMBRE separately
   */
  private normalizeLegisladorNombre(apellido: string, nombre: string): string {
    const strip = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim();
    return `${strip(apellido)} ${strip(nombre)}`.replace(/\s+/g, ' ').trim();
  }

  private findLegisladorByName(rawName: string): number | null {
    // Normalize: strip accents, commas, uppercase
    const strip = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim();
    const normalized = strip(rawName).replace(/,/g, '').replace(/\s+/g, ' ');
    if (this.legisladorByName.has(normalized)) {
      return this.legisladorByName.get(normalized)!;
    }

    // Try prefix match: either DB name is prefix of PDF name, or vice versa.
    // PDF names are often shorter (first name only), DB names are full.
    // e.g., PDF "AGUERO GUILLERMO" matches DB "AGUERO GUILLERMO CESAR"
    //       PDF "HERRERA LUIS BEDER" matches DB "HERRERA LUIS"
    const parts = normalized.split(' ');
    if (parts.length < 2) return null;
    const apellido = parts[0];

    for (const [key, id] of this.legisladorByName) {
      const keyParts = key.split(' ');
      if (keyParts[0] !== apellido) continue;

      // Check if one is a prefix of the other (all parts match exactly)
      const minLen = Math.min(keyParts.length, parts.length);
      let match = true;
      for (let i = 1; i < minLen; i++) {
        if (keyParts[i] !== parts[i]) {
          match = false;
          break;
        }
      }
      if (match) return id;
    }

    return null;
  }

  // ─── Mappings ────────────────────────────────────

  private mapBloqueNombre(ckanNombre: string): string {
    // CKAN returns names like "LA LIBERTAD AVANZA", "UCR - UNIÓN CÍVICA RADICAL", etc.
    const upper = ckanNombre?.toUpperCase()?.trim() || '';
    
    if (upper.includes('LA LIBERTAD AVANZA') || upper.includes('LIBERTAD AVANZA')) return 'La Libertad Avanza';
    if (upper.includes('UNIÓN POR LA PATRIA') || upper.includes('UNION POR LA PATRIA')) return 'Unión por la Patria';
    if (upper.includes('FRENTE DE TODOS')) return 'Unión por la Patria';
    if (upper.includes('PRO') && !upper.includes('PRODUCCIÓN') && !upper.includes('PRODUCCION')) return 'PRO';
    if (upper.includes('UCR') || upper.includes('UNIÓN CÍVICA RADICAL') || upper.includes('UNION CIVICA RADICAL')) return 'UCR';
    if (upper.includes('HACEMOS') || upper.includes('COALICIÓN FEDERAL') || upper.includes('COALICION FEDERAL')) return 'Hacemos Coalición Federal';
    if (upper.includes('INNOVACIÓN FEDERAL') || upper.includes('INNOVACION FEDERAL')) return 'Innovación Federal';
    if (upper.includes('FRENTE DE IZQUIERDA') || upper.includes('FIT')) return 'Frente de Izquierda';
    if (upper.includes('INDEPENDENCIA')) return 'Independencia';
    if (upper.includes('POR SANTA CRUZ')) return 'Por Santa Cruz';
    if (upper.includes('PRODUCCIÓN Y TRABAJO') || upper.includes('PRODUCCION Y TRABAJO')) return 'Producción y Trabajo';
    if (upper.includes('DEMOCRACIA PARA SIEMPRE')) return 'Democracia para Siempre';
    if (upper.includes('MID') || upper.includes('MOVIMIENTO DE INTEGRACIÓN')) return 'Movimiento de Integración y Desarrollo';
    
    // Return cleaned original name
    return ckanNombre?.trim() || 'Otros';
  }

  private mapProvinciaNombre(ckanNombre: string): string {
    const upper = ckanNombre?.trim()?.toUpperCase() || '';
    const map: Record<string, string> = {
      'BUENOS AIRES': 'Buenos Aires',
      'CATAMARCA': 'Catamarca',
      'CHACO': 'Chaco',
      'CHUBUT': 'Chubut',
      'CIUDAD AUTÓNOMA DE BUENOS AIRES': 'Ciudad Autónoma de Buenos Aires',
      'CABA': 'Ciudad Autónoma de Buenos Aires',
      'CAPITAL FEDERAL': 'Ciudad Autónoma de Buenos Aires',
      'CÓRDOBA': 'Córdoba',
      'CORDOBA': 'Córdoba',
      'CORRIENTES': 'Corrientes',
      'ENTRE RÍOS': 'Entre Ríos',
      'ENTRE RIOS': 'Entre Ríos',
      'FORMOSA': 'Formosa',
      'JUJUY': 'Jujuy',
      'LA PAMPA': 'La Pampa',
      'LA RIOJA': 'La Rioja',
      'MENDOZA': 'Mendoza',
      'MISIONES': 'Misiones',
      'NEUQUÉN': 'Neuquén',
      'NEUQUEN': 'Neuquén',
      'RÍO NEGRO': 'Río Negro',
      'RIO NEGRO': 'Río Negro',
      'SALTA': 'Salta',
      'SAN JUAN': 'San Juan',
      'SAN LUIS': 'San Luis',
      'SANTA CRUZ': 'Santa Cruz',
      'SANTA FE': 'Santa Fe',
      'SANTIAGO DEL ESTERO': 'Santiago del Estero',
      'TIERRA DEL FUEGO': 'Tierra del Fuego',
      'TUCUMÁN': 'Tucumán',
      'TUCUMAN': 'Tucumán',
    };
    return map[upper] || ckanNombre?.trim() || '';
  }

  private provinciaToCodigo(nombre: string): string {
    const map: Record<string, string> = {
      'Buenos Aires': 'AR-B', 'Catamarca': 'AR-K', 'Chaco': 'AR-H', 'Chubut': 'AR-U',
      'Ciudad Autónoma de Buenos Aires': 'AR-C', 'CABA': 'AR-C',
      'Córdoba': 'AR-X', 'Corrientes': 'AR-W', 'Entre Ríos': 'AR-E',
      'Formosa': 'AR-P', 'Jujuy': 'AR-Y', 'La Pampa': 'AR-L', 'La Rioja': 'AR-F',
      'Mendoza': 'AR-M', 'Misiones': 'AR-N', 'Neuquén': 'AR-Q', 'Río Negro': 'AR-R',
      'Salta': 'AR-A', 'San Juan': 'AR-J', 'San Luis': 'AR-D',
      'Santa Cruz': 'AR-Z', 'Santa Fe': 'AR-S', 'Santiago del Estero': 'AR-G',
      'Tierra del Fuego': 'AR-V', 'Tucumán': 'AR-T',
    };
    return map[nombre] || nombre.substring(0, 10);
  }

  private mapValorVoto(raw: string): ValorVoto {
    const upper = raw?.toUpperCase() || '';
    if (upper.includes('AFIRMATIVO') || upper.includes('POSITIVO') || upper === 'SI') return 'AFIRMATIVO';
    if (upper.includes('NEGATIVO') || upper === 'NO') return 'NEGATIVO';
    if (upper.includes('ABSTENCION') || upper.includes('ABSTENCI')) return 'ABSTENCION';
    if (upper.includes('AUSENTE')) return 'AUSENTE';
    if (upper.includes('PRESIDENTE')) return 'PRESIDENTE';
    return 'AUSENTE';
  }

  private randomColor(): string {
    const colors = ['#F0C040', '#4A90D9', '#E74C3C', '#2ECC71', '#9B59B6', '#E67E22', '#1ABC9C', '#34495E', '#6C5CE7', '#FD79A8'];
    return colors[Math.floor(Math.random() * colors.length)];
  }
}