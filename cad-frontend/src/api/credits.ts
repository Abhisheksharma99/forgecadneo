/**
 * Credits API client
 */
import { authFetch, API_BASE } from './client';

export interface CreditBalance {
  total_credits: number;
  used_credits: number;
  remaining: number;
  subscription_tier: string;
  tier_label: string;
  tier_default_credits: number;
  free_refinements_per_session: number;
}

export interface RefinementInfo {
  free_limit: number;
  used: number;
  remaining: number;
  next_costs_credit: boolean;
}

export interface CreditTransaction {
  id: string;
  amount: number;
  transaction_type: string;
  description: string | null;
  session_id: string | null;
  created_at: string;
}

export const creditsAPI = {
  async getBalance(): Promise<CreditBalance> {
    const response = await authFetch(`${API_BASE}/api/credits/balance`);
    if (!response.ok) throw new Error('Failed to fetch credit balance');
    return response.json();
  },

  async getHistory(limit: number = 20): Promise<CreditTransaction[]> {
    const response = await authFetch(`${API_BASE}/api/credits/history?limit=${limit}`);
    if (!response.ok) throw new Error('Failed to fetch credit history');
    return response.json();
  },

  async getRefinementInfo(sessionId: string): Promise<RefinementInfo> {
    const response = await authFetch(`${API_BASE}/api/credits/refinement-info/${sessionId}`);
    if (!response.ok) throw new Error('Failed to fetch refinement info');
    return response.json();
  },
};
