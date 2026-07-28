import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';

interface CkanPackage {
  result: {
    id: string;
    name: string;
    title: string;
    resources: Array<{
      id: string;
      name: string;
      format: string;
      url: string;
    }>;
  };
}

interface CkanSearchResult {
  result: {
    records: Array<Record<string, unknown>>;
    total: number;
  };
}

// ─── Raw interfaces matching CKAN CSV field names ───

export interface RawDiputado {
  id: string;
  nombre: string;
  apellido: string;
  provincia: string;
  bloque: string;
  fecha_inicio: string;
  fecha_fin: string | null;
  email: string | null;
  foto: string | null;
  mandato?: string;
}

export interface RawBloque {
  id: string;
  nombre: string;
  color: string | null;
}

export interface RawVotacion {
  id: string;
  legislador_id: string;
  ley_id: string;
  voto: string;
  ley_titulo: string;
  ley_fecha: string;
  ley_tipo: string;
  ley_expediente: string | null;
  sesion_id: string | null;
  bloque: string;
  distrito: string;
}

export interface RawProyecto {
  id: string;
  titulo: string;
  fecha: string;
  tipo: string;
  expediente: string | null;
  resultado: string | null;
  sesion_id: string | null;
}

export interface RawSesion {
  id: string;
  fecha: string;
  tipo: string;
  periodo: string;
}

@Injectable()
export class CkanClientService {
  private readonly logger = new Logger(CkanClientService.name);
  private readonly baseUrl: string;

  constructor(
    private readonly http: HttpService,
    private readonly config: ConfigService,
  ) {
    this.baseUrl = this.config.get<string>('CKAN_BASE_URL') || 'https://datos.hcdn.gob.ar/api/3/action';
  }

  private async packageShow(dataset: string): Promise<CkanPackage> {
    const { data } = await firstValueFrom(
      this.http.get<CkanPackage>(`${this.baseUrl}/package_show`, {
        params: { id: dataset },
      }),
    );
    return data;
  }

  private async datastoreSearchAll(
    resourceId: string,
    pageSize: number = 5000,
  ): Promise<Array<Record<string, unknown>>> {
    const allRecords: Array<Record<string, unknown>> = [];
    let offset = 0;
    let total = Infinity;

    while (offset < total) {
      const { data } = await firstValueFrom(
        this.http.get<CkanSearchResult>(`${this.baseUrl}/datastore_search`, {
          params: { resource_id: resourceId, limit: pageSize, offset },
        }),
      );
      total = data.result.total;
      allRecords.push(...data.result.records);
      offset += pageSize;
      this.logger.debug(`Fetched ${allRecords.length}/${total} records`);
    }

    return allRecords;
  }

  // ─── Fetch: Legisladores (Composición Actual) ───

  async fetchDiputados(): Promise<RawDiputado[]> {
    this.logger.log('Fetching diputados (composición actual) from CKAN...');
    try {
      const pkg = await this.packageShow('legisladores');
      // "Composición Actual de la Cámara" CSV — has BLOQUE field
      const resource = pkg.result.resources.find(
        (r) => r.name?.includes('Composición Actual') && r.format?.toUpperCase() === 'CSV',
      );
      if (!resource) throw new Error('No Composición Actual CSV resource found');
      const records = await this.datastoreSearchAll(resource.id);
      this.logger.log(`Fetched ${records.length} diputados (composición actual)`);

      return records.map((r: any) => {
        const mandato = (r.MANDATO || '').trim();
        const anioFin = mandato ? parseInt(mandato.split('-')[1]) : null;
        const currentYear = new Date().getFullYear();
        // Only set fechaFin if the mandate has already ended
        const fechaFin = anioFin && !isNaN(anioFin) && anioFin < currentYear
          ? `${anioFin}-12-10T00:00:00`
          : null;
        return {
          id: `${r.APELLIDO || ''}-${r.NOMBRE || ''}-${r.DISTRITO || ''}`.replace(/\\s+/g, '_').toUpperCase(),
          nombre: (r.NOMBRE || '').trim(),
          apellido: (r.APELLIDO || '').trim(),
          provincia: (r.DISTRITO || '').trim(),
          bloque: (r.BLOQUE || '').trim(),
          fecha_inicio: r.FECHA_DE_INICIO || r.FECHA_DE_JURA || new Date().toISOString(),
          fecha_fin: fechaFin,
          email: null,
          foto: null,
          mandato,
        };
      });
    } catch (error) {
      this.logger.error('Failed to fetch diputados from CKAN', error);
      return [];
    }
  }

  // ─── Fetch: Bloques (extraídos de composición) ───

  async fetchBloques(): Promise<RawBloque[]> {
    this.logger.log('Fetching bloques from CKAN...');
    try {
      const pkg = await this.packageShow('bloques-interbloques-e-integracion');
      // "Composición actual de bloques parlamentarios" CSV
      const resource = pkg.result.resources.find(
        (r) => r.name?.includes('Composición actual de bloques') && r.format?.toUpperCase() === 'CSV',
      );
      if (!resource) throw new Error('No bloques CSV resource found');
      const records = await this.datastoreSearchAll(resource.id);
      this.logger.log(`Fetched ${records.length} bloque members`);

      // Extract unique block names
      const uniqueBloques = new Map<string, string>();
      for (const r of records as any[]) {
        const nombre = (r.BLOQUE || '').trim();
        if (nombre && !uniqueBloques.has(nombre)) {
          uniqueBloques.set(nombre, nombre);
        }
      }

      return Array.from(uniqueBloques.keys()).map((nombre) => ({
        id: nombre.replace(/\s+/g, '_').toLowerCase(),
        nombre,
        color: null,
      }));
    } catch (error) {
      this.logger.error('Failed to fetch bloques from CKAN', error);
      return [];
    }
  }

