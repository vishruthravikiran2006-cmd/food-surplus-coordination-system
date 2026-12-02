import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { getPosition } from '../utils/geo.js';
import { useAuth } from './AuthContext.jsx';

const LocationContext = createContext(null);

/**
 * One shared place for "where is this user right now".
 *
 * Order of preference:
 *   1. the live GPS fix (if the browser allowed it)
 *   2. the location saved on the account
 *   3. Bengaluru centre (so the UI always has something to show)
 *
 * Requesting permission is explicitly user-driven (`request()`), never on load,
 * which keeps the app from firing a permission prompt on the landing page.
 */
export function LocationProvider({ children }) {
  const { user, isAuthenticated } = useAuth();
  const [coords, setCoords] = useState(null);
  const [source, setSource] = useState('none');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const askedRef = useRef(false);
  // A live fix (GPS or a manual pin) outranks the saved account location, so
  // remember whether we have one — as a ref, because reading `source` inside an
  // effect that also writes it would re-run the effect forever.
  const liveRef = useRef(false);

  // Fall back to the saved account location as soon as it is known.
  useEffect(() => {
    if (!isAuthenticated) {
      liveRef.current = false;
      setCoords((prev) => (prev === null ? prev : null));
      setSource((prev) => (prev === 'none' ? prev : 'none'));
      return;
    }
    const lat = Number(user?.location?.lat);
    const lng = Number(user?.location?.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
    if (liveRef.current) return; // never overwrite a live fix
    setCoords((prev) => (prev && prev.lat === lat && prev.lng === lng ? prev : { lat, lng }));
    setSource((prev) => (prev === 'account' ? prev : 'account'));
  }, [isAuthenticated, user?.location?.lat, user?.location?.lng]);

  const request = useCallback(async ({ silent = false } = {}) => {
    setPending(true);
    if (!silent) setError('');
    try {
      const pos = await getPosition();
      liveRef.current = true;
      setCoords({ lat: pos.lat, lng: pos.lng });
      setSource('gps');
      setError('');
      askedRef.current = true;
      return pos;
    } catch (err) {
      setError(err.message);
      setSource((prev) => (prev === 'gps' ? 'account' : prev));
      throw err;
    } finally {
      setPending(false);
    }
  }, []);

  const setManual = useCallback((next) => {
    if (!next || !Number.isFinite(Number(next.lat)) || !Number.isFinite(Number(next.lng))) return;
    liveRef.current = true;
    setCoords({ lat: Number(next.lat), lng: Number(next.lng) });
    setSource('manual');
  }, []);

  const value = useMemo(
    () => ({
      coords,
      source,
      error,
      pending,
      hasFix: source === 'gps',
      request,
      setManual,
      clearError: () => setError(''),
    }),
    [coords, source, error, pending, request, setManual],
  );

  return <LocationContext.Provider value={value}>{children}</LocationContext.Provider>;
}

export function useLocation() {
  const ctx = useContext(LocationContext);
  if (!ctx) throw new Error('useLocation must be used inside <LocationProvider>');
  return ctx;
}
