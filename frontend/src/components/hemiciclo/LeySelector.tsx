import { useQuery } from '@tanstack/react-query';
import api from '../../lib/api';

interface LeySelectorProps {
  selectedLeyId: number | null;
  onSelectLey: (leyId: number | null) => void;
}

export default function LeySelector({ selectedLeyId, onSelectLey }: LeySelectorProps) {
  const { data: response, isLoading } = useQuery({
    queryKey: ['leyes', 'selector'],
    queryFn: () => api.get('/leyes', { params: { limit: 1000 } }).then((r) => r.data),
  });

  const leyesList: any[] = response?.data || [];

  // Extract unique years
  const years = [...new Set(leyesList.map((l: any) => l.anio))].sort((a: number, b: number) => b - a);

  const selectedLey = leyesList.find((l: any) => l.id === selectedLeyId);

  return (
    <div className="flex items-center gap-3 mb-4">
      <div>
        <label className="block text-xs font-medium text-gray-500 mb-1">Año</label>
        <select
          className="border border-gray-300 rounded-md px-3 py-1.5 text-sm bg-white"
          onChange={(e) => {
            const year = parseInt(e.target.value);
            const firstLeyOfYear = leyesList.find((l: any) => l.anio === year);
            onSelectLey(firstLeyOfYear?.id || null);
          }}
          value={selectedLey?.anio || ''}
        >
          <option value="">Todos</option>
          {years.map((y) => (
            <option key={y} value={y}>{y}</option>
          ))}
        </select>
      </div>

      <div className="flex-1">
        <label className="block text-xs font-medium text-gray-500 mb-1">Ley / Iniciativa</label>
        <select
          className="border border-gray-300 rounded-md px-3 py-1.5 text-sm bg-white w-full"
          onChange={(e) => onSelectLey(e.target.value ? parseInt(e.target.value) : null)}
          value={selectedLeyId || ''}
          disabled={isLoading}
        >
          <option value="">Vista por bloque</option>
          {leyesList
            .filter((l: any) => !selectedLey?.anio || l.anio === selectedLey.anio)
            .map((l: any) => (
              <option key={l.id} value={l.id}>
                {l.titulo.length > 80 ? l.titulo.substring(0, 80) + '...' : l.titulo}
              </option>
            ))}
        </select>
      </div>

      {selectedLeyId && (
        <button
          className="text-sm text-blue-600 hover:text-blue-800 mt-5"
          onClick={() => onSelectLey(null)}
        >
          Limpiar
        </button>
      )}
    </div>
  );
}
