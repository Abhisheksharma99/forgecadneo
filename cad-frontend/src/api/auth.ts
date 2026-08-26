/**
 * Authentication API client
 * NOTE: Auth endpoints use raw fetch (not authFetch) because they manage
 * their own cookie-based authentication flow.
 */
import { API_BASE, extractErrorMessage, safeResponseJson } from './client';

export interface LoginRequest {
  email: string;
  password: string;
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
  role_in_org: string;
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
  role: string; // 'super_admin' | 'org_admin' | 'member'
  subscription_tier: string;
  created_at: string;
  last_login: string | null;
  org: UserOrg | null;
  must_change_password: boolean;
}

export const authAPI = {
  async register(data: RegisterRequest): Promise<User> {
    const response = await fetch(`${API_BASE}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include', // Include cookies
      body: JSON.stringify(data),
    });

    if (!response.ok) {
      const error = await safeResponseJson(response);
      throw new Error(extractErrorMessage(error, 'Registration failed'));
    }

    return response.json();
  },

  async login(credentials: LoginRequest): Promise<TokenResponse> {
    const response = await fetch(`${API_BASE}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include', // Include cookies - server sets HTTP-only cookies
      body: JSON.stringify(credentials),
    });

    if (!response.ok) {
      const error = await safeResponseJson(response);

      // Handle structured error with code (e.g. email not verified)
      if (error.detail && typeof error.detail === 'object' && !Array.isArray(error.detail) && error.detail.code) {
        const err = new Error(error.detail.message || 'Login failed') as any;
        err.code = error.detail.code;
        err.email = error.detail.email;
        throw err;
      }

      throw new Error(extractErrorMessage(error, 'Login failed'));
    }

    return response.json();
  },

  /**
   * Get current user info using cookies (no token parameter needed)
   */
  async getCurrentUser(): Promise<User> {
    const response = await fetch(`${API_BASE}/api/auth/me`, {
      credentials: 'include', // Use HTTP-only cookies for auth
    });

    if (!response.ok) {
      throw new Error('Failed to get user info');
    }

    return response.json();
  },

  /**
   * Refresh tokens using HTTP-only cookie (no token parameter needed)
   */
  async refreshToken(): Promise<TokenResponse> {
    const response = await fetch(`${API_BASE}/api/auth/refresh`, {
      method: 'POST',
      credentials: 'include', // Use HTTP-only cookies for refresh
    });

    if (!response.ok) {
      throw new Error('Token refresh failed');
    }

    return response.json();
  },

  async logout(): Promise<void> {
    await fetch(`${API_BASE}/api/auth/logout`, {
      method: 'POST',
      credentials: 'include', // Server clears HTTP-only cookies
    });
  },

  async verifyEmail(token: string): Promise<{ message: string }> {
    const response = await fetch(`${API_BASE}/api/auth/verify-email?token=${encodeURIComponent(token)}`, {
      credentials: 'include',
    });

    if (!response.ok) {
      const error = await safeResponseJson(response);
      throw new Error(extractErrorMessage(error, 'Verification failed'));
    }

    return response.json();
  },

  async verifyCode(email: string, code: string): Promise<{ message: string }> {
    const response = await fetch(`${API_BASE}/api/auth/verify-code`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ email, code }),
    });

    if (!response.ok) {
      const error = await safeResponseJson(response);
      throw new Error(extractErrorMessage(error, 'Verification failed'));
    }

    return response.json();
  },

  async resendVerification(email: string): Promise<{ message: string }> {
    const response = await fetch(`${API_BASE}/api/auth/resend-verification`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ email }),
    });

    if (!response.ok) {
      const error = await safeResponseJson(response);
      throw new Error(extractErrorMessage(error, 'Failed to resend verification'));
    }

    return response.json();
  },

  async updateProfile(data: { full_name?: string; phone?: string; company?: string; job_title?: string }): Promise<User> {
    const response = await fetch(`${API_BASE}/api/auth/profile`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(data),
    });

    if (!response.ok) {
      const error = await safeResponseJson(response);
      throw new Error(extractErrorMessage(error, 'Profile update failed'));
    }

    return response.json();
  },

  async deleteAccount(): Promise<void> {
    const response = await fetch(`${API_BASE}/api/auth/account`, {
      method: 'DELETE',
      credentials: 'include',
    });

    if (!response.ok) {
      const error = await safeResponseJson(response);
      throw new Error(extractErrorMessage(error, 'Account deletion failed'));
    }
  },

  async logoutAll(): Promise<void> {
    const response = await fetch(`${API_BASE}/api/auth/logout-all`, {
      method: 'POST',
      credentials: 'include',
    });

    if (!response.ok) {
      const error = await safeResponseJson(response);
      throw new Error(extractErrorMessage(error, 'Failed to logout all devices'));
    }
  },

  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    const response = await fetch(`${API_BASE}/api/auth/change-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include', // Use HTTP-only cookies for auth
      body: JSON.stringify({
        current_password: currentPassword,
        new_password: newPassword,
      }),
    });

    if (!response.ok) {
      const error = await safeResponseJson(response);
      throw new Error(extractErrorMessage(error, 'Password change failed'));
    }
  },

  async getByokStatus(): Promise<{ active: boolean; last4: string | null }> {
    const response = await fetch(`${API_BASE}/api/auth/byok`, {
      credentials: 'include',
    });
    if (!response.ok) {
      const error = await safeResponseJson(response);
      throw new Error(extractErrorMessage(error, 'Failed to load API key status'));
    }
    return response.json();
  },

  async setByokKey(apiKey: string): Promise<{ active: boolean; last4: string | null }> {
    const response = await fetch(`${API_BASE}/api/auth/byok`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ api_key: apiKey }),
    });
    if (!response.ok) {
      const error = await safeResponseJson(response);
      throw new Error(extractErrorMessage(error, 'Failed to save API key'));
    }
    return response.json();
  },

  async removeByokKey(): Promise<void> {
    const response = await fetch(`${API_BASE}/api/auth/byok`, {
      method: 'DELETE',
      credentials: 'include',
    });
    if (!response.ok) {
      const error = await safeResponseJson(response);
      throw new Error(extractErrorMessage(error, 'Failed to remove API key'));
    }
  },

  async forgotPassword(email: string): Promise<{ message: string }> {
    const response = await fetch(`${API_BASE}/api/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ email }),
    });

    if (!response.ok) {
      const error = await safeResponseJson(response);
      throw new Error(extractErrorMessage(error, 'Failed to send password reset'));
    }

    return response.json();
  },

  async resetPassword(token: string, newPassword: string): Promise<{ message: string }> {
    const response = await fetch(`${API_BASE}/api/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ token, new_password: newPassword }),
    });

    if (!response.ok) {
      const error = await safeResponseJson(response);
      throw new Error(extractErrorMessage(error, 'Password reset failed'));
    }

    return response.json();
  },

  async resetPasswordWithCode(email: string, code: string, newPassword: string): Promise<{ message: string }> {
    const response = await fetch(`${API_BASE}/api/auth/reset-password-code`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ email, code, new_password: newPassword }),
    });

    if (!response.ok) {
      const error = await safeResponseJson(response);
      throw new Error(extractErrorMessage(error, 'Password reset failed'));
    }

    return response.json();
  },
};
