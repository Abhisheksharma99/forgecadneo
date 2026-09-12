/**
 * Authentication API — cad-backend/app/api/auth.py
 */
import { apiClient } from './client';
import type {
  ByokStatus,
  MessageResponse,
  RegisterRequest,
  TokenResponse,
  UpdateProfileRequest,
  User,
} from '../types/api';

export async function login(email: string, password: string): Promise<TokenResponse> {
  const { data } = await apiClient.post<TokenResponse>('/api/auth/login', { email, password });
  return data;
}

/** POST /api/auth/register returns the created user (no tokens); log in afterwards. */
export async function register(payload: RegisterRequest): Promise<User> {
  const { data } = await apiClient.post<User>('/api/auth/register', payload);
  return data;
}

export async function getMe(): Promise<User> {
  const { data } = await apiClient.get<User>('/api/auth/me');
  return data;
}

export async function logout(refreshToken: string | null): Promise<void> {
  await apiClient.post('/api/auth/logout', refreshToken ? { refresh_token: refreshToken } : undefined);
}

export async function logoutAll(): Promise<void> {
  await apiClient.post('/api/auth/logout-all');
}

export async function updateProfile(payload: UpdateProfileRequest): Promise<User> {
  const { data } = await apiClient.patch<User>('/api/auth/profile', payload);
  return data;
}

export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  await apiClient.post('/api/auth/change-password', {
    current_password: currentPassword,
    new_password: newPassword,
  });
}

export async function deleteAccount(): Promise<void> {
  await apiClient.delete('/api/auth/account');
}

export async function forgotPassword(email: string): Promise<MessageResponse> {
  const { data } = await apiClient.post<MessageResponse>('/api/auth/forgot-password', { email });
  return data;
}

export async function resetPassword(token: string, newPassword: string): Promise<MessageResponse> {
  const { data } = await apiClient.post<MessageResponse>('/api/auth/reset-password', {
    token,
    new_password: newPassword,
  });
  return data;
}

export async function resetPasswordWithCode(email: string, code: string, newPassword: string): Promise<MessageResponse> {
  const { data } = await apiClient.post<MessageResponse>('/api/auth/reset-password-code', {
    email,
    code,
    new_password: newPassword,
  });
  return data;
}

export async function verifyCode(email: string, code: string): Promise<MessageResponse> {
  const { data } = await apiClient.post<MessageResponse>('/api/auth/verify-code', { email, code });
  return data;
}

export async function resendVerification(email: string): Promise<MessageResponse> {
  const { data } = await apiClient.post<MessageResponse>('/api/auth/resend-verification', { email });
  return data;
}

export async function getByokStatus(): Promise<ByokStatus> {
  const { data } = await apiClient.get<ByokStatus>('/api/auth/byok');
  return data;
}

export async function setByokKey(apiKey: string): Promise<ByokStatus> {
  const { data } = await apiClient.put<ByokStatus>('/api/auth/byok', { api_key: apiKey });
  return data;
}

export async function removeByokKey(): Promise<ByokStatus> {
  const { data } = await apiClient.delete<ByokStatus>('/api/auth/byok');
  return data;
}
