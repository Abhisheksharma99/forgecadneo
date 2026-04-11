import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BadgeIndianRupee,
  Clock3,
  CreditCard,
  Filter,
  RefreshCw,
  Search,
  Webhook,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  adminAPI,
  type AdminPaymentOrder,
  type AdminPaymentOverview,
  type AdminPaymentWebhook,
  type AdminSubscription,
} from '../../api/admin';

const orderStatusOptions = ['All', 'CREATED', 'PAID', 'FAILED', 'EXPIRED', 'CANCELLED'] as const;
const planOptions = ['All', 'pro', 'enterprise'] as const;
const subscriptionStatusOptions = ['All', 'active', 'cancelled', 'pending'] as const;
const webhookStatusOptions = ['All', 'Processed', 'Failed'] as const;

const inputCls =
  'w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2.5 text-sm text-[var(--text-primary)] outline-none transition-colors focus:border-[var(--border-focus)]';

function formatDate(iso: string | null) {
  if (!iso) return '\u2014';
  const d = new Date(iso);
  return (
    d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) +
    ' ' +
    d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  );
}

function shorten(value: string | null, size = 14) {
  if (!value) return '\u2014';
  return value.length > size ? `${value.slice(0, size)}...` : value;
}

function statusTone(status: string) {
  const normalized = status.toLowerCase();
  if (normalized === 'paid' || normalized === 'active' || normalized === 'processed') {
    return 'text-emerald-300 bg-emerald-500/10 border-emerald-500/20';
  }
  if (normalized === 'created' || normalized === 'pending') {
    return 'text-amber-300 bg-amber-500/10 border-amber-500/20';
  }
  return 'text-rose-300 bg-rose-500/10 border-rose-500/20';
}

