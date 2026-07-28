import { useQuery } from '@tanstack/react-query';
import api from '../../lib/api';

interface LeySelectorProps {
  selectedLeyId: number | null;
  onSelectLey: (leyId: number | null) => void;
  selectedYear: number | null;
  onSelectYear: (year: number | null) => void;
}

export default function LeySelector({
  selectedLeyId,
  onSelectLey,
  selectedYear,
  onSelectYear,
}: LeySelectorProps) {
  const { data: response, isLoading } = useQuery({
    queryKey: ['leyes', 'selector'],
    queryFn: () => api.get('/leyes/selector').then((r) => r.data),
  });

  const leyes: any[] = response?.data || response || [];

  // Extract unique years from all leyes
  const years = [...new Set(leyes.map((l: any) => l.anio))].sort((a: number, b: number) => b - a);

  // Filter leyes by selected year
  const filteredLeyes = selectedYear
    ? leyes.filter((l: any) => l.anio === selectedYear)
    : [];

  return (
    <div className="flex items-center gap-3 mb-4">
      <div>
        <label className="block text-xs font-medium text-gray-500 mb-1">Año</label>
        <select
          className="border border-gray-300 rounded-md px-3 py-1.5 text-sm bg-white"
          onChange={(e) => {
            const year = e.target.value ? parseInt(e.target.value) : null;
            onSelectYear(year);
            onSelectLey(null); // Clear selected ley when changing year
          }}
          value={selectedYear || ''}
        >
          <option value="">Actualidad</option>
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
          disabled={isLoading || !selectedYear}
        >
          <option value="">Vista por bloque</option>
          {filteredLeyes.map((l: any) => (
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
