import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { authApi } from '../api/index.js';
import { setUnauthorizedHandler, tokenStore } from '../api/client.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => (tokenStore.get() ? tokenStore.getCachedUser() : null));
  const [booting, setBooting] = useState(() => Boolean(tokenStore.get()));
  const [error, setError] = useState('');
  const bootedRef = useRef(false);

  const persist = useCallback((nextUser, token) => {
    if (token) tokenStore.set(token);
    tokenStore.setCachedUser(nextUser);
    setUser(nextUser);
  }, []);

  const logout = useCallback(() => {
    tokenStore.clear();
    setUser(null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      tokenStore.clear();
      setUser(null);
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  // Validate the stored token once on boot so a stale session never shows a
  // half-broken app shell.
  useEffect(() => {
    if (bootedRef.current) return;
    bootedRef.current = true;
    if (!tokenStore.get()) {
      setBooting(false);
      return;
    }
    let alive = true;
    // A stalled /api/auth/me (API not running, wrong port, proxy still booting)
    // must never trap the app on "Checking your session…" — give up after 6 s
    // and fall back to the cached user, or to the login screen.
    const timeout = new Promise((_, reject) => {
      setTimeout(() => reject(new Error('SESSION_TIMEOUT')), 6000);
    });
    Promise.race([authApi.me(), timeout])
      .then((res) => {
        if (!alive) return;
        tokenStore.setCachedUser(res.user);
        setUser(res.user);
      })
      .catch((err) => {
        if (!alive) return;
        if (err?.message === 'SESSION_TIMEOUT') {
          // Keep the cached session: the server may just be slow to start.
          setError('Could not reach the server — showing your cached session.');
          return;
        }
        tokenStore.clear();
        setUser(null);
      })
      .finally(() => {
        if (alive) setBooting(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  const login = useCallback(
    async (email, password) => {
      setError('');
      const res = await authApi.login({ email: email.trim().toLowerCase(), password });
      persist(res.user, res.token);
      return res.user;
    },
    [persist],
  );

  const register = useCallback(
    async (payload) => {
      setError('');
      const res = await authApi.register(payload);
      persist(res.user, res.token);
      return res.user;
    },
    [persist],
  );

  const refreshUser = useCallback(async () => {
    const res = await authApi.me();
    tokenStore.setCachedUser(res.user);
    setUser(res.user);
    return res.user;
  }, []);

  const updateProfile = useCallback(async (payload) => {
    const res = await authApi.updateMe(payload);
    tokenStore.setCachedUser(res.user);
    setUser(res.user);
    return res.user;
  }, []);

  const value = useMemo(
    () => ({
      user,
      booting,
      error,
      setError,
      isAuthenticated: Boolean(user),
      role: user?.role || null,
      login,
      register,
      logout,
      refreshUser,
      updateProfile,
      hasLocation: Boolean(user?.location),
    }),
    [user, booting, error, login, register, logout, refreshUser, updateProfile],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
