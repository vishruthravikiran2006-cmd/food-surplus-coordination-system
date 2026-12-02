import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import MapView from '../components/MapView.jsx';
import { Notice, Spinner } from '../components/States.jsx';
import { listingApi } from '../api/index.js';
import { useToast } from '../context/ToastContext.jsx';
import { useConfirm } from '../context/ConfirmContext.jsx';
import { useI18n } from '../i18n/index.jsx';
import {
  estimateMinutes,
  fetchRoute,
  formatDistance,
  googleMapsUrl,
  haversineKm,
  osmUrl,
} from '../utils/geo.js';
import { countdown, minutesLeft, num1, secondsSince } from '../utils/format.js';

const POSITION_INTERVAL_MS = 5000;
const ROUTE_REFRESH_MS = 30000;
const REROUTE_DISTANCE_KM = 0.12;

/**
 * Live navigation for the volunteer / NGO who claimed the food.
 *
 * - watches the device position (navigator.geolocation.watchPosition)
 * - draws an OSRM driving route with turn-by-turn steps
 * - posts the position to the server every ~5 s so the provider can watch
 * - degrades to a straight line and a clear message when GPS or OSRM fails
 */
export default function Navigate() {
  const { id } = useParams();
  const { t } = useI18n();
  const toast = useToast();
  const confirm = useConfirm();
  const navigate = useNavigate();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [position, setPosition] = useState(null);
  const [gpsError, setGpsError] = useState('');
  const [route, setRoute] = useState(null);
  const [routeError, setRouteError] = useState('');
  const [routeLoading, setRouteLoading] = useState(false);
  const [busy, setBusy] = useState('');
  const [now, setNow] = useState(Date.now());
  const [lastSent, setLastSent] = useState(null);

  const watchId = useRef(null);
  const lastRouteOrigin = useRef(null);
  const lastRouteAt = useRef(0);
  const latest = useRef({ position: null, listing: null });

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await listingApi.get(id);
      setData(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const listing = data?.listing;
  const destination = listing?.location || null;

  useEffect(() => {
    latest.current = { position, listing };
  }, [position, listing]);

  // ---- watch the device position ----
  useEffect(() => {
    if (!('geolocation' in navigator)) {
      setGpsError('This browser cannot share your location. Use the Google Maps link below.');
      return undefined;
    }
    watchId.current = navigator.geolocation.watchPosition(
      (pos) => {
        setPosition({ lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy });
        setGpsError('');
      },
      (err) => {
        setGpsError(
          err.code === 1
            ? 'Location permission denied. Distances are measured from the last known point — you can still open the route in Google Maps.'
            : 'Your GPS signal is weak right now. We will keep trying.',
        );
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 4000 },
    );
    return () => {
      if (watchId.current != null) navigator.geolocation.clearWatch(watchId.current);
      watchId.current = null;
    };
  }, []);

  // ---- send the position to the server every ~5 s ----
  useEffect(() => {
    if (!listing || listing.status !== 'claimed') return undefined;
    const id_ = window.setInterval(async () => {
      const p = latest.current.position;
      if (!p) return;
      try {
        await listingApi.sendPosition(id, {
          lat: p.lat,
          lng: p.lng,
          accuracy: p.accuracy,
        });
        setLastSent(Date.now());
      } catch {
        /* silent — tracking retries on the next tick */
      }
    }, POSITION_INTERVAL_MS);
    return () => window.clearInterval(id_);
  }, [id, listing?.status]);

  // ---- fetch / refresh the OSRM route ----
  const loadRoute = useCallback(
    async (origin, target, { force = false } = {}) => {
      if (!origin || !target) return;
      const moved = lastRouteOrigin.current ? haversineKm(lastRouteOrigin.current, origin) : Infinity;
      const stale = Date.now() - lastRouteAt.current > ROUTE_REFRESH_MS;
      if (!force && !stale && moved < REROUTE_DISTANCE_KM) return;

      setRouteLoading(true);
      try {
        const res = await fetchRoute(origin, target);
        if (res) {
          setRoute(res);
          setRouteError('');
        } else {
          setRoute(null);
          setRouteError('No driving route was returned — showing the straight-line distance.');
        }
      } catch {
        setRoute(null);
        setRouteError(t('map.routeFailed'));
      } finally {
        lastRouteOrigin.current = origin;
        lastRouteAt.current = Date.now();
        setRouteLoading(false);
      }
    },
    [t],
  );

  useEffect(() => {
    if (!destination) return;
    if (!position) return;
    loadRoute(position, destination);
  }, [position?.lat, position?.lng, destination?.lat, destination?.lng, loadRoute]);

  // ---- one-second ticker for the pickup countdown ----
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const straightKm = useMemo(() => (position && destination ? haversineKm(position, destination) : null), [position, destination]);
  const distanceKm = route?.distanceKm ?? straightKm;
  const etaMinutes = route?.durationMinutes ?? estimateMinutes(straightKm);

  const minutesLeftToDeadline = listing?.expiresAt
    ? Math.round((new Date(listing.expiresAt).getTime() - now) / 60000)
    : listing?.minutesLeft;
  const claimMinutes = listing?.claimDeadline
    ? Math.max(0, Math.round((new Date(listing.claimDeadline).getTime() - now) / 60000))
    : listing?.claimMinutesLeft;

  const path = useMemo(() => {
    if (route?.geometry?.length) return route.geometry;
    if (position && destination) return [[position.lat, position.lng], [destination.lat, destination.lng]];
    return null;
  }, [route, position, destination]);

  const markers = useMemo(() => {
    const list = [];
    if (destination) {
      list.push({
        position: destination,
        tone: 'brand',
        label: 'Pickup',
        popup: `<strong>${escapeHtml(listing?.provider?.org || listing?.provider?.name || 'Pickup point')}</strong><br/>${escapeHtml(listing?.address || listing?.area || '')}`,
      });
    }
    if (position) {
      list.push({ position, tone: 'sky', kind: 'me', title: 'Your live position' });
    }
    return list;
  }, [destination, position, listing]);

  const recentre = () => {
    if (position) setCentreTick((t2) => t2 + 1);
  };

  const [centreTick, setCentreTick] = useState(0);
  const centre = useMemo(() => position || destination || null, [position, destination, centreTick]);

  const release = async () => {
    const ok = await confirm({
      title: 'Release this claim?',
      message: 'The food goes back to the pool and the provider is notified. Someone closer may collect it.',
      confirmLabel: 'Release claim',
      danger: true,
    });
    if (!ok) return;
    setBusy('release');
    try {
      await listingApi.unclaim(id);
      toast.success('Claim released.');
      navigate('/app/browse');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy('');
    }
  };

  if (loading) {
    return <div className="page"><div className="loading-row"><Spinner size="lg" /> Loading pickup…</div></div>;
  }

  if (error || !listing) {
    return (
      <div className="page">
        <Notice type="error">{error || 'This listing could not be loaded.'}</Notice>
        <Link to="/app/claims" className="btn btn-outline" style={{ marginTop: 12 }}>Back to my pickups</Link>
      </div>
    );
  }

  if (listing.status !== 'claimed') {
    return (
      <div className="page page-narrow">
        <div className="card card-pad stack">
          <h1 className="h2">This pickup is {listing.status}</h1>
          <p className="muted">
            Navigation is only available while a claim is active. {listing.status === 'collected'
              ? 'This food was already collected — thank you!'
              : 'Open the listing to see the full timeline.'}
          </p>
          <div className="row-wrap">
            <Link to={`/app/food/${listing.id}`} className="btn btn-primary">Open listing</Link>
            <Link to="/app/browse" className="btn btn-outline">Find more food</Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="page" style={{ maxWidth: 1440 }}>
      <div className="page-head" style={{ marginBottom: 'var(--s-4)' }}>
        <div>
          <div className="row" style={{ gap: 8, marginBottom: 6 }}>
            <Link to="/app/claims" className="small row" style={{ color: 'var(--text-muted)', gap: 4 }}>
              <Icon name="arrow-left" size={14} /> My pickups
            </Link>
            <span className="badge badge-amber"><Icon name="truck" size={11} /> Claim active</span>
            {lastSent && <span className="badge badge-green"><span className="badge-dot" /> sharing location</span>}
          </div>
          <h1 className="h2">{listing.title}</h1>
          <p className="small muted">
            {listing.provider?.org || listing.provider?.name} · {listing.address || listing.area}
          </p>
        </div>
        <div className="row-wrap">
          {listing.provider?.phone && (
            <a href={`tel:${listing.provider.phone}`} className="btn btn-outline">
              <Icon name="phone" size={15} /> {t('food.callProvider')}
            </a>
          )}
          <button type="button" className="btn btn-danger-soft" onClick={release} disabled={busy === 'release'}>
            {busy === 'release' ? <span className="spinner" /> : <Icon name="refresh" size={15} />} {t('food.release')}
          </button>
        </div>
      </div>

      <div className="grid grid-sidebar">
        <div className="stack-sm">
          <MapView
            center={centre}
            zoom={15}
            markers={markers}
            route={path}
            height={undefined}
            className="map-fullscreen"
            fitMarkers={false}
          >
            <div className="map-toolbar">
              <span className="map-chip"><Icon name="nav" size={12} /> {distanceKm != null ? formatDistance(distanceKm) : 'locating…'}</span>
              <span className="map-chip"><Icon name="clock" size={12} /> ETA {etaMinutes != null ? `${etaMinutes} min` : '—'}</span>
              {routeLoading && <span className="map-chip"><span className="spinner" style={{ width: 11, height: 11 }} /> updating route</span>}
              <button type="button" className="map-chip" style={{ cursor: 'pointer' }} onClick={recentre}>
                <Icon name="crosshair" size={12} /> {t('map.recenter')}
              </button>
            </div>
            <div className="map-overlay">
              <div className="row" style={{ gap: 10 }}>
                <span className="kpi-icon" style={{ background: 'var(--brand-50)', color: 'var(--teal-700)' }}>
                  <Icon name="clock" size={15} />
                </span>
                <div>
                  <div className="small strong">Pickup window {countdown(claimMinutes)}</div>
                  <div className="tiny muted">Food expires in {minutesLeft(minutesLeftToDeadline)}</div>
                </div>
              </div>
              <div className="row-wrap" style={{ marginLeft: 'auto', gap: 8 }}>
                <a href={googleMapsUrl(destination, position)} target="_blank" rel="noreferrer" className="btn btn-primary btn-sm">
                  <Icon name="external" size={13} /> {t('map.openGoogle')}
                </a>
                <a href={osmUrl(destination, position)} target="_blank" rel="noreferrer" className="btn btn-outline btn-sm">
                  <Icon name="map" size={13} /> {t('map.openOsm')}
                </a>
              </div>
            </div>
          </MapView>
        </div>

        <aside className="stack">
          <div className="card card-pad-sm">
            <div className="kpi-grid" style={{ gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 10 }}>
              <div className="panel" style={{ padding: 10 }}>
                <div className="tiny subtle">Distance</div>
                <div className="strong" style={{ fontSize: 19 }}>{distanceKm != null ? formatDistance(distanceKm) : '—'}</div>
              </div>
              <div className="panel" style={{ padding: 10 }}>
                <div className="tiny subtle">ETA (driving)</div>
                <div className="strong" style={{ fontSize: 19 }}>{etaMinutes != null ? `${etaMinutes} min` : '—'}</div>
              </div>
              <div className="panel" style={{ padding: 10 }}>
                <div className="tiny subtle">Quantity</div>
                <div className="strong" style={{ fontSize: 19 }}>{num1(listing.quantityKg)} kg</div>
              </div>
              <div className="panel" style={{ padding: 10 }}>
                <div className="tiny subtle">Portions</div>
                <div className="strong" style={{ fontSize: 19 }}>{listing.claimServings || listing.servings}</div>
              </div>
            </div>
            {gpsError && <Notice type="warn" >{gpsError}</Notice>}
            {routeError && <Notice type="info">{t('map.routeFailed')}</Notice>}
            {!position && !gpsError && (
              <div className="row small muted"><span className="spinner" /> Getting your GPS position…</div>
            )}
          </div>

          <div className="card">
            <div className="card-head">
              <h2>Turn-by-turn</h2>
              <span className="badge badge-slate">{route?.steps?.length || 0} steps</span>
            </div>
            <div className="card-body" style={{ maxHeight: 340, overflowY: 'auto' }}>
              {route?.steps?.length ? (
                <ul className="directions">
                  {route.steps.map((s, i) => (
                    <li key={`${s.text}-${i}`}>
                      <span className="dir-icon"><Icon name={dirIcon(s)} size={13} /></span>
                      <span className="grow">{s.text}</span>
                      {s.distance > 0 && <span className="dir-dist">{formatDistance(s.distance / 1000)}</span>}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="small muted">
                  {routeLoading
                    ? 'Loading directions…'
                    : 'Directions are unavailable right now. Use the Google Maps or OpenStreetMap button for turn-by-turn navigation.'}
                </p>
              )}
            </div>
          </div>

          <div className="card card-pad-sm stack-sm">
            <div className="row" style={{ gap: 8 }}>
              <Icon name="info" size={15} style={{ color: 'var(--info)' }} />
              <span className="small strong">When you arrive</span>
            </div>
            <ol className="checklist">
              <li><span className="box"><Icon name="check" size={11} /></span> Tell the kitchen your name and claim.</li>
              <li><span className="box"><Icon name="check" size={11} /></span> Check the food is still safe and sealed.</li>
              <li><span className="box"><Icon name="check" size={11} /></span> The provider marks the pickup collected.</li>
            </ol>
            <Link to={`/app/food/${listing.id}`} className="btn btn-outline btn-sm">Open listing details</Link>
          </div>
        </aside>
      </div>
    </div>
  );
}

function dirIcon(step) {
  const { type, modifier } = step;
  if (type === 'depart') return 'crosshair';
  if (type === 'arrive') return 'pin';
  if (type === 'roundabout' || type === 'rotary') return 'refresh';
  if (modifier === 'left' || modifier === 'sharp left' || modifier === 'slight left') return 'arrow-left';
  if (modifier === 'right' || modifier === 'sharp right' || modifier === 'slight right') return 'arrow-right';
  if (modifier === 'uturn') return 'refresh';
  return 'nav';
}

function escapeHtml(str = '') {
  return String(str).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
