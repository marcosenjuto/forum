import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import api from '../lib/api';
import FilterBar from '../components/shared/FilterBar';
import Pagination from '../components/shared/Pagination';

export default function LegisladoresPage() {
  const [filters, setFilters] = useState<{ provinciaId?: number; bloqueId?: number; search?: string }>({});
  const [page, setPage] = useState(1);

  const { data, isLoading } = useQuery({
    queryKey: ['legisladores', filters, page],
    queryFn: () =>
      api
        .get('/legisladores', {
          params: { ...filters, page, limit: 24 },
        })
        .then((r) => r.data),
  });

  const legisladores = data?.data || [];
  const meta = data?.meta || { page: 1, totalPages: 1, total: 0 };

  return (
    <div>
      <h1 className="text-2xl font-bold mb-4">Legisladores</h1>

      <div className="flex flex-col sm:flex-row gap-3 mb-4">
        <FilterBar onFilterChange={setFilters} currentFilters={filters} />
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input
            type="text"
            placeholder="Buscar por nombre..."
            className="border border-gray-300 rounded-md pl-9 pr-3 py-1.5 text-sm w-48"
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
          Cargando legisladores...
        </div>
      ) : (
        <>
          <p className="text-sm text-gray-500 mb-4">{meta.total} diputados encontrados</p>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {legisladores.map((l: any) => (
              <Link
                key={l.id}
                to={`/legisladores/${l.id}`}
                className="flex items-center gap-3 p-3 bg-white rounded-lg border border-gray-200 hover:border-blue-300 hover:shadow-sm transition-all"
              >
                <div
                  className="w-10 h-10 rounded-full shrink-0 flex items-center justify-center text-white text-sm font-bold"
                  style={{ backgroundColor: l.bloque?.color || '#94a3b8' }}
                >
                  {l.nombre[0]}{l.apellido[0]}
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-medium truncate">
                    {l.nombre} {l.apellido}
                  </p>
                  <p className="text-xs text-gray-500 truncate">
                    {l.bloque?.nombre} · {l.provincia?.nombre}
                  </p>
                </div>
              </Link>
            ))}
          </div>

          {legisladores.length === 0 && (
            <div className="bg-white rounded-lg border border-gray-200 p-8 text-center text-gray-500">
              No se encontraron legisladores con esos filtros.
            </div>
          )}

          <Pagination page={meta.page} totalPages={meta.totalPages} onPageChange={setPage} />
        </>
      )}
    </div>
  );
}