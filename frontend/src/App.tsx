import { Routes, Route } from 'react-router-dom';
import Layout from './components/layout/Layout';
import ProtectedRoute from './components/auth/ProtectedRoute';
import AdminRoute from './components/auth/AdminRoute';
import HomePage from './pages/HomePage';
import LegisladoresPage from './pages/LegisladoresPage';
import LegisladorDetailPage from './pages/LegisladorDetailPage';
import LeyesPage from './pages/LeyesPage';
import LeyDetailPage from './pages/LeyDetailPage';
import ComparadorPage from './pages/ComparadorPage';
import RankingsPage from './pages/RankingsPage';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import FavoritosPage from './pages/FavoritosPage';
import AdminDashboardPage from './pages/admin/AdminDashboardPage';
import NotFoundPage from './pages/NotFoundPage';

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<HomePage />} />
        <Route path="/legisladores" element={<LegisladoresPage />} />
        <Route path="/legisladores/:id" element={<LegisladorDetailPage />} />
        <Route path="/leyes" element={<LeyesPage />} />
        <Route path="/leyes/:id" element={<LeyDetailPage />} />
        <Route path="/comparador" element={<ComparadorPage />} />
        <Route path="/rankings" element={<RankingsPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />

        {/* Protected: requires login */}
        <Route element={<ProtectedRoute />}>
          <Route path="/favoritos" element={<FavoritosPage />} />
        </Route>

        {/* Admin only */}
        <Route element={<AdminRoute />}>
          <Route path="/admin/*" element={<AdminDashboardPage />} />
        </Route>

        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
