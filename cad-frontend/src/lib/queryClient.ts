/**
 * TanStack Query Client Configuration
 * Provides caching, background refetching, and optimistic updates
 */
import { QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Stale time - how long data is considered fresh
      staleTime: 1000 * 60 * 5, // 5 minutes
      // Cache time - how long data stays in cache after becoming inactive
      gcTime: 1000 * 60 * 30, // 30 minutes (formerly cacheTime)
      // Retry failed requests
      retry: 1,
      // Refetch on window focus
      refetchOnWindowFocus: false,
      // Refetch on mount if data is stale
      refetchOnMount: true,
    },
    mutations: {
      // Retry failed mutations
      retry: 1,
    },
  },
});

// Query key factory for consistent keys
export const queryKeys = {
  // Auth
  auth: {
    all: ['auth'] as const,
    user: () => [...queryKeys.auth.all, 'user'] as const,
  },
  // Sessions
  sessions: {
    all: ['sessions'] as const,
    recent: (limit: number = 10) => [...queryKeys.sessions.all, 'recent', limit] as const,
    detail: (id: string) => [...queryKeys.sessions.all, 'detail', id] as const,
  },
  // Credits
  credits: {
    all: ['credits'] as const,
    balance: () => [...queryKeys.credits.all, 'balance'] as const,
    history: (limit: number = 20) => [...queryKeys.credits.all, 'history', limit] as const,
  },
  // Health
  health: {
    all: ['health'] as const,
    api: () => [...queryKeys.health.all, 'api'] as const,
  },
  // AI models (per-user: lock state + tier-aware default)
  models: {
    all: ['models'] as const,
    available: () => [...queryKeys.models.all, 'available'] as const,
  },
};
