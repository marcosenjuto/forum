import { useQuery } from '@tanstack/react-query';
import api from '../../lib/api';

interface LegisladorMini {
  id: number;
  nombre: string;
  apellido: string;
  provincia: { nombre: string };
}

interface Similitud {
  bloqueId: number;
  nombre: string;
  color: string;
  similitud: number;
}

interface BloqueStats {
  bloque: { id: number; nombre: string; color: string };
  legisladores: LegisladorMini[];
  stats: {
    totalVotos: number;
    afirmativos: number;
    negativos: number;
    abstenciones: number;
    ausentes: number;
    presentismo: string;
    leyesVotadas: number;
  };
  similitudes: Similitud[];
}

interface BloqueDetailPanelProps {
  bloqueId: number;
  onClose: () => void;
}

export default function BloqueDetailPanel({ bloqueId, onClose }: BloqueDetailPanelProps) {
  const { data, isLoading } = useQuery({
    queryKey: ['bloque', bloqueId, 'stats'],
    queryFn: () =>
      api.get(`/bloques/${bloqueId}/stats`).then((r) => r.data.data as BloqueStats),
    staleTime: 120_000,
  });

  if (isLoading) {
    return (
      <div className="mt-4 p-6 bg-white rounded-xl border border-gray-200 shadow-sm animate-pulse">
        <div className="h-5 bg-gray-200 rounded w-48 mb-4" />
        <div className="grid grid-cols-3 gap-3 mb-4">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="h-16 bg-gray-100 rounded-lg" />
          ))}
        </div>
        <div className="h-4 bg-gray-200 rounded w-full" />
      </div>
    );
  }

  if (!data) return null;

  const { bloque, legisladores, stats, similitudes } = data;

  return (
    <div className="mt-4 bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between p-4 border-b border-gray-100" style={{ backgroundColor: bloque.color + '15' }}>
        <div className="flex items-center gap-3">
          <span
            className="w-4 h-4 rounded-full shrink-0"
            style={{ backgroundColor: bloque.color }}
          />
          <div>
            <h3 className="font-semibold text-gray-900">{bloque.nombre}</h3>
            <p className="text-xs text-gray-500">{legisladores.length} diputados</p>
          </div>
        </div>
        <button
          onClick={onClose}
          className="text-gray-400 hover:text-gray-600 transition-colors p-1 rounded-lg hover:bg-gray-100"
        >
          ✕
        </button>
      </div>

      <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Left column: stats + presentismo */}
        <div>
          <h4 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-3">Estadísticas de votación</h4>
          <div className="grid grid-cols-3 gap-2 text-xs">
            <div className="bg-gray-50 rounded-lg p-2.5">
              <p className="text-gray-400">Total votos</p>
              <p className="font-semibold text-gray-800 text-lg">{stats.totalVotos}</p>
            </div>
            <div className="bg-green-50 rounded-lg p-2.5">
              <p className="text-green-600">Afirmativos</p>
              <p className="font-semibold text-green-700 text-lg">{stats.afirmativos}</p>
            </div>
            <div className="bg-red-50 rounded-lg p-2.5">
              <p className="text-red-500">Negativos</p>
              <p className="font-semibold text-red-600 text-lg">{stats.negativos}</p>
            </div>
            <div className="bg-yellow-50 rounded-lg p-2.5">
              <p className="text-yellow-600">Abstenciones</p>
              <p className="font-semibold text-yellow-700">{stats.abstenciones}</p>
            </div>
            <div className="bg-gray-100 rounded-lg p-2.5">
              <p className="text-gray-500">Ausentes</p>
              <p className="font-semibold text-gray-600">{stats.ausentes}</p>
            </div>
            <div className="bg-blue-50 rounded-lg p-2.5">
              <p className="text-blue-600">Leyes votadas</p>
              <p className="font-semibold text-blue-700">{stats.leyesVotadas}</p>
            </div>
          </div>

          {/* Presentismo */}
          <div className="mt-3">
            <div className="flex justify-between text-xs text-gray-400 mb-1">
              <span>Presentismo del bloque</span>
              <span className="font-medium text-gray-600">{stats.presentismo}%</span>
            </div>
            <div className="w-full bg-gray-200 rounded-full h-2">
              <div
                className="bg-blue-500 h-2 rounded-full transition-all"
                style={{ width: `${Math.min(100, parseFloat(stats.presentismo))}%` }}
              />
            </div>
          </div>
        </div>

        {/* Right column: similitudes */}
        <div>
          <h4 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-3">Similitud con otros bloques</h4>
          <div className="space-y-2">
            {similitudes.slice(0, 8).map((s) => (
              <div key={s.bloqueId} className="flex items-center gap-2">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: s.color }}
                />
                <span className="text-xs text-gray-700 flex-1 truncate">{s.nombre}</span>
                <div className="w-24 bg-gray-200 rounded-full h-1.5 shrink-0">
                  <div
                    className="h-1.5 rounded-full transition-all"
                    style={{
                      width: `${s.similitud}%`,
                      backgroundColor: s.similitud > 70 ? '#22c55e' : s.similitud > 40 ? '#eab308' : '#ef4444',
                    }}
                  />
                </div>
                <span className="text-xs font-medium text-gray-500 w-8 text-right">{s.similitud}%</span>
              </div>
            ))}
            {similitudes.length === 0 && (
              <p className="text-xs text-gray-400">Sin datos de similitud</p>
            )}
          </div>
        </div>
      </div>

      {/* Legisladores list */}
      <div className="border-t border-gray-100 p-4">
        <h4 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-3">Diputados del bloque</h4>
        <div className="flex flex-wrap gap-1.5">
          {legisladores.map((l) => (
            <a
              key={l.id}
              href={`/legisladores/${l.id}`}
              className="text-xs bg-gray-50 hover:bg-gray-100 text-gray-700 px-2.5 py-1 rounded-full transition-colors"
            >
              {l.apellido}, {l.nombre}
            </a>
          ))}
        </div>
      </div>
    </div>
  );
}