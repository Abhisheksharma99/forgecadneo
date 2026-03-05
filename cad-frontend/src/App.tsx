/**
 * ForgeCadNeo - Multi-Tenant AI-Assisted CAD Reconstruction
 * Now with authentication and protected routes!
 */
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { AuthProvider } from './contexts/AuthContext';
import ProtectedRoute from './components/ProtectedRoute';
import AuthRedirect from './components/AuthRedirect';
import LoginPage from './pages/auth/LoginPage';
import SignupPage from './pages/auth/SignupPage';
import VerificationPendingPage from './pages/auth/VerificationPendingPage';
import VerifyEmailPage from './pages/auth/VerifyEmailPage';
import AdminRoute from './components/AdminRoute';
import { lazy, Suspense, useState, useEffect } from 'react';
import { CreditsExhaustedModal } from './components/CreditsExhaustedModal';
import { CommandPalette } from './components/CommandPalette';
import { KeyboardShortcutsHelp } from './components/KeyboardShortcutsHelp';
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts';

// Lazy-load heavy pages (opencv-ts, three.js, openscad stay out of initial bundle)
const LandingPage = lazy(() => import('./components/LandingPage').then(m => ({ default: m.LandingPage })));
const Dashboard = lazy(() => import('./components/Dashboard').then(m => ({ default: m.Dashboard })));
const ModernWorkflow = lazy(() => import('./components/modern/ModernWorkflow').then(m => ({ default: m.ModernWorkflow })));
const PromptWorkspace = lazy(() => import('./components/modern/PromptWorkspace').then(m => ({ default: m.PromptWorkspace })));
const ProfilePage = lazy(() => import('./pages/profile/ProfilePage'));
const AdminLayout = lazy(() => import('./pages/admin/AdminLayout'));
const AdminDashboard = lazy(() => import('./pages/admin/AdminDashboard'));
const UserManagement = lazy(() => import('./pages/admin/UserManagement'));
const CreditManagement = lazy(() => import('./pages/admin/CreditManagement'));
const ActivityLogs = lazy(() => import('./pages/admin/ActivityLogs'));
const OrganizationManagement = lazy(() => import('./pages/admin/OrganizationManagement'));
const AcceptInvitePage = lazy(() => import('./pages/auth/AcceptInvitePage'));
const ForgotPasswordPage = lazy(() => import('./pages/auth/ForgotPasswordPage'));
const ResetPasswordPage = lazy(() => import('./pages/auth/ResetPasswordPage'));
const ForceChangePasswordPage = lazy(() => import('./pages/auth/ForceChangePasswordPage'));

function LazyFallback() {
  return (
    <div className="min-h-screen bg-[var(--bg-root)] flex items-center justify-center">
      <div className="inline-block w-10 h-10 border-4 border-[var(--accent)] border-t-transparent rounded-full animate-spin" />
    </div>
  );
}

function AppShell() {
  const [showCreditsModal, setShowCreditsModal] = useState(false);
  const { showShortcutsHelp, setShowShortcutsHelp } = useKeyboardShortcuts();

  useEffect(() => {
    const handler = () => setShowCreditsModal(true);
    window.addEventListener('credits-exhausted', handler);
    return () => window.removeEventListener('credits-exhausted', handler);
  }, []);

  return (
    <>
      <Toaster
          position="top-right"
          toastOptions={{
            duration: 4000,
            style: {
              background: '#1a1a1d',
              color: '#fafaf9',
              borderRadius: '12px',
              padding: '14px 18px',
              border: '1px solid rgba(255,255,255,0.08)',
              fontSize: '13px',
              fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif",
              boxShadow: '0 12px 40px rgba(0, 0, 0, 0.5), 0 0 0 1px rgba(255,255,255,0.03)',
            },
            success: {
              iconTheme: {
                primary: '#34d399',
                secondary: '#1a1a1d',
              },
            },
            error: {
              iconTheme: {
                primary: '#f87171',
                secondary: '#1a1a1d',
              },
            },
          }}
        />

      <CreditsExhaustedModal open={showCreditsModal} onClose={() => setShowCreditsModal(false)} />
      <CommandPalette />
      <KeyboardShortcutsHelp isOpen={showShortcutsHelp} onClose={() => setShowShortcutsHelp(false)} />

      <Routes>
          {/* Public Routes - Redirect to dashboard if already logged in */}
          <Route
            path="/"
            element={
              <AuthRedirect>
                <Suspense fallback={<LazyFallback />}><LandingPage /></Suspense>
              </AuthRedirect>
            }
          />
          <Route
            path="/login"
            element={
              <AuthRedirect>
                <LoginPage />
              </AuthRedirect>
            }
          />
          <Route
            path="/signup"
            element={
              <AuthRedirect>
                <SignupPage />
              </AuthRedirect>
            }
          />

          {/* Verification routes (public) */}
          <Route path="/verification-pending" element={<VerificationPendingPage />} />
          <Route path="/verify-email" element={<VerifyEmailPage />} />
          <Route path="/accept-invite" element={<Suspense fallback={<LazyFallback />}><AcceptInvitePage /></Suspense>} />

          {/* Password reset routes */}
          <Route path="/forgot-password" element={<AuthRedirect><Suspense fallback={<LazyFallback />}><ForgotPasswordPage /></Suspense></AuthRedirect>} />
          <Route path="/reset-password" element={<Suspense fallback={<LazyFallback />}><ResetPasswordPage /></Suspense>} />
          <Route path="/force-change-password" element={<ProtectedRoute><Suspense fallback={<LazyFallback />}><ForceChangePasswordPage /></Suspense></ProtectedRoute>} />

          {/* Protected Routes */}
          <Route
            path="/dashboard"
            element={
              <ProtectedRoute>
                <Suspense fallback={<LazyFallback />}><Dashboard /></Suspense>
              </ProtectedRoute>
            }
          />
          <Route
            path="/app"
            element={
              <ProtectedRoute>
                <Suspense fallback={<LazyFallback />}><ModernWorkflow /></Suspense>
              </ProtectedRoute>
            }
          />
          <Route
            path="/create"
            element={
              <ProtectedRoute>
                <Suspense fallback={<LazyFallback />}><PromptWorkspace /></Suspense>
              </ProtectedRoute>
            }
          />
          <Route
            path="/profile"
            element={
              <ProtectedRoute>
                <Suspense fallback={<LazyFallback />}><ProfilePage /></Suspense>
              </ProtectedRoute>
            }
          />

          {/* Admin Routes */}
          <Route
            path="/admin"
            element={
              <AdminRoute>
                <Suspense fallback={<LazyFallback />}><AdminLayout /></Suspense>
              </AdminRoute>
            }
          >
            <Route index element={<Suspense fallback={<LazyFallback />}><AdminDashboard /></Suspense>} />
            <Route path="users" element={<Suspense fallback={<LazyFallback />}><UserManagement /></Suspense>} />
            <Route path="credits" element={<Suspense fallback={<LazyFallback />}><CreditManagement /></Suspense>} />
            <Route path="logs" element={<Suspense fallback={<LazyFallback />}><ActivityLogs /></Suspense>} />
            <Route path="organizations" element={<Suspense fallback={<LazyFallback />}><OrganizationManagement /></Suspense>} />
          </Route>

        {/* 404 - Redirect to home */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}

function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <AppShell />
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
