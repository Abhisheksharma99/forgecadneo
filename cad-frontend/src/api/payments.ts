/**
 * Payments API client — Cashfree integration
 */
import { authFetch, API_BASE } from './client';

export interface PlanInfo {
  name: string;
  plan_type: string;
  price_monthly_inr: number;
  price_display: string;
  credits: number;
  free_refinements: number;
  features: string[];
  highlighted: boolean;
}

export interface CreateOrderResponse {
  order_id: string;
  payment_session_id: string;
  order_amount: number;
  order_currency: string;
  plan_type: string;
}

export interface SubscriptionInfo {
  id: string;
  plan_type: string;
  status: string;
  amount_display: string;
  current_period_start: string | null;
  current_period_end: string | null;
  cancelled_at: string | null;
  cancel_reason: string | null;
  created_at: string;
}

export interface PaymentHistoryItem {
  id: string;
  order_id: string;
  amount_display: string;
  status: string;
  plan_type: string;
  payment_method: string | null;
  created_at: string;
}

export const paymentsAPI = {
  async getPlans(): Promise<{ plans: PlanInfo[] }> {
    const response = await fetch(`${API_BASE}/api/payments/plans`);
    if (!response.ok) throw new Error('Failed to fetch plans');
    return response.json();
  },

  async createOrder(planType: string): Promise<CreateOrderResponse> {
    const response = await authFetch(`${API_BASE}/api/payments/create-order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ plan_type: planType }),
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.detail || 'Failed to create order');
    }
    return response.json();
  },

  async verifyPayment(orderId: string): Promise<{ status: string; plan_type: string; message: string }> {
    const response = await authFetch(`${API_BASE}/api/payments/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ order_id: orderId }),
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.detail || 'Payment verification failed');
    }
    return response.json();
  },

  async getSubscription(): Promise<SubscriptionInfo | null> {
    const response = await authFetch(`${API_BASE}/api/payments/subscription`);
    if (response.status === 404) return null;
    if (!response.ok) throw new Error('Failed to fetch subscription');
    return response.json();
  },

  async cancelSubscription(reason?: string): Promise<SubscriptionInfo> {
    const response = await authFetch(`${API_BASE}/api/payments/cancel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason }),
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.detail || 'Failed to cancel subscription');
    }
    return response.json();
  },

  async getPaymentHistory(limit: number = 20): Promise<PaymentHistoryItem[]> {
    const response = await authFetch(`${API_BASE}/api/payments/history?limit=${limit}`);
    if (!response.ok) throw new Error('Failed to fetch payment history');
    return response.json();
  },
};
