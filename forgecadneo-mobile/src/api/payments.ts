/**
 * Payments API (Cashfree) — cad-backend/app/api/payments.py
 */
import { apiClient, isApiStatus } from './client';
import type {
  CreateOrderResponse,
  PaymentHistoryItem,
  PaymentVerifyResponse,
  PlanInfo,
  SubscriptionInfo,
} from '../types/api';

export async function getPlans(): Promise<PlanInfo[]> {
  const { data } = await apiClient.get<{ plans: PlanInfo[] }>('/api/payments/plans');
  return data.plans;
}

export async function createOrder(planType: 'pro' | 'enterprise'): Promise<CreateOrderResponse> {
  const { data } = await apiClient.post<CreateOrderResponse>('/api/payments/create-order', { plan_type: planType });
  return data;
}

export async function verifyPayment(orderId: string): Promise<PaymentVerifyResponse> {
  const { data } = await apiClient.post<PaymentVerifyResponse>('/api/payments/verify', { order_id: orderId });
  return data;
}

/** Returns null when the user has no active subscription (backend responds 404). */
export async function getSubscription(): Promise<SubscriptionInfo | null> {
  try {
    const { data } = await apiClient.get<SubscriptionInfo>('/api/payments/subscription');
    return data;
  } catch (error) {
    if (isApiStatus(error, 404)) return null;
    throw error;
  }
}

export async function cancelSubscription(reason?: string): Promise<SubscriptionInfo> {
  const { data } = await apiClient.post<SubscriptionInfo>('/api/payments/cancel', { reason });
  return data;
}

export async function getPaymentHistory(limit = 20): Promise<PaymentHistoryItem[]> {
  const { data } = await apiClient.get<PaymentHistoryItem[]>('/api/payments/history', { params: { limit } });
  return data;
}
