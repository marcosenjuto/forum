import { useQuery } from '@tanstack/react-query';
import api from '../../lib/api';

interface FilterBarProps {
  onFilterChange: (filters: { provinciaId?: number; bloqueId?: number; anio?: number; tipo?: string }) => void;
  showProvincia?: boolean;
  showBloque?: boolean;
  showAnio?: boolean;
  showTipo?: boolean;
  currentFilters: {
    provinciaId?: number;
    bloqueId?: number;
    anio?: number;
    tipo?: string;
  };
}

export default function FilterBar({
  onFilterChange,
  showProvincia = true,
  showBloque = true,
  showAnio = false,
  showTipo = false,
  currentFilters,
}: FilterBarProps) {
  const { data: provinciasData } = useQuery({
    queryKey: ['provincias'],
    queryFn: () => api.get('/provincias').then((r) => r.data),
  });

  const { data: bloquesData } = useQuery({
    queryKey: ['bloques'],
    queryFn: () => api.get('/bloques', { params: { camara: 'DIPUTADOS' } }).then((r) => r.data),
  });

  const provincias = provinciasData?.data || [];
  const bloques = bloquesData?.data || [];

  return (
    <div className="flex flex-wrap gap-3 mb-4">
      {showProvincia && (
        <select
          className="border border-gray-300 rounded-md px-3 py-1.5 text-sm bg-white"
          value={currentFilters.provinciaId || ''}
          onChange={(e) =>
            onFilterChange({
              ...currentFilters,
              provinciaId: e.target.value ? parseInt(e.target.value) : undefined,
            })
          }
        >
          <option value="">Todas las provincias</option>
          {provincias.map((p: any) => (
            <option key={p.id} value={p.id}>
              {p.nombre} ({p._count?.legisladores || 0})
            </option>
          ))}
        </select>
      )}

      {showBloque && (
        <select
          className="border border-gray-300 rounded-md px-3 py-1.5 text-sm bg-white"
          value={currentFilters.bloqueId || ''}
          onChange={(e) =>
            onFilterChange({
              ...currentFilters,
              bloqueId: e.target.value ? parseInt(e.target.value) : undefined,
            })
          }
        >
          <option value="">Todos los bloques</option>
          {bloques.map((b: any) => (
            <option key={b.id} value={b.id}>
              {b.nombre} ({b._count?.legisladores || 0})
            </option>
          ))}
        </select>
      )}

      {showAnio && (
        <select
          className="border border-gray-300 rounded-md px-3 py-1.5 text-sm bg-white"
          value={currentFilters.anio || ''}
          onChange={(e) =>
            onFilterChange({
              ...currentFilters,
              anio: e.target.value ? parseInt(e.target.value) : undefined,
            })
          }
        >
          <option value="">Todos los años</option>
          {[2026, 2025, 2024, 2023, 2022, 2021, 2020, 2019].map((y) => (
            <option key={y} value={y}>{y}</option>
          ))}
        </select>
      )}

      {showTipo && (
        <select
          className="border border-gray-300 rounded-md px-3 py-1.5 text-sm bg-white"
          value={currentFilters.tipo || ''}
          onChange={(e) =>
            onFilterChange({
              ...currentFilters,
              tipo: e.target.value || undefined,
            })
          }
        >
          <option value="">Todos los tipos</option>
          <option value="LEY">Ley</option>
          <option value="RESOLUCION">Resolución</option>
          <option value="DECLARACION">Declaración</option>
        </select>
      )}
    </div>
  );
}
