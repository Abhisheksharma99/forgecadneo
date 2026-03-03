/**
 * Admin API client
 */
import { authFetch, API_BASE } from './client';

export interface AdminUser {
  id: string;
  email: string;
  username: string;
  full_name: string | null;
  is_active: boolean;
  is_verified: boolean;
  is_admin: boolean;
  subscription_tier: string;
  created_at: string;
  last_login: string | null;
  total_credits: number;
  used_credits: number;
  remaining_credits: number;
}

export interface AdminStats {
  total_users: number;
  verified_users: number;
  active_users: number;
  total_credits_granted: number;
  total_credits_used: number;
  tier_breakdown: Record<string, number>;
}

export interface ActivityLog {
  id: string;
  user_id: string | null;
  username: string | null;
  action: string;
  resource_type: string | null;
  resource_id: string | null;
  details: Record<string, any> | null;
  ip_address: string | null;
  created_at: string | null;
}

async function adminFetch(path: string, options?: RequestInit) {
  const response = await authFetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options?.headers,
    },
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({ detail: 'Request failed' }));
    throw new Error(error.detail || 'Admin request failed');
  }
  return response.json();
}

export const adminAPI = {
  getUsers(params?: { search?: string; tier?: string; page?: number }): Promise<AdminUser[]> {
    const qs = new URLSearchParams();
    if (params?.search) qs.set('search', params.search);
    if (params?.tier) qs.set('tier', params.tier);
    if (params?.page) qs.set('page', String(params.page));
    return adminFetch(`/api/admin/users?${qs}`);
  },

  updateTier(userId: string, tier: string): Promise<{ message: string }> {
    return adminFetch(`/api/admin/users/${userId}/tier`, {
      method: 'PATCH',
      body: JSON.stringify({ tier }),
    });
  },

  toggleStatus(userId: string, isActive: boolean): Promise<{ message: string }> {
    return adminFetch(`/api/admin/users/${userId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ is_active: isActive }),
    });
  },

  toggleAdmin(userId: string, isAdmin: boolean): Promise<{ message: string }> {
    return adminFetch(`/api/admin/users/${userId}/admin`, {
      method: 'PATCH',
      body: JSON.stringify({ is_admin: isAdmin }),
    });
  },

  grantCredits(userId: string, amount: number, description?: string): Promise<any> {
    return adminFetch(`/api/admin/users/${userId}/credits`, {
      method: 'POST',
      body: JSON.stringify({ amount, description }),
    });
  },

  getActivityLogs(params?: { user_id?: string; action?: string; page?: number }): Promise<ActivityLog[]> {
    const qs = new URLSearchParams();
    if (params?.user_id) qs.set('user_id', params.user_id);
    if (params?.action) qs.set('action', params.action);
    if (params?.page) qs.set('page', String(params.page));
    return adminFetch(`/api/admin/activity-logs?${qs}`);
  },

  getStats(): Promise<AdminStats> {
    return adminFetch('/api/admin/stats');
  },
};
