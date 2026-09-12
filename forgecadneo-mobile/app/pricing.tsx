import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import type { ShouldStartLoadRequest } from 'react-native-webview/lib/WebViewTypes';
import { useAuth } from '@/src/auth/AuthContext';
import { getApiErrorMessage } from '@/src/api/client';
import { cancelSubscription, createOrder, getPlans, getSubscription, verifyPayment } from '@/src/api/payments';
import type { PlanInfo, SubscriptionInfo } from '@/src/types/api';

/** Must match CASHFREE_ENV on the backend ("TEST" -> sandbox, "PRODUCTION" -> production). */
const CASHFREE_MODE = process.env.EXPO_PUBLIC_CASHFREE_MODE ?? (__DEV__ ? 'sandbox' : 'production');

/**
 * Cashfree's hosted checkout is opened through their JS SDK (there is no plain
 * checkout URL), so we render a tiny page inside the WebView that loads the
 * SDK and calls checkout() with the payment_session_id from the backend. On
 * completion Cashfree redirects to the backend's configured return URL
 * (`<FRONTEND_URL>/pricing?order_id=...&status=success`), which we intercept.
 */
function buildCheckoutHtml(paymentSessionId: string): string {
  const session = JSON.stringify(paymentSessionId);
  const mode = JSON.stringify(CASHFREE_MODE);
  return `<!doctype html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <script src="https://sdk.cashfree.com/js/v3/cashfree.js"></script>
  <style>
    body { margin: 0; height: 100vh; display: flex; align-items: center; justify-content: center;
           background: #0a0a0f; color: #9ca3af; font-family: -apple-system, sans-serif; }
  </style>
</head>
<body>
  <p>Opening secure checkout…</p>
  <script>
    (function () {
      function fail(message) {
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'error', message: message }));
      }
      try {
        var cashfree = Cashfree({ mode: ${mode} });
        cashfree.checkout({ paymentSessionId: ${session}, redirectTarget: '_self' }).then(function (result) {
          if (result && result.error) fail(result.error.message || 'Checkout failed');
        });
      } catch (e) {
        fail(String(e && e.message ? e.message : e));
      }
    })();
  </script>
</body>
</html>`;
}

