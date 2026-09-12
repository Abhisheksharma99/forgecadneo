/**
 * Credits API — cad-backend/app/api/credits.py
 */
import { apiClient } from './client';
import type { CreditBalance, CreditTransaction, RefinementInfo } from '../types/api';

export async function getBalance(): Promise<CreditBalance> {
  const { data } = await apiClient.get<CreditBalance>('/api/credits/balance');
  return data;
}

export async function getHistory(limit = 20): Promise<CreditTransaction[]> {
  const { data } = await apiClient.get<CreditTransaction[]>('/api/credits/history', { params: { limit } });
  return data;
}

export async function getRefinementInfo(sessionId: string): Promise<RefinementInfo> {
  const { data } = await apiClient.get<RefinementInfo>(`/api/credits/refinement-info/${sessionId}`);
  return data;
}
