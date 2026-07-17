/**
 * Admin panel layout with responsive sidebar navigation.
 * Desktop: fixed sidebar. Mobile: hamburger toggle with slide-over overlay.
 */
import { useMemo, useState } from 'react';
import { NavLink, Outlet, useNavigate, useLocation } from 'react-router-dom';
import { LayoutDashboard, Users, Coins, ScrollText, ArrowLeft, Menu, X, Building2, Key, Code, AlertTriangle, CreditCard } from 'lucide-react';
import { Logo } from '../../components/Logo';
import { useAuth } from '../../contexts/AuthContext';

const allNavItems = [
  { to: '/admin', icon: LayoutDashboard, label: 'Dashboard', end: true, superAdminOnly: false },
  { to: '/admin/users', icon: Users, label: 'Users', end: false, superAdminOnly: true },
  { to: '/admin/organizations', icon: Building2, label: 'Organizations', end: false, superAdminOnly: false },
  { to: '/admin/credits', icon: Coins, label: 'Credits', end: false, superAdminOnly: true },
  { to: '/admin/payments', icon: CreditCard, label: 'Payments', end: false, superAdminOnly: false },
  { to: '/admin/sessions', icon: Code, label: 'Sessions', end: false, superAdminOnly: false },
  { to: '/admin/errors', icon: AlertTriangle, label: 'Error Logs', end: false, superAdminOnly: false },
  { to: '/admin/logs', icon: ScrollText, label: 'Activity Logs', end: false, superAdminOnly: false },
  { to: '/admin/api-keys', icon: Key, label: 'API Keys', end: false, superAdminOnly: false },
];

export default function AdminLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const isSuperAdmin = user?.role === 'super_admin';
  const navItems = useMemo(
    () => allNavItems.filter((item) => !item.superAdminOnly || isSuperAdmin),
    [isSuperAdmin],
  );

  // Current section label for the mobile header — pick the most specific match.
  const activeLabel = useMemo(() => {
    const match = [...navItems]
      .sort((a, b) => b.to.length - a.to.length)
      .find((item) =>
        item.end ? location.pathname === item.to : location.pathname.startsWith(item.to),
      );
    return match?.label ?? 'Admin';
  }, [navItems, location.pathname]);

  const sidebarContent = (
    <>
      <div className="p-5 border-b border-[var(--border-subtle)]">
        <div className="flex items-center gap-2.5 mb-4">
          <div className="w-8 h-8 rounded-lg bg-[var(--accent-muted)] flex items-center justify-center">
            <Logo size={16} className="text-[var(--accent)]" />
          </div>
          <span
            className="text-sm font-semibold text-[var(--text-primary)]"
            style={{ fontFamily: 'var(--font-heading)' }}
          >
            Admin Panel
          </span>
        </div>
        <button
          onClick={() => { navigate('/dashboard'); setSidebarOpen(false); }}
          className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)] hover:text-[var(--text-secondary)] transition-colors"
        >
          <ArrowLeft className="w-3 h-3" />
          Back to app
        </button>
      </div>

      <nav className="flex-1 p-3 space-y-1">
        {navItems.map(({ to, icon: Icon, label, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            onClick={() => setSidebarOpen(false)}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-[var(--accent-subtle)] text-[var(--accent)] border border-[var(--accent)]/15'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)] hover:bg-white/[0.03]'
              }`
            }
          >
            <Icon className="w-4 h-4" />
            {label}
          </NavLink>
        ))}
      </nav>
    </>
  );

  return (
    <div className="min-h-screen bg-[var(--bg-root)] flex grain-overlay">
      {/* Desktop sidebar */}
      <aside className="hidden md:flex w-60 border-r border-[var(--border-subtle)] bg-[var(--bg-surface)]/40 flex-col">
        {sidebarContent}
      </aside>

      {/* Mobile sidebar overlay */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-[100] md:hidden">
          {/* Backdrop */}
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setSidebarOpen(false)}
          />
          {/* Slide-over panel */}
          <aside className="absolute left-0 top-0 bottom-0 w-64 bg-[var(--bg-surface)] border-r border-[var(--border-subtle)] flex flex-col shadow-2xl">
            <div className="absolute top-4 right-4">
              <button
                onClick={() => setSidebarOpen(false)}
                className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-secondary)] rounded-lg transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main content */}
      <main className="flex-1 overflow-auto">
        {/* Mobile header with hamburger */}
        <div className="md:hidden sticky top-0 z-50 flex items-center gap-2 px-3 py-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-root)]/90 backdrop-blur-sm">
          <button
            onClick={() => setSidebarOpen(true)}
            aria-label="Open navigation menu"
            className="p-2.5 -ml-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] active:bg-white/[0.05] rounded-lg transition-colors"
          >
            <Menu className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-6 h-6 shrink-0 rounded-md bg-[var(--accent-muted)] flex items-center justify-center">
              <Logo size={12} className="text-[var(--accent)]" />
            </div>
            <div className="flex items-baseline gap-1.5 min-w-0">
              <span
                className="text-sm font-semibold text-[var(--text-primary)] truncate"
                style={{ fontFamily: 'var(--font-heading)' }}
              >
                {activeLabel}
              </span>
              <span className="text-[10px] text-[var(--text-subtle)] uppercase tracking-wider shrink-0" style={{ fontFamily: 'var(--font-mono)' }}>
                Admin
              </span>
            </div>
          </div>
        </div>

        <div className="max-w-5xl mx-auto p-4 md:p-6 lg:p-8">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
