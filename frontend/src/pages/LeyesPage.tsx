import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import api from '../lib/api';
import FilterBar from '../components/shared/FilterBar';
import Pagination from '../components/shared/Pagination';

export default function LeyesPage() {
  const [filters, setFilters] = useState<{ anio?: number; tipo?: string; search?: string }>({});
  const [page, setPage] = useState(1);

  const { data, isLoading } = useQuery({
    queryKey: ['leyes', filters, page],
    queryFn: () =>
      api
        .get('/leyes', {
          params: { ...filters, page, limit: 20 },
        })
        .then((r) => r.data),
  });

  const leyes = data?.data || [];
  const meta = data?.meta || { page: 1, totalPages: 1, total: 0 };

  return (
    <div>
      <h1 className="text-2xl font-bold mb-4">Leyes</h1>

      <div className="flex flex-col sm:flex-row gap-3 mb-4">
        <FilterBar onFilterChange={setFilters} currentFilters={filters} showProvincia={false} showBloque={false} showAnio showTipo />
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input
            type="text"
            placeholder="Buscar por título..."
            className="border border-gray-300 rounded-md pl-9 pr-3 py-1.5 text-sm w-56"
            value={filters.search || ''}
            onChange={(e) => {
              setFilters((f) => ({ ...f, search: e.target.value }));
              setPage(1);
            }}
          />
        </div>
      </div>

      {isLoading ? (
        <div className="bg-white rounded-lg border border-gray-200 p-12 text-center text-gray-400">
          Cargando leyes...
        </div>
      ) : (
        <>
          <p className="text-sm text-gray-500 mb-4">{meta.total} leyes encontradas</p>

          <div className="space-y-2">
            {leyes.map((l: any) => (
              <Link
                key={l.id}
                to={`/leyes/${l.id}`}
                className="block p-4 bg-white rounded-lg border border-gray-200 hover:border-blue-300 hover:shadow-sm transition-all"
              >
                <div className="flex justify-between items-start gap-3">
                  <h3 className="text-sm font-medium text-blue-700 hover:text-blue-900">
                    {l.titulo}
                  </h3>
                  <div className="flex items-center gap-2 shrink-0">
                    {l.tipo && (
                      <span className="text-xs bg-gray-100 text-gray-600 px-1.5 py-0.5 rounded">
                        {l.tipo}
                      </span>
                    )}
                    <span className="text-xs text-gray-400 whitespace-nowrap">
                      {new Date(l.fecha).toLocaleDateString('es-AR')}
                    </span>
                  </div>
                </div>
                <div className="flex gap-4 mt-2 text-xs text-gray-500">
                  <span>✅ {l.votosAfirmativos}</span>
                  <span>❌ {l.votosNegativos}</span>
                  <span>⚠️ {l.abstenciones}</span>
                  <span>⏸️ {l.ausentes}</span>
                  {l.resultado && (
                    <span className="font-medium text-gray-700">{l.resultado}</span>
                  )}
                </div>
              </Link>
            ))}
          </div>

          {leyes.length === 0 && (
            <div className="bg-white rounded-lg border border-gray-200 p-8 text-center text-gray-500">
              No se encontraron leyes con esos filtros.
            </div>
          )}

          <Pagination page={meta.page} totalPages={meta.totalPages} onPageChange={setPage} />
        </>
      )}
    </div>
  );
}