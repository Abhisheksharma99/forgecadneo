/**
 * API Key management client
 */
import { authFetch, API_BASE, extractErrorMessage } from './client';

export interface ApiKey {
  id: string;
  name: string;
  key_prefix: string;
  scopes: string[] | null;
  is_active: boolean;
  last_used: string | null;
  expires_at: string | null;
  created_at: string;
}

export interface ApiKeyCreated extends ApiKey {
  raw_key: string;
}

async function keyFetch(path: string, options?: RequestInit) {
  const response = await authFetch(`${API_BASE}${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...options?.headers },
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({ detail: 'Request failed' }));
    throw new Error(extractErrorMessage(error, 'API key request failed'));
  }
  return response.json();
}

export const apiKeysAPI = {
  list(): Promise<ApiKey[]> {
    return keyFetch('/api/keys/');
  },

  create(name: string, scopes?: string[], expiresInDays?: number): Promise<ApiKeyCreated> {
    return keyFetch('/api/keys/', {
      method: 'POST',
      body: JSON.stringify({ name, scopes, expires_in_days: expiresInDays }),
    });
  },

  revoke(keyId: string): Promise<{ message: string }> {
    return keyFetch(`/api/keys/${keyId}`, { method: 'DELETE' });
  },
};