function extractOrderId(url: string): string | null {
  const match = /[?&]order_id=([^&#]+)/.exec(url);
  return match ? decodeURIComponent(match[1]) : null;
}

export default function PricingScreen() {
  const router = useRouter();
  const { user, refreshUser } = useAuth();

  const [plans, setPlans] = useState<PlanInfo[]>([]);
  const [subscription, setSubscription] = useState<SubscriptionInfo | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [processingPlan, setProcessingPlan] = useState<string | null>(null);
  const [checkout, setCheckout] = useState<{ orderId: string; html: string } | null>(null);
  const [verifying, setVerifying] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [plansData, subData] = await Promise.all([getPlans(), getSubscription()]);
      setPlans(plansData);
      setSubscription(subData);
    } catch (err) {
      Alert.alert('Error', getApiErrorMessage(err, 'Failed to load pricing'));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSubscribe = async (planType: PlanInfo['plan_type']) => {
    if (!user?.is_verified) {
      Alert.alert('Verify your email', 'Please verify your email address before subscribing.');
      return;
    }
    setProcessingPlan(planType);
    try {
      const order = await createOrder(planType);
      setCheckout({ orderId: order.order_id, html: buildCheckoutHtml(order.payment_session_id) });
    } catch (err) {
      Alert.alert('Error', getApiErrorMessage(err, 'Failed to start checkout'));
      setProcessingPlan(null);
    }
  };

  const finishCheckout = async (orderId: string) => {
    setCheckout(null);
    setVerifying(true);
    try {
      const result = await verifyPayment(orderId);
      const status = result.status.toLowerCase();
      if (status === 'paid' || status === 'success') {
        await refreshUser();
        await loadData();
        Alert.alert('Subscription active', result.message || `Welcome to ${result.plan_type}!`);
      } else {
        Alert.alert('Payment not completed', result.message || 'The payment was not completed. Please try again.');
      }
    } catch (err) {
      Alert.alert('Error', getApiErrorMessage(err, 'Failed to verify payment'));
    } finally {
      setVerifying(false);
      setProcessingPlan(null);
    }
  };

  const closeCheckout = () => {
    setCheckout(null);
    setProcessingPlan(null);
  };

  const handleShouldStartLoad = (request: ShouldStartLoadRequest): boolean => {
    const orderId = extractOrderId(request.url);
    if (orderId && checkout && orderId === checkout.orderId) {
      finishCheckout(orderId);
      return false;
    }
    return true;
  };

  const handleWebViewMessage = (event: WebViewMessageEvent) => {
    try {
      const data = JSON.parse(event.nativeEvent.data) as { type?: string; message?: string };
      if (data.type === 'error') {
        closeCheckout();
        Alert.alert('Checkout failed', data.message || 'Could not open Cashfree checkout');
      }
    } catch {
      // Ignore non-JSON messages from the page.
    }
  };

  const handleCancelSubscription = () => {
    Alert.alert('Cancel subscription', 'You keep access until the end of the current billing period.', [
      { text: 'Keep plan', style: 'cancel' },
      {
        text: 'Cancel subscription',
        style: 'destructive',
        onPress: async () => {
          try {
            setSubscription(await cancelSubscription());
            await refreshUser();
          } catch (err) {
            Alert.alert('Error', getApiErrorMessage(err, 'Failed to cancel subscription'));
          }
        },
      },
    ]);
  };

  const isActive = subscription?.status === 'active';
  const currentPlanLabel = isActive && subscription ? plans.find((p) => p.plan_type === subscription.plan_type)?.name ?? subscription.plan_type : 'Free';

  if (isLoading) {
    return (
      <SafeAreaView style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#3b82f6" />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} style={styles.backButton}>
            <Ionicons name="chevron-back" size={28} color="#fff" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Pricing</Text>
          <View style={styles.backButtonSpacer} />
        </View>

        <View style={styles.currentPlanCard}>
          <View style={styles.currentPlanIcon}>
            <Ionicons name={isActive ? 'shield-checkmark' : 'person'} size={32} color={isActive ? '#22c55e' : '#6b7280'} />
          </View>
          <View style={styles.currentPlanInfo}>
            <Text style={styles.currentPlanLabel}>Current Plan</Text>
            <Text style={styles.currentPlanName}>{currentPlanLabel}</Text>
            {subscription && (
              <Text style={styles.currentPlanStatus}>
                {subscription.amount_display}/mo
                {subscription.current_period_end
                  ? ` • ${subscription.status === 'cancelled' ? 'Ends' : 'Renews'} ${new Date(subscription.current_period_end).toLocaleDateString()}`
                  : ''}
              </Text>
            )}
          </View>
          {isActive && (
            <TouchableOpacity style={styles.manageButton} onPress={handleCancelSubscription}>
              <Text style={styles.manageButtonText}>Cancel</Text>
            </TouchableOpacity>
          )}
        </View>

        <Text style={styles.plansTitle}>Choose Your Plan</Text>
        <View style={styles.plansContainer}>
          {plans.map((plan) => {
            const isCurrent = isActive && subscription?.plan_type === plan.plan_type;
            const isProcessing = processingPlan === plan.plan_type;
            return (
              <View key={plan.plan_type} style={[styles.planCard, (isCurrent || plan.highlighted) && styles.planCardHighlighted]}>
                {(isCurrent || plan.highlighted) && (
                  <View style={styles.currentBadge}>
                    <Text style={styles.currentBadgeText}>{isCurrent ? 'CURRENT' : 'POPULAR'}</Text>
                  </View>
                )}

                <View style={styles.planHeader}>
                  <Text style={styles.planName}>{plan.name}</Text>
                  <Text style={styles.planAmount}>{plan.price_display}</Text>
                </View>

                <View style={styles.planFeatures}>
                  <View style={styles.feature}>
                    <Ionicons name="flash" size={18} color="#22c55e" />
                    <Text style={styles.featureText}>{plan.credits} credits/month</Text>
                  </View>
                  <View style={styles.feature}>
                    <Ionicons name="refresh" size={18} color="#22c55e" />
                    <Text style={styles.featureText}>
                      {plan.free_refinements === -1 ? 'Unlimited refinements' : `${plan.free_refinements} free refinements per session`}
                    </Text>
                  </View>
                  {plan.features.map((feature) => (
                    <View key={feature} style={styles.feature}>
                      <Ionicons name="checkmark-circle" size={18} color="#22c55e" />
                      <Text style={styles.featureText}>{feature}</Text>
                    </View>
                  ))}
                </View>

                <TouchableOpacity
                  style={[styles.planButton, isCurrent && styles.planButtonCurrent, isProcessing && styles.planButtonLoading]}
                  onPress={() => handleSubscribe(plan.plan_type)}
                  disabled={isCurrent || processingPlan !== null || verifying}
                >
                  {isProcessing ? (
                    <ActivityIndicator size="small" color="#fff" />
                  ) : (
                    <Text style={[styles.planButtonText, isCurrent && styles.planButtonTextCurrent]}>
                      {isCurrent ? 'Current Plan' : 'Subscribe'}
                    </Text>
                  )}
                </TouchableOpacity>
              </View>
            );
          })}
        </View>

        <View style={styles.freePlanNote}>
          <Text style={styles.freePlanTitle}>Free Plan</Text>
          <Text style={styles.freePlanText}>1 credit • 1 free refinement per session • Free models only</Text>
        </View>

        <View style={styles.faqSection}>
          <Text style={styles.faqTitle}>Frequently Asked Questions</Text>
          {[
            {
              q: 'Can I cancel anytime?',
              a: "Yes, you can cancel your subscription at any time. You'll retain access until the end of your billing period.",
            },
            {
              q: 'What payment methods are accepted?',
              a: 'All major credit/debit cards, UPI, net banking, and wallets via Cashfree.',
            },
            {
              q: 'Do credits roll over?',
              a: 'No, monthly credits do not roll over. They reset at the start of each billing cycle.',
            },
          ].map((faq) => (
            <View key={faq.q} style={styles.faqItem}>
              <Text style={styles.faqQuestion}>{faq.q}</Text>
              <Text style={styles.faqAnswer}>{faq.a}</Text>
            </View>
          ))}
          <Text style={styles.footnote}>All prices in INR. Payments processed securely by Cashfree.</Text>
        </View>
      </ScrollView>

      {verifying && (
        <View style={styles.verifyingOverlay}>
          <ActivityIndicator size="large" color="#3b82f6" />
          <Text style={styles.verifyingText}>Verifying payment...</Text>
        </View>
      )}

      <Modal visible={checkout !== null} animationType="slide" onRequestClose={closeCheckout}>
        <SafeAreaView style={styles.webViewContainer}>
          <View style={styles.webViewHeader}>
            <Text style={styles.webViewTitle}>Complete Payment</Text>
            <TouchableOpacity style={styles.webViewClose} onPress={closeCheckout}>
              <Ionicons name="close" size={28} color="#fff" />
            </TouchableOpacity>
          </View>
          {checkout && (
            <WebView
              source={{ html: checkout.html, baseUrl: 'https://sdk.cashfree.com/' }}
              style={styles.webView}
              originWhitelist={['*']}
              onShouldStartLoadWithRequest={handleShouldStartLoad}
              onMessage={handleWebViewMessage}
              javaScriptEnabled
              domStorageEnabled
              startInLoadingState
              renderLoading={() => (
                <View style={styles.webViewLoading}>
                  <ActivityIndicator size="large" color="#3b82f6" />
                  <Text style={styles.webViewLoadingText}>Loading payment page...</Text>
                </View>
              )}
            />
          )}
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0a0a0f',
  },
  loadingContainer: {
    flex: 1,
    backgroundColor: '#0a0a0f',
    justifyContent: 'center',
    alignItems: 'center',
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingVertical: 16,
    paddingBottom: 40,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 24,
  },
  backButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#111827',
    borderWidth: 1,
    borderColor: '#374151',
  },
  backButtonSpacer: {
    width: 44,
  },
  headerTitle: {
    flex: 1,
    fontSize: 24,
    fontWeight: '800',
    color: '#fff',
    textAlign: 'center',
  },
  currentPlanCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    backgroundColor: '#111827',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#1f2937',
    padding: 20,
    marginBottom: 24,
  },
  currentPlanIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: 'rgba(34, 197, 94, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  currentPlanInfo: {
    flex: 1,
  },
  currentPlanLabel: {
    fontSize: 12,
    color: '#6b7280',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  currentPlanName: {
    fontSize: 22,
    fontWeight: '800',
    color: '#fff',
    marginTop: 4,
  },
  currentPlanStatus: {
    fontSize: 13,
    color: '#9ca3af',
    marginTop: 4,
  },
  manageButton: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.3)',
  },
  manageButtonText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#ef4444',
  },
  plansTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#fff',
    marginBottom: 16,
  },
  plansContainer: {
    gap: 16,
    marginBottom: 24,
  },
  planCard: {
    backgroundColor: '#111827',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#1f2937',
    padding: 20,
  },
  planCardHighlighted: {
    borderColor: '#3b82f6',
  },
  currentBadge: {
    position: 'absolute',
    top: -10,
    left: 20,
    backgroundColor: '#3b82f6',
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  currentBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#fff',
  },
  planHeader: {
    marginBottom: 16,
  },
  planName: {
    fontSize: 20,
    fontWeight: '700',
    color: '#fff',
    marginBottom: 8,
  },
  planAmount: {
    fontSize: 28,
    fontWeight: '800',
    color: '#fff',
  },
  planFeatures: {
    gap: 12,
    marginBottom: 20,
  },
  feature: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  featureText: {
    flex: 1,
    fontSize: 14,
    color: '#d1d5db',
  },
  planButton: {
    backgroundColor: '#3b82f6',
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
  },
  planButtonCurrent: {
    backgroundColor: '#1f2937',
    borderWidth: 1,
    borderColor: '#374151',
  },
  planButtonLoading: {
    opacity: 0.7,
  },
  planButtonText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#fff',
  },
  planButtonTextCurrent: {
    color: '#9ca3af',
  },
  freePlanNote: {
    backgroundColor: '#111827',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#1f2937',
    padding: 16,
    marginBottom: 24,
  },
  freePlanTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#fff',
    marginBottom: 4,
  },
  freePlanText: {
    fontSize: 14,
    color: '#9ca3af',
  },
  faqSection: {
    marginBottom: 24,
  },
  faqTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#fff',
    marginBottom: 16,
  },
  faqItem: {
    backgroundColor: '#111827',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#1f2937',
    padding: 16,
    marginBottom: 12,
  },
  faqQuestion: {
    fontSize: 15,
    fontWeight: '600',
    color: '#fff',
    marginBottom: 8,
  },
  faqAnswer: {
    fontSize: 14,
    color: '#9ca3af',
    lineHeight: 20,
  },
  footnote: {
    fontSize: 12,
    color: '#6b7280',
    textAlign: 'center',
    marginTop: 8,
  },
  verifyingOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(10, 10, 15, 0.9)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
  },
  verifyingText: {
    fontSize: 15,
    color: '#9ca3af',
  },
  webViewContainer: {
    flex: 1,
    backgroundColor: '#0a0a0f',
  },
  webViewHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#111827',
    borderBottomWidth: 1,
    borderBottomColor: '#1f2937',
  },
  webViewTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#fff',
  },
  webViewClose: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  webView: {
    flex: 1,
    backgroundColor: '#0a0a0f',
  },
  webViewLoading: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#0a0a0f',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 16,
  },
  webViewLoadingText: {
    fontSize: 14,
    color: '#9ca3af',
  },
});
