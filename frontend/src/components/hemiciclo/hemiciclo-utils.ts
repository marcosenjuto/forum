/**
 * Hemiciclo geometry utilities.
 *
 * Positions 257 bancas in a semicircle using polar coordinates.
 * The semicircle has 8 concentric rows (semicircles of decreasing radius).
 *
 * Row distribution (257 bancas total):
 *   Row 1 (outer): 45 bancas
 *   Row 2:       41
 *   Row 3:       37
 *   Row 4:       33
 *   Row 5:       29
 *   Row 6:       25
 *   Row 7:       21
 *   Row 8 (inner): 15
 *   Speaker row:  11 (presidente + autoridades, center-bottom)
 */

export interface BancaPosition {
  id: number;
  x: number;
  y: number;
  row: number;
  index: number;
}

const ROWS = [45, 41, 37, 33, 29, 25, 21, 15];
const SPEAKER_ROW = 11;

/**
 * Calculate semicircle positions for all bancas.
 * @param width - SVG viewport width
 * @param height - SVG viewport height
 * @param padding - Padding from edges
 */
export function calculateHemicicloPositions(
  width: number,
  height: number,
  padding: number = 40,
): BancaPosition[] {
  const positions: BancaPosition[] = [];
  const centerX = width / 2;
  const centerY = height - padding;

  const maxRadius = Math.min(width / 2 - padding, height - padding * 2);
  const minRadius = maxRadius * 0.35;
  const rowCount = ROWS.length;
  const radiusStep = (maxRadius - minRadius) / (rowCount - 1);

  let bancaId = 0;

  for (let row = 0; row < rowCount; row++) {
    const radius = maxRadius - row * radiusStep;
    const count = ROWS[row];
    // Angle from PI (left) to 0 (right) — full 180° semicircle
    const angleStep = Math.PI / (count - 1);

    for (let i = 0; i < count; i++) {
      const angle = Math.PI - i * angleStep; // left to right
      const x = centerX + radius * Math.cos(angle);
      const y = centerY - radius * Math.sin(angle);

      positions.push({
        id: bancaId,
        x: Math.round(x * 100) / 100,
        y: Math.round(y * 100) / 100,
        row: row + 1,
        index: i,
      });

      bancaId++;
    }
  }

  // Speaker row: small arc at the bottom
  const speakerRadius = minRadius * 0.6;
  const speakerAngleStep = Math.PI / (SPEAKER_ROW - 1);
  for (let i = 0; i < SPEAKER_ROW; i++) {
    const angle = Math.PI - i * speakerAngleStep;
    const x = centerX + speakerRadius * Math.cos(angle);
    const y = centerY - speakerRadius * Math.sin(angle);

    positions.push({
      id: bancaId,
      x: Math.round(x * 100) / 100,
      y: Math.round(y * 100) / 100,
      row: 0, // speaker row
      index: i,
    });
    bancaId++;
  }

  return positions;
}

/**
 * Color mapping for vote values.
 */
export const VOTE_COLORS: Record<string, string> = {
  AFIRMATIVO: '#22c55e', // green-500
  NEGATIVO: '#ef4444',   // red-500
  ABSTENCION: '#eab308', // yellow-500
  AUSENTE: '#9ca3af',    // gray-400
  PRESIDENTE: '#3b82f6', // blue-500
};

/**
 * Default colors for blocks (fallback if block has no color).
 */
export const BLOCK_FALLBACK_COLORS = [
  '#3B82F6', '#EF4444', '#10B981', '#F59E0B', '#8B5CF6',
  '#EC4899', '#06B6D4', '#F97316', '#84CC16', '#6366F1',
  '#14B8A6', '#D946EF', '#0EA5E9', '#F43F5E', '#22C55E',
];
