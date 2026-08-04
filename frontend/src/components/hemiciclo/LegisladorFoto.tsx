interface LegisladorFotoProps {
  /**
   * URL completa de la foto del legislador, generalmente con sufijo `_small.png`.
   * El componente reescribe el sufijo según `size` para pedir la variante adecuada
   * en la CDN de parlamentaria.hcdn.gob.ar.
   */
  fotoUrl: string | null | undefined;
  /** Tamaño del recuadro en Tailwind y la variante de la CDN a pedir */
  size: 'sm' | 'md' | 'lg';
  /** Texto alternativo si la foto no carga */
  alt: string;
  /** Clases extra para el contenedor (no la imagen en sí) */
  className?: string;
}

/** Mapa centralizado de tamaño → sufijo en la CDN y clases Tailwind */
const SIZE_MAP = {
  sm: { suffix: 'small', classes: 'w-6 h-6' },
  md: { suffix: 'medium', classes: 'w-12 h-12' },
  lg: { suffix: 'large', classes: 'w-28 h-28' },
} as const;

/**
 * Reescribe el sufijo del URL para pedir la variante adecuada.
 * Ej: `.../X_2025_small.png` → `.../X_2025_medium.png`
 * Si el URL no termina con `_small|_medium|_large.png`, lo devuelve tal cual.
 */
function rewriteSize(url: string, targetSuffix: 'small' | 'medium' | 'large'): string {
  return url.replace(/_(?:small|medium|large)\.png$/i, `_${targetSuffix}.png`);
}

/**
 * Foto circular de un diputado con tres tamaños que mapean a tres variantes
 * servidas por la CDN de parlamentaria.hcdn.gob.ar:
 *
 * | size | tailwind | sufijo CDN | peso aprox |
 * |------|----------|------------|------------|
 * | sm   | w-6 h-6  | _small.png | ~5 KB      |
 * | md   | w-12 h-12| _medium.png| ~40 KB     |
 * | lg   | w-28 h-28| _large.png | ~2.4 MB    |
 *
 * Si no hay URL o falla la carga → muestra un círculo gris como placeholder.
 */
export default function LegisladorFoto({ fotoUrl, size, alt, className = '' }: LegisladorFotoProps) {
  const { suffix, classes } = SIZE_MAP[size];

  // Sin URL → placeholder inmediato, no pedimos nada a la CDN
  if (!fotoUrl) {
    return (
      <div
        className={`${classes} rounded-full bg-gray-200 shrink-0 ${className}`}
        aria-label={alt}
      />
    );
  }

  const resolved = rewriteSize(fotoUrl, suffix);

  return (
    <img
      src={resolved}
      alt={alt}
      className={`${classes} rounded-full object-cover border border-gray-200 bg-gray-50 shrink-0 ${className}`}
      referrerPolicy="no-referrer"
      loading="lazy"
      // Si la variante pedida no existe en la CDN (raro, pero posible), cae al small
      onError={(e) => {
        const img = e.currentTarget;
        if (!img.src.endsWith('_small.png')) {
          img.src = rewriteSize(fotoUrl, 'small');
        }
      }}
    />
  );
}
