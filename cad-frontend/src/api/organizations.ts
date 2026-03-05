/**
 * Organization API client
 */
import { authFetch, API_BASE, extractErrorMessage } from './client';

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
  role: string;
  joined_at: string;
}

export interface OrgInvite {
  id: string;
  email: string;
  role: string;
  accepted: boolean;
  expires_at: string;
  created_at: string;
}

export interface OrgCreditUsage {
  user_id: string;
  username: string;
  email: string;
  credits_used: number;
}

export interface OrgCreateUserRequest {
  email: string;
  username: string;
  full_name?: string;
  phone?: string;
  role?: string;
  send_email?: boolean;
}

export interface OrgCreateUserResponse {
  id: string;
  email: string;
  username: string;
  temp_password: string;
  must_change_password: boolean;
  message: string;
}

async function orgFetch(path: string, options?: RequestInit) {
  const response = await authFetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options?.headers,
    },
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({ detail: 'Request failed' }));
    throw new Error(extractErrorMessage(error, 'Organization request failed'));
  }
  return response.json();
}

export const orgAPI = {
  // ─── CRUD ──────────────────────────────────────────────
  createOrg(data: { name: string; slug: string; max_seats: number; allowed_countries?: string[]; can_admin_create_users?: boolean; can_admin_make_admins?: boolean; allowed_features?: string[]; initial_credits?: number }): Promise<Organization> {
    return orgFetch('/api/orgs/', { method: 'POST', body: JSON.stringify(data) });
  },

  listOrgs(): Promise<Organization[]> {
    return orgFetch('/api/orgs/');
  },

  getMyOrg(): Promise<Organization> {
    return orgFetch('/api/orgs/my');
  },

  getOrg(orgId: string): Promise<Organization> {
    return orgFetch(`/api/orgs/${orgId}`);
  },

  updateOrg(orgId: string, data: Partial<{ name: string; max_seats: number; allowed_countries: string[]; is_active: boolean; can_admin_create_users: boolean; can_admin_make_admins: boolean; allowed_features: string[]; initial_credits: number }>): Promise<Organization> {
    return orgFetch(`/api/orgs/${orgId}`, { method: 'PATCH', body: JSON.stringify(data) });
  },

  deactivateOrg(orgId: string): Promise<{ message: string }> {
    return orgFetch(`/api/orgs/${orgId}`, { method: 'DELETE' });
  },

  updateMyOrg(data: { name?: string }): Promise<Organization> {
    return orgFetch('/api/orgs/my', { method: 'PATCH', body: JSON.stringify(data) });
  },

  createUserInOrg(orgId: string, data: OrgCreateUserRequest): Promise<OrgCreateUserResponse> {
    return orgFetch(`/api/orgs/${orgId}/users`, { method: 'POST', body: JSON.stringify(data) });
  },

  // ─── Members ───────────────────────────────────────────
  listMembers(orgId: string): Promise<OrgMember[]> {
    return orgFetch(`/api/orgs/${orgId}/members`);
  },

  addMember(orgId: string, userId: string, role: string = 'member'): Promise<OrgMember> {
    return orgFetch(`/api/orgs/${orgId}/members`, { method: 'POST', body: JSON.stringify({ user_id: userId, role }) });
  },

  removeMember(orgId: string, userId: string): Promise<{ message: string }> {
    return orgFetch(`/api/orgs/${orgId}/members/${userId}`, { method: 'DELETE' });
  },

  changeMemberRole(orgId: string, userId: string, role: string): Promise<{ message: string }> {
    return orgFetch(`/api/orgs/${orgId}/members/${userId}/role`, { method: 'PATCH', body: JSON.stringify({ role }) });
  },

  // ─── Invites ───────────────────────────────────────────
  createInvite(orgId: string, email: string, role: string = 'member'): Promise<OrgInvite> {
    return orgFetch(`/api/orgs/${orgId}/invites`, { method: 'POST', body: JSON.stringify({ email, role }) });
  },

  listInvites(orgId: string): Promise<OrgInvite[]> {
    return orgFetch(`/api/orgs/${orgId}/invites`);
  },

  revokeInvite(orgId: string, inviteId: string): Promise<{ message: string }> {
    return orgFetch(`/api/orgs/${orgId}/invites/${inviteId}`, { method: 'DELETE' });
  },

  acceptInvite(token: string): Promise<{ message: string }> {
    return orgFetch('/api/orgs/accept-invite', { method: 'POST', body: JSON.stringify({ token }) });
  },

  // ─── Credits ───────────────────────────────────────────
  grantOrgCredits(orgId: string, amount: number, description?: string): Promise<any> {
    return orgFetch(`/api/orgs/${orgId}/credits`, { method: 'POST', body: JSON.stringify({ amount, description }) });
  },

  getOrgCredits(orgId: string): Promise<{ total_credits: number; used_credits: number; remaining: number }> {
    return orgFetch(`/api/orgs/${orgId}/credits`);
  },

  getOrgUsage(orgId: string): Promise<OrgCreditUsage[]> {
    return orgFetch(`/api/orgs/${orgId}/credits/usage`);
  },
};
