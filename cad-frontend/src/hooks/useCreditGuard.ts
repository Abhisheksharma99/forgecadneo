/**
 * Credit guard hook — prevents API calls when credits are exhausted.
 *
 * Tier-aware: skips credit check for enterprise users and for free
 * chat refinements within the tier allowance.
 */
import { useCallback } from 'react';
import { creditsAPI } from '../api/credits';
import toast from 'react-hot-toast';

/**
 * Returns an `assertCreditsAvailable` function that:
 * 1. Fetches the latest credit balance from the server
 * 2. For 'chat_refine' action with a sessionId, checks free refinement allowance
 * 3. Enterprise tier always passes
 * 4. If remaining <= 0, fires the credits-exhausted event + shows a toast
 * 5. Returns false (caller should abort)
 *
 * If credits are available, returns true.
 */
export function useCreditGuard() {
  const assertCreditsAvailable = useCallback(
    async (action?: 'chat_refine', sessionId?: string): Promise<boolean> => {
      try {
        const balance = await creditsAPI.getBalance();

        // Enterprise tier — always allowed
        if (balance.subscription_tier === 'enterprise') return true;

        // Chat refine with a session — check free allowance
        if (action === 'chat_refine' && sessionId) {
          const info = await creditsAPI.getRefinementInfo(sessionId);
          // Still have free refinements OR has credits to pay
          if (!info.next_costs_credit) return true;
          // Free allowance exhausted — fall through to normal credit check
        }

        if (balance.remaining <= 0) {
          window.dispatchEvent(new Event('credits-exhausted'));
          toast.error('You have no credits remaining. Please contact your administrator.');
          return false;
        }

        return true;
      } catch {
        // If we can't check credits (network error etc.), let the backend handle it.
        return true;
      }
    },
    [],
  );

  return { assertCreditsAvailable };
}
