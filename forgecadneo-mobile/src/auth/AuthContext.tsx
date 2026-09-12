import React, { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import * as authApi from '@/src/api/auth';
import { clearTokens, getRefreshToken, loadTokens, onAuthExpired, setTokens } from '@/src/api/client';
import type { ByokStatus, RegisterRequest, UpdateProfileRequest, User } from '@/src/types/api';

interface AuthContextValue {
  user: User | null;
  /** True while restoring the session on app start. */
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<void>;
  /** Registers and then signs in. In production the sign-in may fail until the email is verified. */
  register: (data: RegisterRequest) => Promise<void>;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
  refreshUser: () => Promise<User>;
  updateProfile: (data: UpdateProfileRequest) => Promise<User>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  deleteAccount: () => Promise<void>;
  byok: ByokStatus | null;
  refreshByok: () => Promise<void>;
  setByokKey: (apiKey: string) => Promise<void>;
  removeByokKey: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [byok, setByok] = useState<ByokStatus | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const clearSession = useCallback(async () => {
    await clearTokens();
    setUser(null);
    setByok(null);
  }, []);

  const refreshByok = useCallback(async () => {
    try {
      setByok(await authApi.getByokStatus());
    } catch {
      setByok(null);
    }
  }, []);

  // Restore session on mount: a stored refresh token lets /me succeed (the
  // client refreshes the access token transparently on 401).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const hasRefreshToken = await loadTokens();
        if (hasRefreshToken) {
          const me = await authApi.getMe();
          if (cancelled) return;
          setUser(me);
          await refreshByok();
        }
      } catch {
        await clearSession();
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [clearSession, refreshByok]);

  useEffect(() => onAuthExpired(() => {
    setUser(null);
    setByok(null);
  }), []);

  const login = useCallback(async (email: string, password: string) => {
    const tokens = await authApi.login(email, password);
    await setTokens(tokens);
    const me = await authApi.getMe();
    setUser(me);
    await refreshByok();
  }, [refreshByok]);

  const register = useCallback(async (data: RegisterRequest) => {
    await authApi.register(data);
    await login(data.email, data.password);
  }, [login]);

  const logout = useCallback(async () => {
    try {
      await authApi.logout(getRefreshToken());
    } catch {
      // Revocation failures must not block signing out locally.
    } finally {
      await clearSession();
    }
  }, [clearSession]);

  const logoutAll = useCallback(async () => {
    try {
      await authApi.logoutAll();
    } finally {
      await clearSession();
    }
  }, [clearSession]);

  const refreshUser = useCallback(async () => {
    const me = await authApi.getMe();
    setUser(me);
    return me;
  }, []);

  const updateProfile = useCallback(async (data: UpdateProfileRequest) => {
    const updated = await authApi.updateProfile(data);
    setUser(updated);
    return updated;
  }, []);

  const changePassword = useCallback(
    (currentPassword: string, newPassword: string) => authApi.changePassword(currentPassword, newPassword),
    [],
  );

  const deleteAccount = useCallback(async () => {
    await authApi.deleteAccount();
    await clearSession();
  }, [clearSession]);

  const setByokKey = useCallback(async (apiKey: string) => {
    setByok(await authApi.setByokKey(apiKey));
  }, []);

  const removeByokKey = useCallback(async () => {
    setByok(await authApi.removeByokKey());
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isLoading,
      isAuthenticated: user !== null,
      login,
      register,
      logout,
      logoutAll,
      refreshUser,
      updateProfile,
      changePassword,
      deleteAccount,
      byok,
      refreshByok,
      setByokKey,
      removeByokKey,
    }),
    [user, isLoading, login, register, logout, logoutAll, refreshUser, updateProfile, changePassword, deleteAccount, byok, refreshByok, setByokKey, removeByokKey],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
