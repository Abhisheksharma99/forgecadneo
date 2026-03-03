/**
 * Zustand Store for Authentication State Management
 * Uses HTTP-only cookies for secure token storage (tokens are NOT accessible to JavaScript)
 */
import { create } from 'zustand';
import { authAPI, type User } from '../api/auth';

interface AuthState {
  // State
  user: User | null;
  isLoading: boolean;
  isInitialized: boolean;

  // Computed
  isAuthenticated: boolean;

  // Actions
  setUser: (user: User | null) => void;
  setLoading: (isLoading: boolean) => void;
  setInitialized: (isInitialized: boolean) => void;

  // Auth operations
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshAuth: () => Promise<void>;
  initialize: () => Promise<void>;
  clearAuth: () => void;
}

export const useAuthStore = create<AuthState>()(
  (set, get) => ({
    // Initial state
    user: null,
    isLoading: false,
    isInitialized: false,
    isAuthenticated: false,

    // Setters
    setUser: (user) => set({ user, isAuthenticated: !!user }),
    setLoading: (isLoading) => set({ isLoading }),
    setInitialized: (isInitialized) => set({ isInitialized }),

    // Initialize auth from HTTP-only cookies
    initialize: async () => {
      const state = get();
      if (state.isInitialized) return;

      set({ isLoading: true });

      try {
        // Try to get user info using existing cookie
        const userData = await authAPI.getCurrentUser();
        set({
          user: userData,
          isAuthenticated: true,
        });
      } catch {
        // Access token might be expired, try refreshing
        try {
          await authAPI.refreshToken();
          // After refresh, try to get user again
          const userData = await authAPI.getCurrentUser();
          set({
            user: userData,
            isAuthenticated: true,
          });
        } catch {
          // Refresh failed, user is not authenticated
          get().clearAuth();
        }
      } finally {
        set({ isLoading: false, isInitialized: true });
      }
    },

    // Login - server sets HTTP-only cookies
    login: async (email: string, password: string) => {
      set({ isLoading: true });
      try {
        // Login - server sets HTTP-only cookies
        await authAPI.login({ email, password });

        // Get user data (cookies now set)
        const userData = await authAPI.getCurrentUser();

        set({
          user: userData,
          isAuthenticated: true,
        });
      } finally {
        set({ isLoading: false });
      }
    },

    // Logout - server clears HTTP-only cookies
    logout: async () => {
      try {
        await authAPI.logout();
      } catch (error) {
        console.error('Logout error:', error);
      } finally {
        get().clearAuth();
      }
    },

    // Refresh auth using HTTP-only cookie
    refreshAuth: async () => {
      try {
        await authAPI.refreshToken();
        // After refresh, get updated user info
        const userData = await authAPI.getCurrentUser();
        set({
          user: userData,
          isAuthenticated: true,
        });
      } catch (error) {
        // Refresh failed, logout user
        get().clearAuth();
        throw error;
      }
    },

    // Clear all auth state
    clearAuth: () => {
      set({
        user: null,
        isAuthenticated: false,
      });
    },
  })
);

// Selector hooks for common selections
export const useIsAuthenticated = () => useAuthStore((state) => state.isAuthenticated);
export const useUser = () => useAuthStore((state) => state.user);
