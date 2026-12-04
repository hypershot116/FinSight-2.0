import { Suspense, lazy } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AppMotionRoot } from './components/MotionPrimitives';
import { NetworkStatusOverlay } from './components/NetworkStatusOverlay';
const Auth = lazy(() => import('./pages/Auth'));
import { RegisterPage } from './pages/RegisterPage';
const Dashboard = lazy(() => import('./pages/Dashboard'));
import { AdminDashboard } from './pages/AdminDashboard';
import { ForgotPassword } from './pages/ForgotPassword';
import { ResetPassword } from './pages/ResetPassword';

const ProtectedRoute = ({ children }: { children: JSX.Element }) => {
  const { isAuthenticated } = useAuth();
  return isAuthenticated ? children : <Navigate to="/login" replace />;
};

const PublicRoute = ({ children }: { children: JSX.Element }) => {
  const { isAuthenticated } = useAuth();
  return isAuthenticated ? <Navigate to="/" replace /> : children;
};

function AppRoutes() {
  return (
    <div className="obsidian-glass-theme min-h-screen">
      <NetworkStatusOverlay />
      <Suspense
        fallback={
          <div className="min-h-screen flex items-center justify-center text-slate-400 font-medium tracking-wide">
            <span className="inline-block w-2.5 h-2.5 rounded-full bg-blue-500 animate-ping mr-3" />
            Loading FinSight 2.0...
          </div>
        }
      >
        <Routes>
          <Route
            path="/login"
            element={
              <PublicRoute>
                <Auth />
              </PublicRoute>
            }
          />
          <Route
            path="/register"
            element={
              <PublicRoute>
                <RegisterPage />
              </PublicRoute>
            }
          />
          <Route
            path="/forgot-password"
            element={
              <PublicRoute>
                <ForgotPassword />
              </PublicRoute>
            }
          />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <Dashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin"
            element={
              <ProtectedRoute>
                <AdminDashboard />
              </ProtectedRoute>
            }
          />
        </Routes>
      </Suspense>
    </div>
  );
}

export default function App() {
  return (
    <AppMotionRoot>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </AppMotionRoot>
  );
}