export default function PaymentsPage() {
  const [overview, setOverview] = useState<AdminPaymentOverview | null>(null);
  const [orders, setOrders] = useState<AdminPaymentOrder[]>([]);
  const [subscriptions, setSubscriptions] = useState<AdminSubscription[]>([]);
  const [webhooks, setWebhooks] = useState<AdminPaymentWebhook[]>([]);

  const [loadingOverview, setLoadingOverview] = useState(true);
  const [loadingOrders, setLoadingOrders] = useState(true);
  const [loadingSubscriptions, setLoadingSubscriptions] = useState(true);
  const [loadingWebhooks, setLoadingWebhooks] = useState(true);

  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatus, setOrderStatus] = useState('');
  const [orderPlanType, setOrderPlanType] = useState('');

  const [subscriptionSearch, setSubscriptionSearch] = useState('');
  const [subscriptionStatus, setSubscriptionStatus] = useState('');
  const [subscriptionPlanType, setSubscriptionPlanType] = useState('');

  const [webhookOrderId, setWebhookOrderId] = useState('');
  const [webhookProcessed, setWebhookProcessed] = useState('');

  const cashfreeMode = overview?.cashfree_env === 'PRODUCTION' ? 'production' : 'sandbox';

  const fetchOverview = useCallback(async () => {
    setLoadingOverview(true);
    try {
      setOverview(await adminAPI.getPaymentOverview());
    } catch (error: any) {
      toast.error(error.message || 'Failed to load payment overview');
    } finally {
      setLoadingOverview(false);
    }
  }, []);

  const fetchOrders = useCallback(async () => {
    setLoadingOrders(true);
    try {
      const data = await adminAPI.getPaymentOrders({
        search: orderSearch || undefined,
        status: orderStatus || undefined,
        plan_type: orderPlanType || undefined,
      });
      setOrders(data);
    } catch (error: any) {
      toast.error(error.message || 'Failed to load payment orders');
    } finally {
      setLoadingOrders(false);
    }
  }, [orderPlanType, orderSearch, orderStatus]);

  const fetchSubscriptions = useCallback(async () => {
    setLoadingSubscriptions(true);
    try {
      const data = await adminAPI.getSubscriptions({
        search: subscriptionSearch || undefined,
        status: subscriptionStatus || undefined,
        plan_type: subscriptionPlanType || undefined,
      });
      setSubscriptions(data);
    } catch (error: any) {
      toast.error(error.message || 'Failed to load subscriptions');
    } finally {
      setLoadingSubscriptions(false);
    }
  }, [subscriptionPlanType, subscriptionSearch, subscriptionStatus]);

  const fetchWebhooks = useCallback(async () => {
    setLoadingWebhooks(true);
    try {
      const data = await adminAPI.getPaymentWebhooks({
        order_id: webhookOrderId || undefined,
        processed:
          webhookProcessed === 'Processed'
            ? true
            : webhookProcessed === 'Failed'
              ? false
              : undefined,
      });
      setWebhooks(data);
    } catch (error: any) {
      toast.error(error.message || 'Failed to load payment webhooks');
    } finally {
      setLoadingWebhooks(false);
    }
  }, [webhookOrderId, webhookProcessed]);

  const refreshAll = useCallback(() => {
    fetchOverview();
    fetchOrders();
    fetchSubscriptions();
    fetchWebhooks();
  }, [fetchOrders, fetchOverview, fetchSubscriptions, fetchWebhooks]);

  useEffect(() => {
    fetchOverview();
  }, [fetchOverview]);

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  useEffect(() => {
    fetchSubscriptions();
  }, [fetchSubscriptions]);

  useEffect(() => {
    fetchWebhooks();
  }, [fetchWebhooks]);

  const cards = useMemo(
    () => [
      {
        label: 'Paid Revenue',
        value: overview?.total_paid_amount_display ?? 'INR 0.00',
        meta: `${overview?.paid_orders ?? 0} successful orders`,
        icon: BadgeIndianRupee,
      },
      {
        label: 'Orders',
        value: (overview?.total_orders ?? 0).toLocaleString(),
        meta: `${overview?.pending_orders ?? 0} pending review`,
        icon: CreditCard,
      },
      {
        label: 'Subscriptions',
        value: (overview?.active_subscriptions ?? 0).toLocaleString(),
        meta: `${overview?.cancelled_subscriptions ?? 0} cancelled`,
        icon: Activity,
      },
      {
        label: 'Webhooks',
        value: (overview?.processed_webhooks ?? 0).toLocaleString(),
        meta: `${overview?.failed_webhooks ?? 0} failed deliveries`,
        icon: Webhook,
      },
    ],
    [overview],
  );

  return (
    <div className="space-y-6 md:space-y-8">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-lg md:text-xl font-bold text-[var(--text-primary)]" style={{ fontFamily: 'var(--font-heading)' }}>
            Payments
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Monitor real customer payments, subscriptions, and webhook delivery status across the active gateway environment.
          </p>
          <p className="mt-1 text-xs font-medium text-[var(--accent)]">
            Current gateway mode: {cashfreeMode}
          </p>
        </div>
        <button
          onClick={refreshAll}
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2.5 text-sm font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--accent)]/35 hover:text-[var(--accent)]"
        >
          <RefreshCw className="h-4 w-4" />
          Refresh
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {(loadingOverview ? Array.from({ length: 4 }) : cards).map((card: any, index) =>
          loadingOverview ? (
            <div key={index} className="h-28 animate-pulse rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/50" />
          ) : (
            <div key={card.label} className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/70 p-4">
              <div className="mb-4 flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--text-muted)]" style={{ fontFamily: 'var(--font-mono)' }}>
                  {card.label}
                </span>
                <card.icon className="h-4 w-4 text-[var(--accent)]" />
              </div>
              <div className="text-xl font-bold text-[var(--text-primary)]" style={{ fontFamily: 'var(--font-heading)' }}>
                {card.value}
              </div>
              <div className="mt-1 text-xs text-[var(--text-muted)]">{card.meta}</div>
            </div>
          ),
        )}
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.1fr_0.9fr]">
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/70 p-5">
          <div className="flex items-center gap-2">
            <Clock3 className="h-4 w-4 text-[var(--accent)]" />
            <h2 className="text-sm font-semibold text-[var(--text-secondary)]" style={{ fontFamily: 'var(--font-heading)' }}>
              Gateway Status
            </h2>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/70 p-4">
              <div className="text-[11px] uppercase tracking-[0.16em] text-[var(--text-muted)]" style={{ fontFamily: 'var(--font-mono)' }}>
                Environment
              </div>
              <div className="mt-2 text-lg font-semibold text-[var(--text-primary)]">{overview?.cashfree_env ?? 'TEST'}</div>
            </div>
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/70 p-4">
              <div className="text-[11px] uppercase tracking-[0.16em] text-[var(--text-muted)]" style={{ fontFamily: 'var(--font-mono)' }}>
                Credentials
              </div>
              <div className="mt-2 inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold text-[var(--text-secondary)] border-[var(--border-subtle)]">
                {overview?.gateway_configured ? 'Configured' : 'Missing'}
              </div>
            </div>
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/70 p-4">
              <div className="text-[11px] uppercase tracking-[0.16em] text-[var(--text-muted)]" style={{ fontFamily: 'var(--font-mono)' }}>
                Failed Webhooks
              </div>
              <div className="mt-2 text-lg font-semibold text-[var(--text-primary)]">{overview?.failed_webhooks ?? 0}</div>
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/70 p-5">
          <div className="flex items-center gap-2">
            <Filter className="h-4 w-4 text-[var(--accent)]" />
            <h2 className="text-sm font-semibold text-[var(--text-secondary)]" style={{ fontFamily: 'var(--font-heading)' }}>
              Operations Notes
            </h2>
          </div>
          <div className="mt-4 space-y-3">
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-4">
              <div className="text-[11px] uppercase tracking-[0.16em] text-[var(--text-muted)]" style={{ fontFamily: 'var(--font-mono)' }}>
                Customer Billing
              </div>
              <p className="mt-2 text-sm text-[var(--text-secondary)]">
                Customer payments are initiated from the public pricing page. This admin view now focuses on monitoring real orders, subscriptions, and webhook health.
              </p>
            </div>
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-4">
              <div className="text-[11px] uppercase tracking-[0.16em] text-[var(--text-muted)]" style={{ fontFamily: 'var(--font-mono)' }}>
                Admin Alerts
              </div>
              <p className="mt-2 text-sm text-[var(--text-secondary)]">
                Confirmed customer payments send an email notification to your configured admin notification inbox.
              </p>
            </div>
          </div>
        </section>
      </div>

      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/70 p-5">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-secondary)]" style={{ fontFamily: 'var(--font-heading)' }}>
              Payment Orders
            </h2>
            <p className="mt-1 text-xs text-[var(--text-muted)]">Inspect customer orders by user, plan, payment state, and gateway references.</p>
          </div>
          <div className="flex flex-col gap-2 md:flex-row">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
              <input className={`${inputCls} pl-9`} placeholder="Search orders or user" value={orderSearch} onChange={(e) => setOrderSearch(e.target.value)} />
            </div>
            <select className={inputCls} value={orderStatus} onChange={(e) => setOrderStatus(e.target.value)}>
              {orderStatusOptions.map((option) => <option key={option} value={option === 'All' ? '' : option}>{option}</option>)}
            </select>
            <select className={inputCls} value={orderPlanType} onChange={(e) => setOrderPlanType(e.target.value)}>
              {planOptions.map((option) => <option key={option} value={option === 'All' ? '' : option}>{option}</option>)}
            </select>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-[11px] uppercase tracking-[0.16em] text-[var(--text-muted)]" style={{ fontFamily: 'var(--font-mono)' }}>
                <th className="px-3 py-3 font-medium">Order</th>
                <th className="px-3 py-3 font-medium">User</th>
                <th className="px-3 py-3 font-medium">Plan</th>
                <th className="px-3 py-3 font-medium">Amount</th>
                <th className="px-3 py-3 font-medium">Status</th>
                <th className="px-3 py-3 font-medium">Created</th>
              </tr>
            </thead>
            <tbody>
              {loadingOrders ? (
                Array.from({ length: 6 }).map((_, index) => (
                  <tr key={index} className="border-b border-[var(--border-subtle)]/70">
                    {Array.from({ length: 6 }).map((__, col) => (
                      <td key={col} className="px-3 py-3"><div className="h-4 w-full animate-pulse rounded bg-[var(--bg-elevated)]" /></td>
                    ))}
                  </tr>
                ))
              ) : orders.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-3 py-10 text-center text-sm text-[var(--text-muted)]">No payment orders matched the current filters.</td>
                </tr>
              ) : (
                orders.map((order) => (
                  <tr key={order.id} className="border-b border-[var(--border-subtle)]/70">
                    <td className="px-3 py-3">
                      <div className="font-medium text-[var(--text-primary)]">{order.order_id}</div>
                      <div className="text-xs text-[var(--text-muted)]">{shorten(order.cf_payment_id)}</div>
                    </td>
                    <td className="px-3 py-3">
                      <div className="text-[var(--text-secondary)]">{order.user_email || order.username || '\u2014'}</div>
                      <div className="text-xs text-[var(--text-muted)]">{order.username || shorten(order.user_id)}</div>
                    </td>
                    <td className="px-3 py-3 capitalize text-[var(--text-secondary)]">{order.plan_type}</td>
                    <td className="px-3 py-3 text-[var(--text-secondary)]">{order.amount_display}</td>
                    <td className="px-3 py-3">
                      <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${statusTone(order.status)}`}>
                        {order.status}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-[var(--text-muted)]">{formatDate(order.created_at)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <div className="grid gap-4 xl:grid-cols-2">
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/70 p-5">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <h2 className="text-sm font-semibold text-[var(--text-secondary)]" style={{ fontFamily: 'var(--font-heading)' }}>
              Subscriptions
            </h2>
            <div className="flex flex-col gap-2 md:flex-row">
              <input className={inputCls} placeholder="Search subscriber" value={subscriptionSearch} onChange={(e) => setSubscriptionSearch(e.target.value)} />
              <select className={inputCls} value={subscriptionStatus} onChange={(e) => setSubscriptionStatus(e.target.value)}>
                {subscriptionStatusOptions.map((option) => <option key={option} value={option === 'All' ? '' : option}>{option}</option>)}
              </select>
              <select className={inputCls} value={subscriptionPlanType} onChange={(e) => setSubscriptionPlanType(e.target.value)}>
                {planOptions.map((option) => <option key={option} value={option === 'All' ? '' : option}>{option}</option>)}
              </select>
            </div>
          </div>
          <div className="mt-4 space-y-3">
            {loadingSubscriptions ? (
              Array.from({ length: 4 }).map((_, index) => (
                <div key={index} className="h-20 animate-pulse rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60" />
              ))
            ) : subscriptions.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--border-subtle)] px-4 py-8 text-center text-sm text-[var(--text-muted)]">No subscriptions found.</div>
            ) : (
              subscriptions.map((subscription) => (
                <div key={subscription.id} className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="font-medium text-[var(--text-primary)]">{subscription.user_email || subscription.username || '\u2014'}</div>
                      <div className="mt-1 text-xs text-[var(--text-muted)]">
                        {subscription.plan_type} · {subscription.amount_display}
                      </div>
                    </div>
                    <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${statusTone(subscription.status)}`}>
                      {subscription.status}
                    </span>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-3 text-xs text-[var(--text-muted)]">
                    <div>Started: {formatDate(subscription.current_period_start)}</div>
                    <div>Ends: {formatDate(subscription.current_period_end)}</div>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/70 p-5">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <h2 className="text-sm font-semibold text-[var(--text-secondary)]" style={{ fontFamily: 'var(--font-heading)' }}>
              Webhook Deliveries
            </h2>
            <div className="flex flex-col gap-2 md:flex-row">
              <input className={inputCls} placeholder="Filter by order id" value={webhookOrderId} onChange={(e) => setWebhookOrderId(e.target.value)} />
              <select className={inputCls} value={webhookProcessed} onChange={(e) => setWebhookProcessed(e.target.value)}>
                {webhookStatusOptions.map((option) => <option key={option} value={option === 'All' ? '' : option}>{option}</option>)}
              </select>
            </div>
          </div>
          <div className="mt-4 space-y-3">
            {loadingWebhooks ? (
              Array.from({ length: 4 }).map((_, index) => (
                <div key={index} className="h-24 animate-pulse rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60" />
              ))
            ) : webhooks.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--border-subtle)] px-4 py-8 text-center text-sm text-[var(--text-muted)]">No webhooks found.</div>
            ) : (
              webhooks.map((webhook) => (
                <div key={webhook.id} className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="font-medium text-[var(--text-primary)]">{webhook.event_type}</div>
                      <div className="mt-1 text-xs text-[var(--text-muted)]">
                        Order {webhook.order_id || '\u2014'} · Payment {shorten(webhook.cf_payment_id)}
                      </div>
                    </div>
                    <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${statusTone(webhook.processed ? 'processed' : 'failed')}`}>
                      {webhook.processed ? 'Processed' : 'Failed'}
                    </span>
                  </div>
                  {webhook.error_message && (
                    <div className="mt-3 rounded-lg border border-rose-500/20 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                      {webhook.error_message}
                    </div>
                  )}
                  <div className="mt-3 text-xs text-[var(--text-muted)]">Received {formatDate(webhook.created_at)}</div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
