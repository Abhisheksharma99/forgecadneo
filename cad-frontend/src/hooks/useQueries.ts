/**
 * Custom React Query Hooks
 * Provides typed hooks for data fetching with caching
 */
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '../lib/queryClient';
import * as hybridAPI from '../api/hybridAPI';
import { authAPI } from '../api/auth';
import { creditsAPI } from '../api/credits';

// ============================================
// AI Models
// ============================================

/**
 * Available AI models with per-user lock state and tier-aware default.
 * Shared by PromptWorkspace and ModernWorkflow — one fetch, 5 min cache.
 * Invalidated alongside credits so an upgrade unlocks models promptly.
 */
export function useAvailableModels() {
  return useQuery({
    queryKey: queryKeys.models.available(),
    queryFn: () => hybridAPI.getAvailableModels(),
    staleTime: 5 * 60 * 1000,
  });
}

// ============================================
// Session Queries
// ============================================

/**
 * Fetch recent sessions
 */
export function useRecentSessions(limit: number = 10) {
  return useQuery({
    queryKey: queryKeys.sessions.recent(limit),
    queryFn: async () => {
      const result = await hybridAPI.getRecentSessions(limit);
      return result.sessions;
    },
    staleTime: 1000 * 30, // 30 seconds - refresh more frequently
    refetchOnMount: 'always', // Always refetch when component mounts
  });
}

/**
 * Fetch a single session by ID
 */
export function useSession(sessionId: string | null) {
  return useQuery({
    queryKey: queryKeys.sessions.detail(sessionId || ''),
    queryFn: async () => {
      if (!sessionId) return null;
      return hybridAPI.getSession(sessionId);
    },
    enabled: !!sessionId,
    staleTime: 1000 * 60 * 5, // 5 minutes
  });
}

// ============================================
// Health Check Queries
// ============================================

/**
 * Check API health and capabilities
 */
export function useAPIHealth() {
  return useQuery({
    queryKey: queryKeys.health.api(),
    queryFn: hybridAPI.checkHealth,
    staleTime: 1000 * 60 * 10, // 10 minutes
    retry: 2,
  });
}

// ============================================
// Session Mutations
// ============================================

/**
 * Generate from drawing mutation
 */
export function useGenerateFromDrawing() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ file, model }: { file: File; model?: string }) =>
      hybridAPI.generateFromDrawing(file, model),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.sessions.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.credits.all });
    },
  });
}

/**
 * Generate from text mutation
 */
export function useGenerateFromText() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ description, dimensions }: { description: string; dimensions?: Record<string, number> }) =>
      hybridAPI.generateFromText(description, dimensions),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.sessions.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.credits.all });
    },
  });
}

/**
 * Chat refine mutation
 */
export function useChatRefine(sessionId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ message, options }: {
      message: string;
      options?: { errorMessage?: string; imageData?: string; referenceCrops?: string[] };
    }) => hybridAPI.chatRefine(sessionId, message, options),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.sessions.detail(sessionId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.credits.all });
    },
  });
}

/**
 * Create from prompt mutation
 */
export function useCreateFromPrompt() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ prompt, model, file }: { prompt: string; model?: string; file?: File }) =>
      hybridAPI.createFromPrompt(prompt, model, file),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.sessions.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.credits.all });
    },
  });
}

/**
 * Refine model mutation
 */
export function useRefineModel(sessionId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ message, model }: { message: string; model?: string }) =>
      hybridAPI.refineModel(sessionId, message, model),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.sessions.detail(sessionId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.credits.all });
    },
  });
}

/**
 * Apply parameters mutation
 */
export function useApplyParameters(sessionId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (parameters: Record<string, number | boolean>) =>
      hybridAPI.applyParameters(sessionId, parameters),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.sessions.detail(sessionId) });
    },
  });
}

/**
 * Undo change mutation
 */
export function useUndoChange(sessionId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => hybridAPI.undoChange(sessionId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.sessions.detail(sessionId) });
    },
  });
}

/**
 * Export to STEP mutation
 */
export function useExportStep() {
  return useMutation({
    mutationFn: ({ sessionId, scadCode }: { sessionId: string | null; scadCode: string }) =>
      hybridAPI.exportStepWithFallback(sessionId, scadCode),
  });
}

// ============================================
// User/Auth Queries
// ============================================

/**
 * Get current user (uses HTTP-only cookies for auth)
 */
export function useCurrentUser() {
  return useQuery({
    queryKey: queryKeys.auth.user(),
    queryFn: async () => {
      try {
        return await authAPI.getCurrentUser();
      } catch {
        return null;
      }
    },
    staleTime: 1000 * 60 * 5, // 5 minutes
    retry: false, // Don't retry if unauthorized
  });
}

// ============================================
// Credit Queries
// ============================================

/**
 * Fetch current user's credit balance
 */
export function useCreditBalance() {
  return useQuery({
    queryKey: queryKeys.credits.balance(),
    queryFn: creditsAPI.getBalance,
    staleTime: 1000 * 30, // 30 seconds
    refetchOnMount: 'always' as const,
    refetchOnWindowFocus: true,
  });
}

/**
 * Fetch credit transaction history
 */
export function useCreditHistory(limit: number = 20) {
  return useQuery({
    queryKey: queryKeys.credits.history(limit),
    queryFn: () => creditsAPI.getHistory(limit),
    staleTime: 1000 * 60, // 1 minute
  });
}

/**
 * Fetch refinement info for a session (free limit, used, remaining)
 */
export function useRefinementInfo(sessionId: string | null) {
  return useQuery({
    queryKey: [...queryKeys.credits.all, 'refinement', sessionId] as const,
    queryFn: () => creditsAPI.getRefinementInfo(sessionId!),
    enabled: !!sessionId,
    staleTime: 1000 * 10, // 10 seconds
    refetchOnMount: 'always' as const,
  });
}

/**
 * Update session description/title mutation
 */
export function useUpdateSessionDescription() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ sessionId, description }: { sessionId: string; description: string }) =>
      hybridAPI.updateSessionDescription(sessionId, description),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.sessions.all });
    },
  });
}

/**
 * Delete session mutation
 */
export function useDeleteSession() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (sessionId: string) => hybridAPI.deleteSession(sessionId),
    onSuccess: () => {
      // Invalidate sessions list to remove deleted session
      queryClient.invalidateQueries({ queryKey: queryKeys.sessions.all });
    },
  });
}
