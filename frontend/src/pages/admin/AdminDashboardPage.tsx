import { useQuery } from '@tanstack/react-query';
import api from '../../lib/api';
import { useAuth } from '../../contexts/AuthContext';

export default function AdminDashboardPage() {
  const { user } = useAuth();

  const { data: stats, isLoading } = useQuery({
    queryKey: ['admin', 'stats'],
    queryFn: async () => {
      const [leg, leyes, provincias] = await Promise.all([
        api.get('/legisladores', { params: { limit: 1 } }).then((r) => r.data.meta),
        api.get('/leyes', { params: { limit: 1 } }).then((r) => r.data.meta),
        api.get('/provincias').then((r) => r.data),
      ]);
      return { legisladores: leg.total, leyes: leyes.total, provincias: provincias.length };
    },
  });

  if (!user || user.rol !== 'ADMIN') {
    return (
      <div className="text-center py-12">
        <p className="text-gray-500">Acceso restringido. Necesitás permisos de administrador.</p>
      </div>
    );
  }

  return (
    <div>
      <h1 className="text-2xl font-bold mb-6">Panel de Administración</h1>

      {isLoading ? (
        <div className="bg-white rounded-lg border border-gray-200 p-8 text-center text-gray-400">
          Cargando estadísticas...
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-8">
          <StatCard label="Legisladores" value={stats?.legisladores || 0} />
          <StatCard label="Leyes" value={stats?.leyes || 0} />
          <StatCard label="Provincias" value={stats?.provincias || 0} />
        </div>
      )}

      <div className="bg-white rounded-lg border border-gray-200 p-6">
        <h2 className="text-lg font-semibold mb-4">Acciones</h2>

        <div className="space-y-3">
          <div className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
            <div>
              <p className="text-sm font-medium">ETL — Importar datos</p>
              <p className="text-xs text-gray-500">Ejecutar pipeline de importación desde CKAN</p>
            </div>
            <button
              className="px-4 py-1.5 bg-blue-600 text-white text-sm rounded-md hover:bg-blue-700"
              onClick={async () => {
                try {
                  await api.post('/admin/etl/trigger');
                  alert('ETL ejecutado correctamente');
                } catch {
                  alert('Error al ejecutar ETL');
                }
              }}
            >
              Ejecutar ETL
            </button>
          </div>

          <div className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
            <div>
              <p className="text-sm font-medium">Gestión de legisladores</p>
              <p className="text-xs text-gray-500">Ver, editar y administrar diputados</p>
            </div>
            <span className="text-xs text-gray-400">Próximamente</span>
          </div>

          <div className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
            <div>
              <p className="text-sm font-medium">Gestión de leyes</p>
              <p className="text-xs text-gray-500">Ver, editar y administrar leyes</p>
            </div>
            <span className="text-xs text-gray-400">Próximamente</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function StatCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="bg-white rounded-lg border border-gray-200 p-6">
      <p className="text-sm text-gray-500">{label}</p>
      <p className="text-3xl font-bold text-gray-800 mt-1">{value}</p>
    </div>
  );
}