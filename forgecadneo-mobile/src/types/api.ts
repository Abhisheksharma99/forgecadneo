/**
 * API types mirroring the FastAPI backend response schemas.
 * Sources: cad-backend/app/schemas/*.py and the route handlers in cad-backend/app/api/*.py
 */

// ---------------------------------------------------------------------------
// Auth (app/schemas/auth.py, app/api/auth.py)
// ---------------------------------------------------------------------------

export interface TokenResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
  must_change_password?: boolean;
}

export interface UserOrg {
  id: string;
  name: string;
  slug: string;
  role_in_org: 'org_admin' | 'member';
}

export interface User {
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
  role: 'super_admin' | 'org_admin' | 'member';
  must_change_password: boolean;
  subscription_tier: 'free' | 'pro' | 'enterprise';
  created_at: string;
  last_login: string | null;
  org: UserOrg | null;
}

export interface RegisterRequest {
  email: string;
  username: string;
  password: string;
  full_name?: string;
  phone?: string;
  company?: string;
  job_title?: string;
}

export interface UpdateProfileRequest {
  full_name?: string;
  phone?: string;
  company?: string;
  job_title?: string;
}

export interface ByokStatus {
  active: boolean;
  last4: string | null;
}

export interface MessageResponse {
  message: string;
}

// ---------------------------------------------------------------------------
// Credits (app/schemas/credit.py)
// ---------------------------------------------------------------------------

export interface CreditBalance {
  total_credits: number;
  used_credits: number;
  remaining: number;
  subscription_tier: string;
  tier_label: string;
  tier_default_credits: number;
  free_refinements_per_session: number;
}

export interface CreditTransaction {
  id: string;
  amount: number;
  transaction_type: string;
  description: string | null;
  session_id: string | null;
  created_at: string;
}

export interface RefinementInfo {
  free_limit: number;
  used: number;
  remaining: number;
  next_costs_credit: boolean;
}

// ---------------------------------------------------------------------------
// Hybrid generation (app/api/hybrid_api.py)
// ---------------------------------------------------------------------------

export interface AIModel {
  id: string;
  name: string;
  provider: string;
  available: boolean;
  supports_vision: boolean;
  supports_thinking?: boolean;
  cost_tier: 'free' | 'cheap' | 'premium';
  capabilities: ('text_to_3d' | 'image_to_3d')[];
  best_for: ('text_to_3d' | 'image_to_3d')[];
  /** True when the model is paid and the current user cannot use paid models. */
  locked: boolean;
}

export interface ModelsResponse {
  success: boolean;
  models: AIModel[];
  default: string;
  can_use_paid: boolean;
}

export interface HybridParameter {
  name: string;
  value: number | boolean | string;
  type?: string;
  description?: string;
  range?: { min: number; max: number; step?: number };
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface ReferenceCrop {
  id: string;
  name: string;
  url: string;
  created_at?: string;
}

/** Response of POST /api/hybrid/create-from-prompt and /generate-from-drawing */
export interface GenerationResult {
  success: boolean;
  session_id: string;
  scad_code: string;
  parameters: HybridParameter[];
  message: string;
  chat_history?: ChatMessage[];
}

/** Response of POST /api/hybrid/refine/{session_id} */
export interface ChatResult {
  success: boolean;
  message: string;
  scad_code: string;
  parameters: HybridParameter[];
  chat_history: ChatMessage[];
  can_undo: boolean;
  tool_used?: string;
}

/** Response of POST /api/hybrid/execute (server-side OpenSCAD compile) */
export interface ExecuteResult {
  success: boolean;
  session_id: string;
  /** Backend-relative path, e.g. /api/hybrid/download/{id}/stl */
  stl_url: string;
}

/** Response of GET /api/hybrid/session/{session_id} */
export interface SessionDetail {
  session_id: string;
  scad_code: string | null;
  parameters: HybridParameter[];
  chat_history: ChatMessage[];
  drawing_path: string | null;
  has_drawing: boolean;
  description: string | null;
  reference_crops: ReferenceCrop[];
  has_stl: boolean;
  has_step: boolean;
  created_at: string | null;
  updated_at: string | null;
}

/** Item of GET /api/hybrid/sessions/recent */
export interface SessionListItem {
  session_id: string;
  description: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface RecentSessionsResponse {
  success: boolean;
  sessions: SessionListItem[];
}

// ---------------------------------------------------------------------------
// Payments (app/schemas/payment.py)
// ---------------------------------------------------------------------------

export interface PlanInfo {
  name: string;
  plan_type: 'pro' | 'enterprise';
  /** Monthly price in paise */
  price_monthly_inr: number;
  price_display: string;
  credits: number;
  /** -1 means unlimited */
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

export interface PaymentVerifyResponse {
  status: string;
  plan_type: string;
  message: string;
}

export interface SubscriptionInfo {
  id: string;
  plan_type: 'pro' | 'enterprise';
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

// ---------------------------------------------------------------------------
// Organizations (app/schemas/organization.py)
// ---------------------------------------------------------------------------

export interface Organization {
  id: string;
  name: string;
  slug: string;
  is_active: boolean;
  max_seats: number;
  allowed_countries: string[] | null;
  can_admin_create_users: boolean;
  can_admin_make_admins: boolean;
  allowed_features: string[] | null;
  initial_credits: number;
  total_credits: number;
  used_credits: number;
  remaining_credits: number;
  member_count: number;
  created_at: string;
}

export interface OrgMember {
  user_id: string;
  email: string;
  username: string;
  full_name: string | null;
  role: 'org_admin' | 'member';
  joined_at: string;
}

export interface OrgInvite {
  id: string;
  email: string;
  role: 'org_admin' | 'member';
  accepted: boolean;
  expires_at: string;
  created_at: string;
}

export interface OrgCreditBalance {
  total_credits: number;
  used_credits: number;
  remaining: number;
}
