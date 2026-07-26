import { useParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import api from '../lib/api';

function ResultCard({ label, value, color }: { label: string; value: number; color?: string }) {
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
      {valor.charAt(0) + valor.slice(1).toLowerCase()}
    </span>
  );
}

export default function LeyDetailPage() {
  const { id } = useParams();

  const { data: ley, isLoading } = useQuery({
    queryKey: ['ley', id],
    queryFn: () => api.get(`/leyes/${id}`).then((r) => r.data),
  });

  const { data: votosData } = useQuery({
    queryKey: ['ley', id, 'votos'],
    queryFn: () => api.get(`/leyes/${id}/votos`, { params: { limit: 300 } }).then((r) => r.data),
  });

  if (isLoading) {
    return (
      <div className="bg-white rounded-lg border border-gray-200 p-12 text-center text-gray-400">
        Cargando ley...
      </div>
    );
  }

  if (!ley) {
    return (
      <div className="text-center py-12">
        <p className="text-gray-500">Ley no encontrada</p>
        <Link to="/leyes" className="text-blue-600 text-sm mt-2 inline-block">
          ← Volver al listado
        </Link>
      </div>
    );
  }

  const votos = votosData?.data || [];
  const grouped: Record<string, any[]> = {};
  votos.forEach((v: any) => {
    const key = v.valor;
    if (!grouped[key]) grouped[key] = [];
    grouped[key].push(v);
  });

  return (
    <div>
      <Link to="/leyes" className="text-sm text-blue-600 hover:text-blue-800 flex items-center gap-1 mb-4">
        <ArrowLeft className="w-4 h-4" /> Volver al listado
      </Link>

      <div className="bg-white rounded-lg border border-gray-200 p-6">
        <h1 className="text-xl font-bold mb-2">{ley.titulo}</h1>

        <div className="flex flex-wrap gap-3 text-sm text-gray-600 mb-4">
          <span>📅 {new Date(ley.fecha).toLocaleDateString('es-AR')}</span>
          {ley.tipo && <span className="bg-gray-100 px-2 py-0.5 rounded text-xs">{ley.tipo}</span>}
          {ley.expediente && <span>Exp: {ley.expediente}</span>}
          {ley.resultado && <span className="font-medium">{ley.resultado}</span>}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mb-6">
          <ResultCard label="Afirmativos" value={ley.votosAfirmativos} color="text-green-600" />
          <ResultCard label="Negativos" value={ley.votosNegativos} color="text-red-600" />
          <ResultCard label="Abstenciones" value={ley.abstenciones} color="text-yellow-600" />
          <ResultCard label="Ausentes" value={ley.ausentes} color="text-gray-500" />
          <ResultCard label="Total" value={ley.votosAfirmativos + ley.votosNegativos + ley.abstenciones + ley.ausentes} />
        </div>

        <h2 className="text-lg font-semibold mb-3">Votos ({votos.length})</h2>

        {Object.entries(grouped).map(([valor, items]) => (
          <div key={valor} className="mb-4">
            <h3 className="text-sm font-medium text-gray-500 mb-2">
              <VotoBadge valor={valor} /> ({items.length})
            </h3>
            <div className="flex flex-wrap gap-2">
              {items.map((v: any) => (
                <Link
                  key={v.id}
                  to={`/legisladores/${v.legislador.id}`}
                  className="text-xs px-2 py-1 bg-gray-50 rounded-md border border-gray-200 hover:border-blue-300 hover:bg-blue-50 transition-all"
                >
                  {v.legislador.nombre} {v.legislador.apellido}
                  <span className="text-gray-400 ml-1">({v.legislador.bloque?.nombre})</span>
                </Link>
              ))}
            </div>
          </div>
        ))}

        {votos.length === 0 && (
          <p className="text-gray-500 text-sm">No hay votos registrados para esta ley.</p>
        )}
      </div>
    </div>
  );
}
