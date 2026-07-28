import { Injectable, Logger } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import * as cheerio from 'cheerio';
import { firstValueFrom } from 'rxjs';
import * as https from 'https';
import type { RawVotacion } from './ckan-client.service';

// ─── Internal interfaces ───────────────────────────

interface Acta {
  actaId: number;
  fecha: string;
  titulo: string;
  tipo: string;
  resultado: string;
}

interface VotoDetalle {
  diputado_nombre: string;
  bloque: string;
  distrito: string;
  voto: string;
}

interface DetalleVotacion {
  votos: VotoDetalle[];
  titulo: string;
  fecha: string;
}

// ─── Service ───────────────────────────────────────

@Injectable()
export class ScraperService {
  private readonly logger = new Logger(ScraperService.name);
  private readonly baseUrl = 'https://votaciones.hcdn.gob.ar';
  private readonly httpsAgent: https.Agent;

  constructor(private readonly http: HttpService) {
    this.httpsAgent = new https.Agent({ rejectUnauthorized: false });
  }

  // ─── Public API ──────────────────────────────────

  /**
   * Main scraper entry point.
   * Fetches all actas for a given year, then fetches each acta's detail page
   * to get individual legislator votes.
   */
  async scrapeVotaciones(anio: number): Promise<RawVotacion[]> {
    this.logger.log(`Scraping votaciones for year ${anio}...`);

    const actas = await this.fetchActas(anio);
    if (actas.length === 0) {
      this.logger.warn(`No actas found for year ${anio}`);
      return [];
    }

    const allVotaciones: RawVotacion[] = [];
    let successCount = 0;
    let failCount = 0;

    for (let i = 0; i < actas.length; i++) {
      const acta = actas[i];
      const detalle = await this.fetchDetalleVotacion(acta.actaId);

      if (!detalle || detalle.votos.length === 0) {
        failCount++;
        continue;
      }

      // Prefer detail-page metadata, fall back to listing-page data
      const titulo = detalle.titulo || acta.titulo;
      const fecha = detalle.fecha || acta.fecha;

      for (let j = 0; j < detalle.votos.length; j++) {
        const v = detalle.votos[j];

        // Convert "APELLIDO, NOMBRE" → "APELLIDO NOMBRE"
        // (existing findLegisladorByName splits by whitespace)
        const legisladorId = v.diputado_nombre
          .replace(/,/g, '')
          .replace(/\s+/g, ' ')
          .trim();

        allVotaciones.push({
          id: `scraped-${anio}-${acta.actaId}-${j}`,
          legislador_id: legisladorId,
          ley_id: `acta-${acta.actaId}`,
          voto: this.mapVoto(v.voto),
          ley_titulo: titulo,
          ley_fecha: fecha,
          ley_tipo: acta.tipo,
          ley_expediente: null,
          sesion_id: null,
          bloque: v.bloque,
          distrito: v.distrito,
        });
      }

      successCount++;

      // Progress log every 50 actas (or on last one)
      if ((i + 1) % 50 === 0 || i === actas.length - 1) {
        this.logger.log(
          `Scraping ${anio}: ${i + 1}/${actas.length} actas ` +
            `(${successCount} OK, ${failCount} failed, ${allVotaciones.length} votes)`,
        );
      }
    }

    this.logger.log(
      `Scraping complete for ${anio}: ${successCount}/${actas.length} actas, ` +
        `${allVotaciones.length} total votes`,
    );
    return allVotaciones;
  }

  /**
   * Fetches the acta listing page.
   * URL: https://votaciones.hcdn.gob.ar/?anio=YYYY (or / for all)
   * Parses <table id="table-data"> rows.
   */
  async fetchActas(anio?: number): Promise<Acta[]> {
    const url = anio
      ? `${this.baseUrl}/?anio=${anio}`
      : `${this.baseUrl}/`;
    this.logger.log(`Fetching actas from ${url}`);

    try {
      const { data: html } = await firstValueFrom(
        this.http.get(url, {
          timeout: 15000,
          httpsAgent: this.httpsAgent,
        }),
      );

      const $ = cheerio.load(html);
      const actas: Acta[] = [];

      $('#table-data tbody tr').each((_i, row) => {
        const cells = $(row).find('td');
        if (cells.length < 4) return;

        const actaId = parseInt($(row).attr('id') || '0', 10);
        if (!actaId) return;

        actas.push({
          actaId,
          fecha: $(cells[0]).text().trim(),
          titulo: $(cells[1]).text().trim(),
          tipo: $(cells[2]).text().trim(),
          resultado: $(cells[3]).text().trim(),
        });
      });

      this.logger.log(
        `Found ${actas.length} actas${anio ? ` for year ${anio}` : ''}`,
      );
      return actas;
    } catch (error) {
      this.logger.error(`Failed to fetch actas from ${url}`, error);
      return [];
    }
  }

