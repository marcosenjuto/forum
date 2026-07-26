import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import api from '../../lib/api';

interface LegisladorStats {
  totalVotos: number;
  afirmativos: number;
  negativos: number;
  abstenciones: number;
  ausentes: number;
  presentismo: string;
  aniosTrabajando: number;
  proyectosPresentados: number;
}

interface LegisladorDetail {
  id: number;
  nombre: string;
  apellido: string;
  fotoUrl: string | null;
  provincia: { nombre: string };
  bloque: { nombre: string; color: string };
  fechaInicio: string | null;
  stats: LegisladorStats;
}

interface BancaPopoverProps {
  legisladorId: number;
  svgX: number;
  svgY: number;
  containerEl: HTMLElement;
  onClose: () => void;
}

const SVG_VIEWBOX = { w: 900, h: 520 };

export default function BancaPopover({ legisladorId, svgX, svgY, containerEl, onClose }: BancaPopoverProps) {
  const { data, isLoading } = useQuery({
    queryKey: ['legislador', legisladorId],
    queryFn: () =>
      api.get(`/legisladores/${legisladorId}`).then((r) => r.data.data as LegisladorDetail),
    staleTime: 60_000,
  });

  // Calculate position ONCE — same for loading and loaded states (no frame jump)
  const { left, top } = useMemo(() => {
    const svgEl = containerEl.querySelector('svg');
    if (!svgEl) return { left: 0, top: 0 };

    const svgRect = svgEl.getBoundingClientRect();
    const scaleX = svgRect.width / SVG_VIEWBOX.w;
    const scaleY = svgRect.height / SVG_VIEWBOX.h;

    const anchorX = svgRect.left + svgX * scaleX;
    const anchorY = svgRect.top + svgY * scaleY;

    const popoverWidth = 220;
    const popoverHeight = 210;

    // Prefer above, fall back to below if not enough room
    const aboveY = anchorY - popoverHeight - 16;
    const belowY = anchorY + 20;
    const useAbove = aboveY >= 8;

    let finalLeft = anchorX - popoverWidth / 2;
    let finalTop = useAbove ? aboveY : belowY;

    // Clamp horizontally to viewport
    if (finalLeft < 8) finalLeft = 8;
    if (finalLeft + popoverWidth > window.innerWidth - 8) {
      finalLeft = window.innerWidth - popoverWidth - 8;
    }

    return { left: finalLeft, top: finalTop };
  }, [containerEl, svgX, svgY]);

  if (isLoading) {
    return (
      <div
        data-popover
        className="fixed z-50 bg-white rounded-lg shadow-lg border border-gray-200 p-3 text-center text-sm text-gray-400"
        style={{ left, top, width: 220 }}
      >
        Cargando...
      </div>
    );
  }

  if (!data) return null;

  const { nombre, apellido, provincia, bloque, stats } = data;

  return (
    <div
      data-popover
      className="fixed z-50 bg-white rounded-xl shadow-xl border border-gray-200 p-4 text-sm"
      style={{ left, top, width: 220 }}
      onMouseLeave={onClose}
    >
      {/* Header with party color indicator */}
      <div className="flex items-center gap-2 mb-3">
        <span
          className="w-3 h-3 rounded-full shrink-0"
          style={{ backgroundColor: bloque.color || '#d1d5db' }}
        />
        <div className="min-w-0">
          <p className="font-semibold text-gray-900 truncate">
            {nombre} {apellido}
          </p>
          <p className="text-xs text-gray-500 truncate">
            {provincia.nombre} · {bloque.nombre}
          </p>
        </div>
      </div>

      {/* Stats grid */}
      <div className="grid grid-cols-2 gap-2 text-xs">
        <div className="bg-gray-50 rounded-lg p-2">
          <p className="text-gray-400">Años en el cargo</p>
          <p className="font-semibold text-gray-800">{stats.aniosTrabajando}</p>
        </div>
        <div className="bg-gray-50 rounded-lg p-2">
          <p className="text-gray-400">Proyectos votados</p>
          <p className="font-semibold text-gray-800">{stats.proyectosPresentados}</p>
        </div>
        <div className="bg-green-50 rounded-lg p-2">
          <p className="text-green-600">Afirmativos</p>
          <p className="font-semibold text-green-700">{stats.afirmativos}</p>
        </div>
        <div className="bg-red-50 rounded-lg p-2">
          <p className="text-red-500">Negativos</p>
          <p className="font-semibold text-red-600">{stats.negativos}</p>
        </div>
        <div className="bg-yellow-50 rounded-lg p-2">
          <p className="text-yellow-600">Abstenciones</p>
          <p className="font-semibold text-yellow-700">{stats.abstenciones}</p>
        </div>
        <div className="bg-gray-100 rounded-lg p-2">
          <p className="text-gray-500">Ausentes</p>
          <p className="font-semibold text-gray-600">{stats.ausentes}</p>
        </div>
      </div>

      {/* Presentismo bar */}
      <div className="mt-2">
        <div className="flex justify-between text-xs text-gray-400 mb-1">
          <span>Presentismo</span>
          <span className="font-medium text-gray-600">{stats.presentismo}%</span>
        </div>
        <div className="w-full bg-gray-200 rounded-full h-1.5">
          <div
            className="bg-blue-500 h-1.5 rounded-full transition-all"
            style={{ width: `${Math.min(100, parseFloat(stats.presentismo))}%` }}
          />
        </div>
      </div>
    </div>
  );
}