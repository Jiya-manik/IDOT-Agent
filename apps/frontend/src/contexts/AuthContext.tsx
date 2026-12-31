import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { UserDTO } from '@idot-agent/shared';
import { api, getStoredToken, HealthStatus, setStoredToken } from '../lib/api';

interface AuthContextValue {
  user: UserDTO | null;
  token: string | null;
  loading: boolean;
  health: HealthStatus | null;
  refreshHealth: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  register: (payload: { name: string; email: string; password: string; organization?: string }) => Promise<void>;
  logout: () => Promise<void>;
  setUser: (user: UserDTO) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserDTO | null>(null);
  const [token, setToken] = useState<string | null>(() => getStoredToken());
  const [loading, setLoading] = useState(true);
  const [health, setHealth] = useState<HealthStatus | null>(null);

  const refreshHealth = useCallback(async () => {
    try {
      const res = await fetch(`${(import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') || '/api'}/health`);
      const json = await res.json();
      if (json?.data) setHealth(json.data as HealthStatus);
    } catch {
      setHealth({
        service: 'IDOT-Agent API',
        version: '1.0.0',
        status: 'degraded',
        database: 'disconnected',
        geminiConfigured: false,
        geminiModel: 'gemini-2.0-flash',
        missingConfig: ['BACKEND_UNREACHABLE'],
        timestamp: new Date().toISOString(),
      });
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      await refreshHealth();
      const stored = getStoredToken();
      if (!stored) {
        if (active) setLoading(false);
        return;
      }
      try {
        const data = await api.auth.me();
        if (active) {
          setUser(data.user);
          setToken(stored);
        }
      } catch {
        setStoredToken(null);
        if (active) {
          setUser(null);
          setToken(null);
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [refreshHealth]);

  const login = useCallback(async (email: string, password: string) => {
    const data = await api.auth.login({ email, password });
    setStoredToken(data.token);
    setToken(data.token);
    setUser(data.user);
  }, []);

  const register = useCallback(
    async (payload: { name: string; email: string; password: string; organization?: string }) => {
      const data = await api.auth.register(payload);
      setStoredToken(data.token);
      setToken(data.token);
      setUser(data.user);
    },
    [],
  );

  const logout = useCallback(async () => {
    try {
      await api.auth.logout();
    } catch {
      // ignore network error on logout
    }
    setStoredToken(null);
    setToken(null);
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, token, loading, health, refreshHealth, login, register, logout, setUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
