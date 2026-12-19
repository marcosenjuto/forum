/** Delimitadores que se le piden a ts_headline: no aparecen en texto real. */
export const HL_START = '\u0001';
export const HL_STOP = '\u0002';

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ESCAPES[c]);
}

/**
 * Convierte la salida de ts_headline en HTML seguro: primero escapa TODO el
 * texto (viene de PDFs, puede traer cualquier cosa) y recién después cambia
 * los delimitadores por <mark>. Así lo único que puede ser HTML es <mark>.
 */
export function toSafeSnippet(headline: string | null | undefined): string {
  if (!headline) return '';
  return escapeHtml(headline.replace(/\s+/g, ' ').trim())
    .split(HL_START)
    .join('<mark>')
    .split(HL_STOP)
    .join('</mark>');
}
