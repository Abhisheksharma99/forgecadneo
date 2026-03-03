/**
 * Credits API client
 */
import { authFetch, API_BASE } from './client';

export interface CreditBalance {
  total_credits: number;
  used_credits: number;
  remaining: number;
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
};
