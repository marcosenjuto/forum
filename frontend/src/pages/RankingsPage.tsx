import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import api from '../lib/api';
import FilterBar from '../components/shared/FilterBar';

type SortField = 'presentismo' | 'afirmativos' | 'negativos' | 'abstenciones';

export default function RankingsPage() {
  const [sortBy, setSortBy] = useState<SortField>('presentismo');
  const [filters, setFilters] = useState<{ provinciaId?: number; bloqueId?: number }>({});

  const { data: legisladoresData, isLoading } = useQuery({
    queryKey: ['legisladores', 'all'],
    queryFn: () => api.get('/legisladores', { params: { limit: 300 } }).then((r) => r.data),
  });

  const legisladores = legisladoresData?.data || [];

  const filtered = legisladores
    .filter((l: any) => {
      if (filters.provinciaId && l.provinciaId !== filters.provinciaId) return false;
      if (filters.bloqueId && l.bloqueId !== filters.bloqueId) return false;
      return true;
    })
    .sort((a: any, b: any) => {
      const aStats = a.stats || {};
      const bStats = b.stats || {};
      return (bStats[sortBy] || 0) - (aStats[sortBy] || 0);
    })
    .slice(0, 50);

  const sortOptions: { value: SortField; label: string }[] = [
    { value: 'presentismo', label: 'Presentismo' },
    { value: 'afirmativos', label: 'Votos afirmativos' },
    { value: 'negativos', label: 'Votos negativos' },
    { value: 'abstenciones', label: 'Abstenciones' },
  ];

  return (
    <div>
      <h1 className="text-2xl font-bold mb-4">Rankings</h1>

      <div className="flex flex-wrap gap-3 mb-4 items-end">
        <FilterBar
          onFilterChange={setFilters}
          currentFilters={filters}
          showAnio={false}
          showTipo={false}
        />

        <div>
          <label className="block text-xs font-medium text-gray-500 mb-1">Ordenar por</label>
          <select
            className="border border-gray-300 rounded-md px-3 py-1.5 text-sm bg-white"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortField)}
          >
            {sortOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
        </div>
      </div>

      {isLoading ? (
        <div className="bg-white rounded-lg border border-gray-200 p-12 text-center text-gray-400">
          Cargando rankings...
        </div>
      ) : (
        <div className="bg-white rounded-lg border border-gray-200 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-200 text-left text-gray-500">
                <th className="py-3 px-4 font-medium w-12">#</th>
                <th className="py-3 px-4 font-medium">Diputado</th>
                <th className="py-3 px-4 font-medium">Bloque</th>
                <th className="py-3 px-4 font-medium">Provincia</th>
                <th className="py-3 px-4 font-medium text-right">Presentismo</th>
                <th className="py-3 px-4 font-medium text-right">Afirmativos</th>
                <th className="py-3 px-4 font-medium text-right">Negativos</th>
                <th className="py-3 px-4 font-medium text-right">Abstenciones</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((l: any, i: number) => {
                const s = l.stats || {};
                return (
                  <tr key={l.id} className="border-b border-gray-100 hover:bg-gray-50">
                    <td className="py-2 px-4 text-gray-400 font-mono">{i + 1}</td>
                    <td className="py-2 px-4">
                      <Link to={`/legisladores/${l.id}`} className="text-blue-600 hover:text-blue-800 font-medium">
                        {l.nombre} {l.apellido}
                      </Link>
                    </td>
                    <td className="py-2 px-4 text-gray-600">{l.bloque?.nombre}</td>
                    <td className="py-2 px-4 text-gray-600">{l.provincia?.nombre}</td>
                    <td className="py-2 px-4 text-right font-mono">{s.presentismo || 0}%</td>
                    <td className="py-2 px-4 text-right font-mono text-green-600">{s.afirmativos || 0}</td>
                    <td className="py-2 px-4 text-right font-mono text-red-600">{s.negativos || 0}</td>
                    <td className="py-2 px-4 text-right font-mono text-yellow-600">{s.abstenciones || 0}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {filtered.length === 0 && (
            <div className="p-8 text-center text-gray-500">
              No hay datos de rankings disponibles.
            </div>
          )}
        </div>
      )}
    </div>
  );
}