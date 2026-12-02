import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { notifApi } from '../api/index.js';
import { useAuth } from './AuthContext.jsx';

const NotificationsContext = createContext(null);
const POLL_MS = 30_000;

/**
 * Polls the unread badge every 30 s while the tab is visible, and loads the
 * full list lazily when the bell is opened.
 */
export function NotificationsProvider({ children }) {
  const { isAuthenticated } = useAuth();
  const [unread, setUnread] = useState(0);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const timer = useRef(null);

  const refreshUnread = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      const res = await notifApi.unread();
      setUnread(Number(res.unread) || 0);
    } catch {
      /* a failed poll must never break the app shell */
    }
  }, [isAuthenticated]);

  const load = useCallback(async () => {
    if (!isAuthenticated) return;
    setLoading(true);
    setError('');
    try {
      const res = await notifApi.list({ limit: 40 });
      setItems(res.notifications || []);
      setUnread(Number(res.unread) || 0);
    } catch (err) {
      setError(err.message || 'Could not load notifications.');
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated) {
      setUnread(0);
      setItems([]);
      return undefined;
    }
    refreshUnread();
    const tick = () => {
      if (document.visibilityState === 'visible') refreshUnread();
    };
    timer.current = setInterval(tick, POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') refreshUnread();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      if (timer.current) clearInterval(timer.current);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [isAuthenticated, refreshUnread]);

  const markRead = useCallback(async (id) => {
    setItems((list) => list.map((n) => (n.id === id ? { ...n, read: true } : n)));
    setUnread((n) => Math.max(0, n - 1));
    try {
      await notifApi.read(id);
    } catch {
      /* optimistic — the poll will self-correct */
    }
  }, []);

  const markAllRead = useCallback(async () => {
    setItems((list) => list.map((n) => ({ ...n, read: true })));
    setUnread(0);
    try {
      await notifApi.readAll();
    } catch {
      /* ignore */
    }
  }, []);

  const value = useMemo(
    () => ({ unread, items, loading, error, load, refreshUnread, markRead, markAllRead }),
    [unread, items, loading, error, load, refreshUnread, markRead, markAllRead],
  );

  return <NotificationsContext.Provider value={value}>{children}</NotificationsContext.Provider>;
}

export function useNotifications() {
  const ctx = useContext(NotificationsContext);
  if (!ctx) throw new Error('useNotifications must be used inside <NotificationsProvider>');
  return ctx;
}
