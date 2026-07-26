import { Injectable, Logger } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import * as cheerio from 'cheerio';
import { firstValueFrom } from 'rxjs';
import * as https from 'https';
import type { RawVotacion } from './ckan-client.service';

@Injectable()
export class ScraperService {
  private readonly logger = new Logger(ScraperService.name);
  private readonly baseUrl = 'https://www.hcdn.gob.ar';
  private readonly httpsAgent: https.Agent;

  constructor(private readonly http: HttpService) {
    this.httpsAgent = new https.Agent({ rejectUnauthorized: false });
  }

  async scrapeVotaciones(anio: number): Promise<RawVotacion[]> {
    this.logger.log(`Scraping votaciones for year ${anio}...`);
    try {
      const { data: html } = await firstValueFrom(
        this.http.get(`${this.baseUrl}/votaciones/nominales`, {
          params: { anio },
          timeout: 15000,
          httpsAgent: this.httpsAgent,
        }),
      );
      return this.parseVotacionesTable(cheerio.load(html), anio);
    } catch (error) {
      this.logger.error(`Failed to scrape votaciones for ${anio}`, error);
      return [];
    }
  }

  private parseVotacionesTable($: cheerio.CheerioAPI, anio: number): RawVotacion[] {
    const votaciones: RawVotacion[] = [];

    // Try to find votaciones table — selectors depend on actual HTML structure
    $('table tr').each((_i, row) => {
      const cells = $(row).find('td');
      if (cells.length < 5) return;

      const legisladorId = $(cells[0]).text().trim();
      const leyId = $(cells[1]).text().trim();
      const voto = $(cells[2]).text().trim().toUpperCase();
      const leyTitulo = $(cells[3]).text().trim();
      const leyFecha = $(cells[4]).text().trim();

      if (!legisladorId || !leyId) return;

      votaciones.push({
        id: `scraped-${anio}-${legisladorId}-${leyId}`,
        legislador_id: legisladorId,
        ley_id: leyId,
        voto: this.mapVoto(voto),
        ley_titulo: leyTitulo,
        ley_fecha: leyFecha,
        ley_tipo: '',
        ley_expediente: null,
        sesion_id: null,
        bloque: '',
        distrito: '',
      });
    });

    this.logger.log(`Parsed ${votaciones.length} votaciones from scraper for ${anio}`);
    return votaciones;
  }

  private mapVoto(raw: string): string {
    const upper = raw.toUpperCase();
    if (upper.includes('AFIRMATIVO') || upper.includes('POSITIVO') || upper.includes('SI')) return 'AFIRMATIVO';
    if (upper.includes('NEGATIVO') || upper.includes('NO')) return 'NEGATIVO';
    if (upper.includes('ABSTENCION') || upper.includes('ABSTENCI')) return 'ABSTENCION';
    if (upper.includes('AUSENTE')) return 'AUSENTE';
    if (upper.includes('PRESIDENTE')) return 'PRESIDENTE';
    return 'AUSENTE';
  }
}