import LegisladorFoto from './LegisladorFoto';

interface DiputadoChipProps {
  /** Legislador con al menos id, nombre, apellido, fotoUrl */
  legislador: {
    id: number;
    nombre: string;
    apellido: string;
    fotoUrl: string | null;
  };
  /** Variante visual. Default: `default` (con foto small). */
  variant?: 'default' | 'bare';
}

/**
 * Chip clickeable que muestra la foto en `_small` + nombre del diputado.
 * Apunta a la página de perfil `/legisladores/:id`.
 *
 * Variantes:
 * - `default`: chip con fondo gris (chips del BloqueDetailPanel)
 * - `bare`:   solo foto + nombre, sin fondo (para listados densos)
 */
export default function DiputadoChip({ legislador, variant = 'default' }: DiputadoChipProps) {
  const { id, nombre, apellido, fotoUrl } = legislador;
  const fullName = `${apellido}, ${nombre}`;

  const baseClasses =
    variant === 'default'
      ? 'text-xs bg-gray-50 hover:bg-gray-100 text-gray-700 px-2.5 py-1 rounded-full transition-colors inline-flex items-center gap-1.5'
      : 'text-xs text-gray-700 hover:text-gray-900 hover:underline inline-flex items-center gap-1.5';

  return (
    <a href={`/legisladores/${id}`} className={baseClasses}>
      <LegisladorFoto fotoUrl={fotoUrl} size="sm" alt={fullName} />
      <span>{fullName}</span>
    </a>
  );
}
