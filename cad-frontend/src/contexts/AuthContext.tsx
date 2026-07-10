/**
 * Authentication Context
 * Manages user authentication state using HTTP-only cookies (secure token storage)
 *
 * Features:
 * - Tokens stored in HTTP-only cookies (XSS-safe)
 * - Automatic silent refresh before access token expires
 * - Listens for `auth-expired` events from the API client
 * - On refresh failure, redirects to login
 */

import { createContext, useContext, useState, useEffect, ReactNode, useCallback, useRef } from 'react';
import { authAPI, type User } from '../api/auth';
import { identifyUser, resetUser } from '../lib/analytics';

interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, username: string, password: string, fullName?: string, phone?: string, company?: string, jobTitle?: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshAuth: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// Refresh the access token 5 minutes before it expires.
// Access token lifetime is 60 min, so refresh every 55 min.
const REFRESH_INTERVAL_MS = 55 * 60 * 1000;

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const refreshTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  /**
   * Check if user is authenticated by calling /me endpoint.
   * Cookies are automatically sent with the request.
   */
  const checkAuth = useCallback(async () => {
    try {
      const userData = await authAPI.getCurrentUser();
      setUser(userData);
      return true;
    } catch {
      setUser(null);
      return false;
    }
  }, []);

  /**
   * Refresh authentication by calling the refresh endpoint.
   * The refresh token in the HTTP-only cookie is used automatically.
   */
  const refreshAuth = useCallback(async () => {
    try {
      await authAPI.refreshToken();
      await checkAuth();
    } catch (error) {
      console.error('Token refresh failed:', error);
      setUser(null);
      throw error;
    }
  }, [checkAuth]);

  /** Start a background timer that silently refreshes the access token */
  const startRefreshTimer = useCallback(() => {
    // Clear any existing timer
    if (refreshTimerRef.current) {
      clearInterval(refreshTimerRef.current);
    }

    refreshTimerRef.current = setInterval(async () => {
      try {
        await authAPI.refreshToken();
        // Don't call checkAuth to avoid re-renders; token is refreshed silently
      } catch {
        // Refresh failed — token likely expired; let the next API call handle 401
        if (refreshTimerRef.current) {
          clearInterval(refreshTimerRef.current);
          refreshTimerRef.current = null;
        }
      }
    }, REFRESH_INTERVAL_MS);
  }, []);

  const stopRefreshTimer = useCallback(() => {
    if (refreshTimerRef.current) {
      clearInterval(refreshTimerRef.current);
      refreshTimerRef.current = null;
    }
  }, []);

  // Initialize auth state on mount
  useEffect(() => {
    const initAuth = async () => {
      try {
        const isAuthed = await checkAuth();

        if (!isAuthed) {
          try {
            await refreshAuth();
          } catch {
            // Refresh also failed, user is not authenticated
          }
        }
      } catch (error) {
        console.error('Auth initialization error:', error);
      } finally {
        setIsLoading(false);
      }
    };

    initAuth();
  }, [checkAuth, refreshAuth]);

  // Start/stop refresh timer based on user state
  useEffect(() => {
    if (user) {
      startRefreshTimer();
    } else {
      stopRefreshTimer();
    }
    return stopRefreshTimer;
  }, [user, startRefreshTimer, stopRefreshTimer]);

  // Tie analytics identity to the authenticated user
  useEffect(() => {
    if (user) {
      identifyUser(user);
    } else {
      resetUser();
    }
  }, [user]);

  // Listen for auth-expired events from the API client
  useEffect(() => {
    const handleAuthExpired = () => {
      setUser(null);
      stopRefreshTimer();
    };

    window.addEventListener('auth-expired', handleAuthExpired);
    return () => window.removeEventListener('auth-expired', handleAuthExpired);
  }, [stopRefreshTimer]);

  // Refresh token when the tab becomes visible again (user returns after inactivity)
  useEffect(() => {
    const handleVisibility = async () => {
      if (document.visibilityState === 'visible' && user) {
        try {
          await authAPI.refreshToken();
        } catch {
          // Will be caught by next API call
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [user]);

  const login = async (email: string, password: string) => {
    try {
      const tokenResponse = await authAPI.login({ email, password });
      const userData = await authAPI.getCurrentUser();
      setUser(userData);
      if (tokenResponse.must_change_password) {
        const err = new Error('Must change password') as any;
        err.code = 'MUST_CHANGE_PASSWORD';
        throw err;
      }
    } catch (error) {
      console.error('Login error:', error);
      throw error;
    }
  };

  const register = async (email: string, username: string, password: string, fullName?: string, phone?: string, company?: string, jobTitle?: string) => {
    try {
      await authAPI.register({
        email,
        username,
        password,
        full_name: fullName,
        phone,
        company,
        job_title: jobTitle,
      });
    } catch (error) {
      console.error('Registration error:', error);
      throw error;
    }
  };

  const logout = async () => {
    try {
      await authAPI.logout();
    } catch (error) {
      console.error('Logout error:', error);
    } finally {
      setUser(null);
      stopRefreshTimer();
    }
  };

  const value = {
    user,
    isLoading,
    isAuthenticated: !!user,
    login,
    register,
    logout,
    refreshAuth,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
