import { useQuery } from '@tanstack/react-query';
import api from '../../lib/api';
import { useSpeeches } from '../../contexts/SpeechesContext';
import LegisladorFoto from './LegisladorFoto';

interface Intervencion {
  id: number;
  legisladorId: number | null;
  leyId: number | null;
  texto: string;
  pagina: number;
  ordenDia: string | null;
  fuente: string;
  /** Custom display name for Presidencia/Secretaría entries (no legislador in DB) */
  nombreSpeaker: string | null;
  legislador: {
    id: number;
    nombre: string;
    apellido: string;
    fotoUrl: string | null;
  } | null;
}

interface SpeechesSectionProps {
  leyId: number;
}

/**
 * Displays the list of speeches (intervenciones) for a given ley.
 * Hovering a speech card highlights the corresponding banca in the hemiciclo SVG.
 * Presidencial/Secretaría speeches (legisladorId=null) show their nombreSpeaker instead.
 */
export default function SpeechesSection({ leyId }: SpeechesSectionProps) {
  const { hoveredLegisladorId, setHoveredLegisladorId } = useSpeeches();

  const { data, isLoading, error } = useQuery<{ data: Intervencion[] }>({
    queryKey: ['leyes', leyId, 'intervenciones'],
    queryFn: () => api.get(`/leyes/${leyId}/intervenciones`).then((r) => r.data),
    enabled: !!leyId,
  });

  if (isLoading) {
    return (
      <div className="p-6 text-center text-gray-500">Cargando discursos...</div>
    );
  }

  if (error) {
    return (
      <div className="p-6 text-center text-red-500">Error al cargar discursos</div>
    );
  }

  const intervenciones = data?.data || [];

  if (intervenciones.length === 0) {
    return (
      <div className="p-6 text-center text-gray-500">
        No hay discursos registrados para esta ley.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <h3 className="text-lg font-semibold text-gray-800 mb-3">
        Discursos en sesión ({intervenciones.length})
      </h3>
      {intervenciones.map((s) => {
        const isHovered = hoveredLegisladorId === s.legisladorId;
        // Use nombreSpeaker if no legislador (Presidencia/Secretaría)
        const fullName = s.legislador
          ? `${s.legislador.apellido}, ${s.legislador.nombre}`
          : s.nombreSpeaker || 'Presidencia';
        const isRoleBased = !s.legisladorId;
        return (
          <div
            key={s.id}
            className={`p-4 rounded-lg border cursor-pointer transition-all ${
              isHovered
                ? 'border-blue-500 bg-blue-50 shadow-md'
                : isRoleBased
                ? 'border-purple-200 bg-purple-50/30 hover:border-purple-400'
                : 'border-gray-200 bg-white hover:border-gray-400'
            }`}
            onMouseEnter={() => setHoveredLegisladorId(s.legisladorId)}
            onMouseLeave={() => setHoveredLegisladorId(null)}
          >
            <div className="flex items-start gap-3 mb-2">
              <LegisladorFoto
                fotoUrl={s.legislador?.fotoUrl}
                size="md"
                alt={fullName}
              />
              <div className="flex-1 min-w-0">
                <div className="flex items-start justify-between gap-2">
                  <div className={`font-medium ${isRoleBased ? 'text-purple-900' : 'text-gray-900'}`}>
                    {fullName}
                    {isRoleBased && (
                      <span className="ml-2 text-xs px-1.5 py-0.5 bg-purple-100 text-purple-700 rounded">
                        {fullName.includes('Secretar') ? 'Secretaría' : 'Presidencia'}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-gray-500 whitespace-nowrap shrink-0">
                    p. {s.pagina}
                    {s.ordenDia && ` · ${s.ordenDia}`}
                  </div>
                </div>
                <p className="text-sm text-gray-700 leading-relaxed mt-1">{s.texto}</p>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}