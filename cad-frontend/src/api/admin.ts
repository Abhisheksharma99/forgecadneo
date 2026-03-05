/**
 * Admin API client
 */
import { authFetch, API_BASE, extractErrorMessage } from './client';

export interface AdminUser {
  id: string;
  email: string;
  username: string;
  full_name: string | null;
  phone: string | null;
  company: string | null;
  job_title: string | null;
  is_active: boolean;
  is_verified: boolean;
  is_admin: boolean;
  role: string;
  subscription_tier: string;
  created_at: string;
  last_login: string | null;
  total_credits: number;
  used_credits: number;
  remaining_credits: number;
  org_name: string | null;
  must_change_password: boolean;
  locked_until: string | null;
}

export interface AdminStats {
  total_users: number;
  verified_users: number;
  active_users: number;
  total_credits_granted: number;
  total_credits_used: number;
  tier_breakdown: Record<string, number>;
  total_organizations: number;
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

export interface CreateUserRequest {
  email: string;
  username: string;
  full_name?: string;
  phone?: string;
  company?: string;
  job_title?: string;
  role?: string;
  subscription_tier?: string;
  initial_credits?: number;
  org_id?: string;
  org_role?: string;
  send_email?: boolean;
}

export interface CreateUserResponse {
  id: string;
  email: string;
  username: string;
  temp_password: string;
  must_change_password: boolean;
  message: string;
}

export interface EditUserRequest {
  full_name?: string;
  email?: string;
  username?: string;
  phone?: string;
  company?: string;
  job_title?: string;
  subscription_tier?: string;
  role?: string;
}

export interface CreditTransaction {
  id: string;
  amount: number;
  transaction_type: string;
  description: string | null;
  session_id: string | null;
  org_id: string | null;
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
    throw new Error(extractErrorMessage(error, 'Admin request failed'));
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

  updateTier(userId: string, tier: string): Promise<{ message: string; credits_provisioned?: { credits_granted: number; total_credits: number; remaining: number } | null }> {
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

  getActivityLogs(params?: { user_id?: string; action?: string; resource_type?: string; start_date?: string; end_date?: string; page?: number }): Promise<ActivityLog[]> {
    const qs = new URLSearchParams();
    if (params?.user_id) qs.set('user_id', params.user_id);
    if (params?.action) qs.set('action', params.action);
    if (params?.resource_type) qs.set('resource_type', params.resource_type);
    if (params?.start_date) qs.set('start_date', params.start_date);
    if (params?.end_date) qs.set('end_date', params.end_date);
    if (params?.page) qs.set('page', String(params.page));
    return adminFetch(`/api/admin/activity-logs?${qs}`);
  },

  getStats(): Promise<AdminStats> {
    return adminFetch('/api/admin/stats');
  },

  createUser(data: CreateUserRequest): Promise<CreateUserResponse> {
    return adminFetch('/api/admin/users', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  editUser(userId: string, data: EditUserRequest): Promise<{ message: string }> {
    return adminFetch(`/api/admin/users/${userId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  },

  resetUserPassword(userId: string, sendEmail?: boolean): Promise<{ temp_password: string; message: string }> {
    return adminFetch(`/api/admin/users/${userId}/reset-password`, {
      method: 'POST',
      body: JSON.stringify({ send_email: sendEmail }),
    });
  },

  unlockUser(userId: string): Promise<{ message: string }> {
    return adminFetch(`/api/admin/users/${userId}/unlock`, {
      method: 'POST',
    });
  },

  deleteUser(userId: string): Promise<{ message: string }> {
    return adminFetch(`/api/admin/users/${userId}`, {
      method: 'DELETE',
    });
  },

  getUserCreditHistory(userId: string, page?: number): Promise<CreditTransaction[]> {
    const qs = new URLSearchParams();
    if (page) qs.set('page', String(page));
    return adminFetch(`/api/admin/users/${userId}/credit-history?${qs}`);
  },
};