  /**
   * Fetches a single acta's detail page.
   * URL: https://votaciones.hcdn.gob.ar/votacion/{actaId}
   * Returns individual votes + acta metadata.
   */
  async fetchDetalleVotacion(actaId: number): Promise<DetalleVotacion | null> {
    const url = `${this.baseUrl}/votacion/${actaId}`;

    try {
      const { data: html } = await firstValueFrom(
        this.http.get(url, {
          timeout: 15000,
          httpsAgent: this.httpsAgent,
        }),
      );

      const $ = cheerio.load(html);

      // ── Parse voting table ────────────────────────
      const votos: VotoDetalle[] = [];
      const tables = $('table');
      let votingTable: any = null;

      // Strategy 1: find table whose headers contain "DIPUTADO" or "LEGISLADOR"
      tables.each((_i, table) => {
        const headerTexts = $(table)
          .find('th')
          .map((_j, th) => $(th).text().trim().toUpperCase())
          .get();
        if (
          headerTexts.some(
            (h) => h.includes('DIPUTADO') || h.includes('LEGISLADOR'),
          )
        ) {
          votingTable = $(table);
          return false; // break each()
        }
      });

      // Strategy 2 (fallback): use the table with the most rows
      if (!votingTable) {
        let maxRows = 0;
        tables.each((_i, table) => {
          const rowCount = $(table).find('tr').length;
          if (rowCount > maxRows) {
            maxRows = rowCount;
            votingTable = $(table);
          }
        });
      }

      if (votingTable) {
        votingTable.find('tbody tr').each((_i: number, row: any) => {
          const cells = $(row).find('td');
          if (cells.length < 4) return;

          const diputado_nombre = $(cells[0]).text().trim();
          const bloque = $(cells[1]).text().trim();
          const distrito = $(cells[2]).text().trim();
          const voto = $(cells[3]).text().trim();

          // Skip header/empty rows
          if (
            !diputado_nombre ||
            diputado_nombre.toUpperCase() === 'DIPUTADO'
          )
            return;

          votos.push({ diputado_nombre, bloque, distrito, voto });
        });
      }

      // ── Extract acta metadata ─────────────────────
      let titulo = '';
      let fecha = '';

      // Title: try <h1>, fall back to <h2>
      titulo = $('h1').first().text().trim() || $('h2').first().text().trim();

      // Date: search for DD/MM/YYYY pattern in page text
      const fechaMatch = $('body').text().match(/(\d{2}\/\d{2}\/\d{4})/);
      if (fechaMatch) {
        fecha = fechaMatch[1];
      }

      this.logger.debug(
        `Acta ${actaId}: ${votos.length} votes, title="${titulo.substring(0, 60)}"`,
      );
      return { votos, titulo, fecha };
    } catch (error) {
      this.logger.error(`Failed to fetch detalle for acta ${actaId}`, error);
      return null;
    }
  }

  // ─── Helpers ─────────────────────────────────────

  private mapVoto(raw: string): string {
    const upper = raw.toUpperCase().trim();
    if (
      upper.includes('AFIRMATIVO') ||
      upper.includes('POSITIVO') ||
      upper === 'SI'
    )
      return 'AFIRMATIVO';
    if (upper.includes('NEGATIVO') || upper === 'NO') return 'NEGATIVO';
    if (upper.includes('ABSTENCION') || upper.includes('ABSTENCI'))
      return 'ABSTENCION';
    if (upper.includes('AUSENTE')) return 'AUSENTE';
    if (upper.includes('PRESIDENTE')) return 'PRESIDENTE';
    return 'AUSENTE';
  }
}