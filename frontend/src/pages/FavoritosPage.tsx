import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import api from '../lib/api';
import { Star } from 'lucide-react';

export default function FavoritosPage() {
  const { user } = useAuth();

  const { data, isLoading } = useQuery({
    queryKey: ['favoritos'],
    queryFn: () => api.get('/favoritos').then((r) => r.data),
    enabled: !!user,
  });

  const favoritos = data?.data || [];

  if (!user) {
    return (
      <div className="max-w-md mx-auto mt-12 text-center">
        <Star className="w-12 h-12 text-gray-300 mx-auto mb-4" />
        <h1 className="text-2xl font-bold mb-2">Mis Favoritos</h1>
        <p className="text-gray-500 mb-4">Iniciá sesión para guardar legisladores y leyes favoritas.</p>
        <Link
          to="/login"
          className="inline-block bg-blue-600 text-white px-4 py-2 rounded-md text-sm hover:bg-blue-700"
        >
          Iniciar Sesión
        </Link>
      </div>
    );
  }

  return (
    <div>
      <h1 className="text-2xl font-bold mb-4">Mis Favoritos</h1>

      {isLoading ? (
        <div className="bg-white rounded-lg border border-gray-200 p-8 text-center text-gray-400">
          Cargando favoritos...
        </div>
      ) : (
        <div className="space-y-4">
          <div>
            <h2 className="text-lg font-semibold mb-3">
              Legisladores ({favoritos.filter((f: any) => f.tipo === 'LEGISLADOR').length})
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {favoritos
                .filter((f: any) => f.tipo === 'LEGISLADOR')
                .map((f: any) => (
                  <Link
                    key={f.id}
                    to={`/legisladores/${f.legislador?.id}`}
                    className="flex items-center gap-3 p-3 bg-white rounded-lg border border-gray-200 hover:border-blue-300 hover:shadow-sm transition-all"
                  >
                    <div
                      className="w-10 h-10 rounded-full flex items-center justify-center text-white text-sm font-bold"
                      style={{ backgroundColor: f.legislador?.bloque?.color || '#94a3b8' }}
                    >
                      {f.legislador?.nombre?.[0]}{f.legislador?.apellido?.[0]}
                    </div>
                    <div>
                      <p className="text-sm font-medium">
                        {f.legislador?.nombre} {f.legislador?.apellido}
                      </p>
                      <p className="text-xs text-gray-500">
                        {f.legislador?.bloque?.nombre}
                      </p>
                    </div>
                  </Link>
                ))}
            </div>
          </div>

          <div>
            <h2 className="text-lg font-semibold mb-3">
              Leyes ({favoritos.filter((f: any) => f.tipo === 'LEY').length})
            </h2>
            <div className="space-y-2">
              {favoritos
                .filter((f: any) => f.tipo === 'LEY')
                .map((f: any) => (
                  <Link
                    key={f.id}
                    to={`/leyes/${f.ley?.id}`}
                    className="block p-3 bg-white rounded-lg border border-gray-200 hover:border-blue-300 transition-all"
                  >
                    <p className="text-sm text-blue-700">{f.ley?.titulo}</p>
                    <p className="text-xs text-gray-500 mt-1">
                      {f.ley?.fecha && new Date(f.ley.fecha).toLocaleDateString('es-AR')}
                    </p>
                  </Link>
                ))}
            </div>
          </div>

          {favoritos.length === 0 && (
            <div className="bg-white rounded-lg border border-gray-200 p-8 text-center text-gray-500">
              <Star className="w-10 h-10 text-gray-300 mx-auto mb-3" />
              <p>Aún no tenés favoritos. ¡Guardá legisladores y leyes para verlos acá!</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}