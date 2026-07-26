import { useParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { useState } from 'react';
import api from '../lib/api';
import Pagination from '../components/shared/Pagination';

function StatCard({ label, value, color }: { label: string; value: number | string; color?: string }) {
  return (
    <div className="bg-gray-50 rounded-lg p-3 text-center">
      <p className="text-xs text-gray-500">{label}</p>
      <p className={`text-lg font-bold ${color || 'text-gray-800'}`}>{value}</p>
    </div>
  );
}

function VotoBadge({ valor }: { valor: string }) {
  const styles: Record<string, string> = {
    AFIRMATIVO: 'bg-green-100 text-green-700',
    NEGATIVO: 'bg-red-100 text-red-700',
    ABSTENCION: 'bg-yellow-100 text-yellow-700',
    AUSENTE: 'bg-gray-100 text-gray-500',
    PRESIDENTE: 'bg-blue-100 text-blue-700',
  };
  return (
    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${styles[valor] || 'bg-gray-100'}`}>
      {valor}
    </span>
  );
}

export default function LegisladorDetailPage() {
  const { id } = useParams();
  const [page, setPage] = useState(1);

  const { data: legislador, isLoading } = useQuery({
    queryKey: ['legislador', id],
    queryFn: () => api.get(`/legisladores/${id}`).then((r) => r.data),
  });

  const { data: votosData } = useQuery({
    queryKey: ['legislador', id, 'votos', page],
    queryFn: () =>
      api.get(`/legisladores/${id}/votos`, { params: { page, limit: 15 } }).then((r) => r.data),
  });

  if (isLoading) {
    return (
      <div className="bg-white rounded-lg border border-gray-200 p-12 text-center text-gray-400">
        Cargando legislador...
      </div>
    );
  }

  if (!legislador) {
    return (
      <div className="text-center py-12">
        <p className="text-gray-500">Legislador no encontrado</p>
        <Link to="/legisladores" className="text-blue-600 text-sm mt-2 inline-block">
          ← Volver al listado
        </Link>
      </div>
    );
  }

  const stats = legislador.stats || {};
  const votos = votosData?.data || [];
  const votosMeta = votosData?.meta || { page: 1, totalPages: 1 };

  return (
    <div>
      <Link to="/legisladores" className="text-sm text-blue-600 hover:text-blue-800 flex items-center gap-1 mb-4">
        <ArrowLeft className="w-4 h-4" /> Volver al listado
      </Link>

      <div className="bg-white rounded-lg border border-gray-200 p-6">
        <div className="flex items-start gap-4 mb-6">
          <div
            className="w-20 h-20 rounded-full flex items-center justify-center text-white text-2xl font-bold shrink-0"
            style={{ backgroundColor: legislador.bloque?.color || '#94a3b8' }}
          >
            {legislador.nombre?.[0] || '?'}{legislador.apellido?.[0] || '?'}
          </div>
          <div>
            <h1 className="text-2xl font-bold">{legislador.nombre} {legislador.apellido}</h1>
            <p className="text-gray-600">{legislador.bloque?.nombre} · {legislador.provincia?.nombre}</p>
            {legislador.email && <p className="text-sm text-gray-500 mt-1">{legislador.email}</p>}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mb-6">
          <StatCard label="Total votos" value={stats.totalVotos || 0} />
          <StatCard label="Afirmativos" value={stats.afirmativos || 0} color="text-green-600" />
          <StatCard label="Negativos" value={stats.negativos || 0} color="text-red-600" />
          <StatCard label="Abstenciones" value={stats.abstenciones || 0} color="text-yellow-600" />
          <StatCard label="Presentismo" value={`${stats.presentismo || 0}%`} />
        </div>

        <h2 className="text-lg font-semibold mb-3">Historial de votos</h2>

        {votos.length === 0 ? (
          <p className="text-gray-500 text-sm">No hay votos registrados.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-200 text-left text-gray-500">
                  <th className="pb-2 font-medium">Ley</th>
                  <th className="pb-2 font-medium">Fecha</th>
                  <th className="pb-2 font-medium">Tipo</th>
                  <th className="pb-2 font-medium">Voto</th>
                </tr>
              </thead>
              <tbody>
                {votos.map((v: any) => (
                  <tr key={v.id} className="border-b border-gray-100 hover:bg-gray-50">
                    <td className="py-2 pr-4">
                      <Link to={`/leyes/${v.ley.id}`} className="text-blue-600 hover:text-blue-800">
                        {v.ley.titulo.length > 70 ? v.ley.titulo.substring(0, 70) + '...' : v.ley.titulo}
                      </Link>
                    </td>
                    <td className="py-2 text-gray-500 whitespace-nowrap">
                      {new Date(v.ley.fecha).toLocaleDateString('es-AR')}
                    </td>
                    <td className="py-2">
                      <span className="text-xs bg-gray-100 px-1.5 py-0.5 rounded">{v.ley.tipo || '—'}</span>
                    </td>
                    <td className="py-2">
                      <VotoBadge valor={v.valor} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <Pagination page={votosMeta.page} totalPages={votosMeta.totalPages} onPageChange={setPage} />
      </div>
    </div>
  );
}
