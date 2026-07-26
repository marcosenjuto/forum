import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import api from '../lib/api';

export default function ComparadorPage() {
  const [selectedIds, setSelectedIds] = useState<number[]>([]);

  const { data: legisladoresData } = useQuery({
    queryKey: ['legisladores', 'all'],
    queryFn: () => api.get('/legisladores', { params: { limit: 300 } }).then((r) => r.data),
  });

  const { data: comparacionData, isLoading } = useQuery({
    queryKey: ['comparador', selectedIds],
    queryFn: async () => {
      if (selectedIds.length < 2) return null;
      const results = await Promise.all(
        selectedIds.map((id) =>
          api.get(`/legisladores/${id}/votos`, { params: { limit: 200 } }).then((r) => ({
            legisladorId: id,
            votos: r.data.data || [],
          })),
        ),
      );
      return results;
    },
    enabled: selectedIds.length >= 2,
  });

  const legisladores = legisladoresData?.data || [];

  const toggleLegislador = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < 5 ? [...prev, id] : prev,
    );
  };

  const comparisonMatrix = computeComparison(comparacionData || [], selectedIds);

  return (
    <div>
      <h1 className="text-2xl font-bold mb-4">Comparador de Legisladores</h1>
      <p className="text-sm text-gray-500 mb-4">
        Seleccioná 2 a 5 diputados para comparar sus votos
      </p>

      <div className="bg-white rounded-lg border border-gray-200 p-4 mb-6">
        <div className="flex flex-wrap gap-2 mb-3">
          {selectedIds.map((id) => {
            const leg = legisladores.find((l: any) => l.id === id);
            return (
              <span
                key={id}
                className="inline-flex items-center gap-1 px-3 py-1 bg-blue-100 text-blue-800 rounded-full text-sm cursor-pointer hover:bg-blue-200"
                onClick={() => toggleLegislador(id)}
              >
                {leg?.nombre} {leg?.apellido} ✕
              </span>
            );
          })}
        </div>
        <select
          className="border border-gray-300 rounded-md px-3 py-1.5 text-sm bg-white w-full max-w-md"
          onChange={(e) => {
            const id = parseInt(e.target.value);
            if (id) toggleLegislador(id);
            e.target.value = '';
          }}
          value=""
        >
          <option value="">Agregar diputado...</option>
          {legisladores
            .filter((l: any) => !selectedIds.includes(l.id))
            .map((l: any) => (
              <option key={l.id} value={l.id}>
                {l.nombre} {l.apellido} ({l.bloque?.nombre})
              </option>
            ))}
        </select>
      </div>

      {isLoading && (
        <div className="bg-white rounded-lg border border-gray-200 p-8 text-center text-gray-400">
          Comparando votos...
        </div>
      )}

      {comparisonMatrix && selectedIds.length >= 2 && (
        <div className="bg-white rounded-lg border border-gray-200 p-6">
          <h2 className="text-lg font-semibold mb-4">Matriz de Coincidencia (%)</h2>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr>
                  <th className="pb-2 text-left text-gray-500 font-medium"></th>
                  {selectedIds.map((id) => {
                    const leg = legisladores.find((l: any) => l.id === id);
                    return (
                      <th key={id} className="pb-2 text-center text-gray-500 font-medium px-3">
                        {leg?.apellido}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {selectedIds.map((id1, i) => {
                  const leg1 = legisladores.find((l: any) => l.id === id1);
                  return (
                    <tr key={id1} className="border-t border-gray-100">
                      <td className="py-2 font-medium">{leg1?.apellido}</td>
                      {selectedIds.map((id2, j) => {
                        const match = comparisonMatrix.find(
                          (m) =>
                            (m.id1 === id1 && m.id2 === id2) ||
                            (m.id1 === id2 && m.id2 === id1),
                        );
                        const pct = match?.coincidencia || (i === j ? 100 : 0);
                        const bg =
                          i === j
                            ? 'bg-gray-50'
                            : pct >= 80
                              ? 'bg-green-50 text-green-700'
                              : pct >= 50
                                ? 'bg-yellow-50 text-yellow-700'
                                : 'bg-red-50 text-red-700';
                        return (
                          <td key={`${id1}-${id2}`} className={`py-2 text-center font-bold ${bg} rounded`}>
                            {pct}%
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

function computeComparison(
  data: Array<{ legisladorId: number; votos: any[] }>,
  ids: number[],
) {
  const results: Array<{ id1: number; id2: number; coincidencia: number }> = [];

  const voteMap = new Map<number, Map<number, string>>();
  data.forEach(({ legisladorId, votos }) => {
    const map = new Map<number, string>();
    votos.forEach((v: any) => map.set(v.leyId || v.ley?.id, v.valor));
    voteMap.set(legisladorId, map);
  });

  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      const map1 = voteMap.get(ids[i]);
      const map2 = voteMap.get(ids[j]);
      if (!map1 || !map2) continue;

      const commonLeyes = [...map1.keys()].filter((k) => map2.has(k));
      if (commonLeyes.length === 0) {
        results.push({ id1: ids[i], id2: ids[j], coincidencia: 0 });
        continue;
      }

      const matches = commonLeyes.filter((k) => map1.get(k) === map2.get(k)).length;
      const pct = Math.round((matches / commonLeyes.length) * 100);
      results.push({ id1: ids[i], id2: ids[j], coincidencia: pct });
    }
  }

  return results;
}