  // ─── Fetch: Votaciones (cabecera + detalles) ───

  async fetchVotaciones(): Promise<RawVotacion[]> {
    this.logger.log('Fetching votaciones from CKAN...');
    try {
      const pkg = await this.packageShow('votaciones_nominales');

      // Cabecera: "VOTACIONES NOMINALES PERÍODOS 129 A 137 - CABECERA" CSV
      const cabeceraRes = pkg.result.resources.find(
        (r) => r.name?.includes('CABECERA') && r.format?.toUpperCase() === 'CSV',
      );
      // Detalles: "VOTACIONES NOMINALES PERÍODOS 129 A 137 - DETALLES" CSV
      const detallesRes = pkg.result.resources.find(
        (r) => r.name?.includes('DETALLES') && r.format?.toUpperCase() === 'CSV',
      );

      if (!cabeceraRes || !detallesRes) throw new Error('No votaciones resources found');

      // Fetch cabeceras (leyes/votaciones)
      const cabeceras = await this.datastoreSearchAll(cabeceraRes.id);
      this.logger.log(`Fetched ${cabeceras.length} votacion cabeceras`);

      // Build a map of acta_id → cabecera info
      const cabeceraMap = new Map<number, any>();
      for (const c of cabeceras as any[]) {
        cabeceraMap.set(Number(c.acta_id), c);
      }

      // Fetch detalles (individual votes)
      const detalles = await this.datastoreSearchAll(detallesRes.id);
      this.logger.log(`Fetched ${detalles.length} votacion detalles`);

      const votaciones: RawVotacion[] = [];
      for (const d of detalles as any[]) {
        const actaId = Number(d.acta_id);
        const cabecera = cabeceraMap.get(actaId);
        if (!cabecera) continue;

        const diputadoNombre = (d.diputado_nombre || '').trim();
        if (!diputadoNombre) continue;

        votaciones.push({
          id: `voto-${actaId}-${diputadoNombre.replace(/\s+/g, '_')}`,
          legislador_id: diputadoNombre,
          ley_id: String(actaId),
          voto: (d.voto || 'AUSENTE').toUpperCase(),
          ley_titulo: cabecera.titulo || '',
          ley_fecha: cabecera.fecha || '',
          ley_tipo: cabecera.tipo_mayoria || '',
          ley_expediente: null,
          sesion_id: cabecera.sesion_id || null,
          bloque: d.bloque || '',
          distrito: d.distrito_nombre || '',
        });
      }

      this.logger.log(`Built ${votaciones.length} votos from cabeceras+detalles`);
      return votaciones;
    } catch (error) {
      this.logger.error('Failed to fetch votaciones from CKAN', error);
      return [];
    }
  }

  // ─── Fetch: Proyectos ───

  async fetchProyectos(): Promise<RawProyecto[]> {
    this.logger.log('Fetching proyectos from CKAN...');
    try {
      const pkg = await this.packageShow('proyectos-parlamentarios');
      const resource = pkg.result.resources.find(
        (r) => r.name?.includes('Proyectos Parlamentarios') && r.format?.toUpperCase() === 'CSV',
      );
      if (!resource) throw new Error('No proyectos CSV resource found');
      const records = await this.datastoreSearchAll(resource.id);
      this.logger.log(`Fetched ${records.length} proyectos`);

      return (records as any[]).map((r) => ({
        id: r.PROYECTO_ID || '',
        titulo: r.TITULO || '',
        fecha: r.PUBLICACION_FECHA || '',
        tipo: r.TIPO || '',
        expediente: r.EXP_DIPUTADOS || null,
        resultado: null,
        sesion_id: null,
      }));
    } catch (error) {
      this.logger.error('Failed to fetch proyectos from CKAN', error);
      return [];
    }
  }

  // ─── Fetch: Sesiones ───

  async fetchSesiones(): Promise<RawSesion[]> {
    this.logger.log('Fetching sesiones from CKAN...');
    try {
      const pkg = await this.packageShow('sesiones');
      const resource = pkg.result.resources.find(
        (r) => r.name?.includes('Sesiones') && r.format?.toUpperCase() === 'CSV',
      );
      if (!resource) throw new Error('No sesiones CSV resource found');
      const records = await this.datastoreSearchAll(resource.id);
      this.logger.log(`Fetched ${records.length} sesiones`);

      return (records as any[]).map((r) => ({
        id: r.PERIODO_ID || `sesion-${r._id}`,
        fecha: r.REUNION_INICIO || '',
        tipo: r.REUNION_TIPO || '',
        periodo: String(r.SESION_NO || '0'),
      }));
    } catch (error) {
      this.logger.error('Failed to fetch sesiones from CKAN', error);
      return [];
    }
  }
}