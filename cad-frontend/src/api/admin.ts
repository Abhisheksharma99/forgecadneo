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
  total_sessions: number;
  unresolved_errors: number;
}

export interface AdminPaymentOverview {
  total_orders: number;
  created_orders: number;
  paid_orders: number;
  failed_orders: number;
  pending_orders: number;
  total_paid_amount_paise: number;
  total_paid_amount_display: string;
  active_subscriptions: number;
  cancelled_subscriptions: number;
  total_webhooks: number;
  processed_webhooks: number;
  failed_webhooks: number;
  cashfree_env: string;
  gateway_configured: boolean;
  admin_payment_probe_enabled: boolean;
  admin_payment_probe_amount_paise: number;
}

export interface AdminPaymentOrder {
  id: string;
  order_id: string;
  cashfree_order_id: string | null;
  payment_session_id: string | null;
  user_id: string;
  user_email: string | null;
  username: string | null;
  subscription_id: string | null;
  amount_paise: number;
  amount_display: string;
  currency: string;
  status: string;
  plan_type: string;
  cf_payment_id: string | null;
  payment_method: string | null;
  failure_reason: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface AdminSubscription {
  id: string;
  user_id: string;
  user_email: string | null;
  username: string | null;
  plan_type: string;
  status: string;
  amount_paise: number;
  amount_display: string;
  currency: string;
  current_period_start: string | null;
  current_period_end: string | null;
  cancelled_at: string | null;
  cancel_reason: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface AdminPaymentWebhook {
  id: string;
  event_type: string;
  order_id: string | null;
  cf_payment_id: string | null;
  processed: boolean;
  error_message: string | null;
  payload: Record<string, any>;
  created_at: string | null;
}

export interface AdminCreateTestPaymentRequest {
  plan_type: 'pro' | 'enterprise';
  user_id?: string;
  email?: string;
}

export interface AdminCreateTestPaymentResponse {
  message: string;
  cashfree_env: string;
  user_id: string;
  email: string;
  order_id: string;
  payment_session_id: string;
  amount: number;
  currency: string;
  plan_type: string;
}

export interface AdminVerifyPaymentResponse {
  status: string;
  order_id: string;
  plan_type: string;
  message: string;
  credits_granted?: number;
  subscription_end?: string;
}

export interface AdminSessionSummary {
  id: string;
  user_id: string | null;
  username: string | null;
  user_email: string | null;
  name: string | null;
  description: string | null;
  workflow_mode: string | null;
  model_used: string | null;
  has_drawing: boolean;
  code_length: number;
  chat_message_count: number;
  created_at: string | null;
  updated_at: string | null;
}

export interface AdminSessionDetail extends AdminSessionSummary {
  scad_code: string | null;
  parameters: any[] | null;
  chat_history: any[] | null;
  drawing_path: string | null;
  workflow_step: string | null;
}

export interface AdminErrorLog {
  id: string;
  user_id: string | null;
  username: string | null;
  severity: string;
  error_type: string;
  source: string;
  message: string;
  traceback: string | null;
  request_path: string | null;
  request_method: string | null;
  session_id: string | null;
  model_used: string | null;
  details: Record<string, any> | null;
  resolved: number;
  resolved_at: string | null;
  created_at: string | null;
}

export interface AdminErrorStats {
  total_errors_24h: number;
  total_errors_7d: number;
  total_errors_all: number;
  unresolved_count: number;
  by_severity: Record<string, number>;
  by_error_type: Record<string, number>;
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

  getPaymentOverview(): Promise<AdminPaymentOverview> {
    return adminFetch('/api/admin/payments/overview');
  },

  getPaymentOrders(params?: { search?: string; user_id?: string; status?: string; plan_type?: string; page?: number }): Promise<AdminPaymentOrder[]> {
    const qs = new URLSearchParams();
    if (params?.search) qs.set('search', params.search);
    if (params?.user_id) qs.set('user_id', params.user_id);
    if (params?.status) qs.set('status', params.status);
    if (params?.plan_type) qs.set('plan_type', params.plan_type);
    if (params?.page) qs.set('page', String(params.page));
    return adminFetch(`/api/admin/payments/orders?${qs}`);
  },

  getPaymentOrder(orderId: string): Promise<AdminPaymentOrder> {
    return adminFetch(`/api/admin/payments/orders/${orderId}`);
  },

  getSubscriptions(params?: { search?: string; status?: string; plan_type?: string; page?: number }): Promise<AdminSubscription[]> {
    const qs = new URLSearchParams();
    if (params?.search) qs.set('search', params.search);
    if (params?.status) qs.set('status', params.status);
    if (params?.plan_type) qs.set('plan_type', params.plan_type);
    if (params?.page) qs.set('page', String(params.page));
    return adminFetch(`/api/admin/payments/subscriptions?${qs}`);
  },

  getPaymentWebhooks(params?: { event_type?: string; processed?: boolean; order_id?: string; page?: number }): Promise<AdminPaymentWebhook[]> {
    const qs = new URLSearchParams();
    if (params?.event_type) qs.set('event_type', params.event_type);
    if (params?.processed !== undefined) qs.set('processed', String(params.processed));
    if (params?.order_id) qs.set('order_id', params.order_id);
    if (params?.page) qs.set('page', String(params.page));
    return adminFetch(`/api/admin/payments/webhooks?${qs}`);
  },

  createTestPaymentOrder(data: AdminCreateTestPaymentRequest): Promise<AdminCreateTestPaymentResponse> {
    return adminFetch('/api/admin/payments/test-order', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  verifyPaymentOrder(orderId: string): Promise<AdminVerifyPaymentResponse> {
    return adminFetch(`/api/admin/payments/orders/${orderId}/verify`, {
      method: 'POST',
    });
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

  // Session Browser
  getSessions(params?: { user_id?: string; search?: string; workflow_mode?: string; page?: number }): Promise<AdminSessionSummary[]> {
    const qs = new URLSearchParams();
    if (params?.user_id) qs.set('user_id', params.user_id);
    if (params?.search) qs.set('search', params.search);
    if (params?.workflow_mode) qs.set('workflow_mode', params.workflow_mode);
    if (params?.page) qs.set('page', String(params.page));
    return adminFetch(`/api/admin/sessions?${qs}`);
  },

  getSessionDetail(sessionId: string): Promise<AdminSessionDetail> {
    return adminFetch(`/api/admin/sessions/${sessionId}`);
  },

  getSessionDrawingUrl(sessionId: string): string {
    return `${API_BASE}/api/admin/sessions/${sessionId}/drawing`;
  },

  // Error Logs
  getErrorLogs(params?: { severity?: string; error_type?: string; source?: string; resolved?: number; start_date?: string; end_date?: string; page?: number }): Promise<AdminErrorLog[]> {
    const qs = new URLSearchParams();
    if (params?.severity) qs.set('severity', params.severity);
    if (params?.error_type) qs.set('error_type', params.error_type);
    if (params?.source) qs.set('source', params.source);
    if (params?.resolved !== undefined) qs.set('resolved', String(params.resolved));
    if (params?.start_date) qs.set('start_date', params.start_date);
    if (params?.end_date) qs.set('end_date', params.end_date);
    if (params?.page) qs.set('page', String(params.page));
    return adminFetch(`/api/admin/error-logs?${qs}`);
  },

  getErrorStats(): Promise<AdminErrorStats> {
    return adminFetch('/api/admin/error-stats');
  },

  resolveErrorLog(errorId: string, resolved: number): Promise<{ message: string }> {
    return adminFetch(`/api/admin/error-logs/${errorId}`, {
      method: 'PATCH',
      body: JSON.stringify({ resolved }),
    });
  },
};
