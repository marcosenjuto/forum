import { Outlet, Link, useLocation } from 'react-router-dom';
import { User, Star, BarChart3, Scale } from 'lucide-react';

const navItems = [
  { to: '/', label: 'Hemiciclo', icon: null },
  { to: '/legisladores', label: 'Legisladores', icon: User },
  { to: '/leyes', label: 'Leyes', icon: Scale },
  { to: '/comparador', label: 'Comparador', icon: BarChart3 },
  { to: '/rankings', label: 'Rankings', icon: BarChart3 },
];

export default function Layout() {
  const location = useLocation();

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white border-b border-gray-200 sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 h-14 flex items-center justify-between">
          <Link to="/" className="text-xl font-bold text-blue-700">
            forum
          </Link>

          <nav className="hidden md:flex items-center gap-1">
            {navItems.map((item) => {
              const isActive = location.pathname === item.to;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-blue-50 text-blue-700'
                      : 'text-gray-600 hover:text-gray-900 hover:bg-gray-100'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-2">
            <Link
              to="/favoritos"
              className="p-2 text-gray-500 hover:text-yellow-500 rounded-md hover:bg-gray-100"
              title="Favoritos"
            >
              <Star className="w-5 h-5" />
            </Link>
            <Link
              to="/login"
              className="text-sm text-gray-600 hover:text-gray-900 px-3 py-1.5 rounded-md hover:bg-gray-100"
            >
              Ingresar
            </Link>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-6">
        <Outlet />
      </main>

      <footer className="border-t border-gray-200 bg-white mt-12">
        <div className="max-w-7xl mx-auto px-4 py-6 text-center text-sm text-gray-500">
          forum — Datos del Congreso Argentino. Fuente: Cámara de Diputados de la Nación.
        </div>
      </footer>
    </div>
  );
}