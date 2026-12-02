import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import MapView from '../components/MapView.jsx';
import { Avatar, RoleBadge } from '../components/Badges.jsx';
import { Notice, Spinner } from '../components/States.jsx';
import { listingApi } from '../api/index.js';
import { useToast } from '../context/ToastContext.jsx';
import { useConfirm } from '../context/ConfirmContext.jsx';
import { formatDistance, googleMapsUrl, haversineKm, osmUrl } from '../utils/geo.js';
import { countdown, minutesLeft, num1, secondsSince, timeOnly } from '../utils/format.js';

const POLL_MS = 5000;

/**
 * Provider view: watch the volunteer's live position while they collect.
 * Polls every 5 s, shows distance / ETA / "live vs last seen" and lets the
 * provider mark the pickup collected.
 */
export default function TrackPickup() {
  const { id } = useParams();
  const toast = useToast();
  const confirm = useConfirm();

  const [state, setState] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);
  const [busy, setBusy] = useState(false);
  const [pollError, setPollError] = useState('');
  const firstLoad = useRef(true);

  const load = useCallback(async () => {
    try {
      const res = await listingApi.track(id);
      setState(res);
      setError('');
      setPollError('');
    } catch (err) {
      if (firstLoad.current) setError(err.message);
      else setPollError(err.message);
    } finally {
      firstLoad.current = false;
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  // Poll while the tab is visible; a hidden tab does not need live updates.
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') load();
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [load]);

  // Re-render every second so "last seen" stays truthful between polls.
  useEffect(() => {
    const timer = window.setInterval(() => setTick((n) => n + 1), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const listing = state?.listing;
  const tracking = state?.tracking;
  const claimer = state?.claimer;
  const provider = state?.provider;

  const lastSeen = tracking?.lastSeenSecondsAgo != null && tracking?.last?.at
    ? Math.max(0, secondsSince(tracking.last.at))
    : null;
  const isLive = lastSeen != null && lastSeen <= 30;

  const distanceKm = useMemo(() => {
    if (!tracking?.last || !listing?.location) return tracking?.distanceKm ?? null;
    return haversineKm(tracking.last, listing.location);
  }, [tracking, listing]);

  const markers = useMemo(() => {
    const list = [];
    if (listing?.location) {
      list.push({
        position: listing.location,
        tone: 'brand',
        label: 'Kitchen',
        popup: `<strong>${escapeHtml(provider?.org || provider?.name || 'Your kitchen')}</strong><br/>${escapeHtml(listing.address || listing.area || '')}`,
      });
    }
    if (tracking?.last) {
      list.push({
        position: { lat: tracking.last.lat, lng: tracking.last.lng },
        tone: isLive ? 'sky' : 'slate',
        kind: 'me',
        title: 'Volunteer position',
      });
    }
    const history = (tracking?.history || []).slice(-40).map((p) => ({ lat: p.lat, lng: p.lng }));
    return list;
  }, [listing, tracking, provider, isLive]);

  const trail = useMemo(() => {
    const pts = (tracking?.history || []).map((p) => [p.lat, p.lng]);
    if (pts.length >= 2) return pts;
    return null;
  }, [tracking]);

  const markCollected = async () => {
    const ok = await confirm({
      title: 'Confirm the pickup',
      message: `Mark "${listing.title}" as collected? Only confirm once the volunteer has taken the food.`,
      confirmLabel: 'Mark collected',
    });
    if (!ok) return;
    setBusy(true);
    try {
      await listingApi.collect(id);
      toast.success('Pickup marked collected. Reputation points awarded to the volunteer.');
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <div className="page"><div className="loading-row"><Spinner size="lg" /> Connecting to live tracking…</div></div>;

  if (error) {
    return (
      <div className="page page-narrow">
        <div className="card card-pad stack">
          <Notice type="error">{error}</Notice>
          <p className="small muted">Live tracking is only visible to the provider, the claimer and admins.</p>
          <Link to="/app/my-listings" className="btn btn-outline">Back to my listings</Link>
        </div>
      </div>
    );
  }

  if (!listing) return null;

  if (listing.status !== 'claimed') {
    return (
      <div className="page page-narrow">
        <div className="card card-pad stack">
          <h1 className="h2">Tracking has ended</h1>
          <p className="muted">
            This listing is now <strong>{listing.status}</strong>, so there is no live position to show.
          </p>
          <div className="row-wrap">
            <Link to={`/app/food/${listing.id}`} className="btn btn-primary">Open listing</Link>
            <Link to="/app/my-listings" className="btn btn-outline">My listings</Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      <div className="page-head" style={{ marginBottom: 'var(--s-4)' }}>
        <div>
          <div className="row" style={{ gap: 8, marginBottom: 6 }}>
            <Link to="/app/my-listings" className="small row" style={{ color: 'var(--text-muted)', gap: 4 }}>
              <Icon name="arrow-left" size={14} /> My listings
            </Link>
            <span className={`badge ${isLive ? 'badge-green' : 'badge-slate'}`}>
              <span className="badge-dot" /> {isLive ? 'Live' : lastSeen != null ? `Last seen ${formatAgo(lastSeen)}` : 'Waiting for GPS'}
            </span>
          </div>
          <h1 className="h2">Track pickup · {listing.title}</h1>
          <p className="small muted">{num1(listing.quantityKg)} kg · {listing.claimServings || '—'} portions · {listing.area || listing.address}</p>
        </div>
        <div className="row-wrap">
          {claimer?.phone && (
            <a href={`tel:${claimer.phone}`} className="btn btn-outline">
              <Icon name="phone" size={15} /> Call {claimer.name?.split(' ')[0]}
            </a>
          )}
          <button type="button" className="btn btn-primary" onClick={markCollected} disabled={busy}>
            {busy ? <span className="spinner" /> : <Icon name="check-circle" size={16} />} Mark collected
          </button>
        </div>
      </div>

      {pollError && <Notice type="warn">Live updates paused: {pollError}</Notice>}

      <div className="grid grid-sidebar">
        <MapView center={listing.location} zoom={14} markers={markers} route={trail} height={520} fitMarkers>
          <div className="map-toolbar">
            <span className="map-chip">
              <span className={`badge-dot`} style={{ color: isLive ? 'var(--brand-600)' : 'var(--slate-400)' }} />
              {isLive ? 'Volunteer is moving' : 'No fresh GPS yet'}
            </span>
            {distanceKm != null && <span className="map-chip"><Icon name="nav" size={12} /> {formatDistance(distanceKm)} away</span>}
            {tracking?.etaMinutes != null && <span className="map-chip"><Icon name="clock" size={12} /> ETA {tracking.etaMinutes} min</span>}
            <span className="map-chip"><Icon name="refresh" size={12} /> every 5 s</span>
          </div>
          {!tracking?.last && (
            <div className="map-overlay">
              <div className="row" style={{ gap: 10 }}>
                <span className="spinner" />
                <div>
                  <div className="small strong">Waiting for the volunteer's GPS</div>
                  <div className="tiny muted">Their position appears as soon as they open the Navigate screen.</div>
                </div>
              </div>
            </div>
          )}
        </MapView>

        <aside className="stack">
          <div className="card card-pad stack-sm">
            <div className="row" style={{ gap: 10 }}>
              <Avatar name={claimer?.name} tone="sky" size="lg" />
              <div className="grow" style={{ minWidth: 0 }}>
                <div className="small strong truncate">{claimer?.name || 'Volunteer'}</div>
                <div className="row-wrap" style={{ gap: 6, marginTop: 4 }}>
                  <RoleBadge role={claimer?.role} />
                  {claimer?.org && <span className="tiny subtle truncate">{claimer.org}</span>}
                </div>
              </div>
            </div>
            <div className="panel" style={{ padding: 10 }}>
              <div className="row-between">
                <span className="tiny subtle">Pickup window</span>
                <span className="small strong">{countdown(listing.claimMinutesLeft)}</span>
              </div>
              <div className="meter meter-amber" style={{ marginTop: 6 }}>
                <span style={{ width: `${Math.max(3, Math.min(100, ((listing.claimMinutesLeft || 0) / 90) * 100))}%` }} />
              </div>
              <div className="tiny subtle" style={{ marginTop: 6 }}>
                Food expires {minutesLeft(listing.minutesLeft)}
              </div>
            </div>
            <div className="grid grid-2" style={{ gap: 8 }}>
              <div className="panel" style={{ padding: 10 }}>
                <div className="tiny subtle">Distance</div>
                <div className="strong">{distanceKm != null ? formatDistance(distanceKm) : '—'}</div>
              </div>
              <div className="panel" style={{ padding: 10 }}>
                <div className="tiny subtle">GPS updates</div>
                <div className="strong">{tracking?.updates ?? 0}</div>
              </div>
              <div className="panel" style={{ padding: 10 }}>
                <div className="tiny subtle">Last seen</div>
                <div className="strong">{lastSeen != null ? (lastSeen < 5 ? 'now' : formatAgo(lastSeen)) : '—'}</div>
              </div>
              <div className="panel" style={{ padding: 10 }}>
                <div className="tiny subtle">Started</div>
                <div className="strong">{tracking?.startedAt ? timeOnly(tracking.startedAt) : '—'}</div>
              </div>
            </div>
            {!isLive && lastSeen != null && (
              <Notice type="warn">
                The volunteer's position has not updated for {formatAgo(lastSeen)}. They may have closed the
                navigation screen — call them if it is getting close to the deadline.
              </Notice>
            )}
          </div>

          <div className="card card-pad-sm stack-sm">
            <div className="row" style={{ gap: 8 }}>
              <Icon name="map" size={15} style={{ color: 'var(--teal-700)' }} />
              <span className="small strong">Open the route</span>
            </div>
            <div className="row-wrap">
              <a
                href={googleMapsUrl(listing.location, tracking?.last || undefined)}
                target="_blank"
                rel="noreferrer"
                className="btn btn-outline btn-sm"
              >
                <Icon name="external" size={13} /> Google Maps
              </a>
              <a
                href={osmUrl(listing.location, tracking?.last || undefined)}
                target="_blank"
                rel="noreferrer"
                className="btn btn-outline btn-sm"
              >
                <Icon name="map" size={13} /> OpenStreetMap
              </a>
            </div>
            <p className="tiny subtle">
              Phone numbers and live positions are visible only to you, the claimer and admins.
            </p>
          </div>

          <div className="card card-pad-sm stack-sm">
            <div className="row" style={{ gap: 8 }}>
              <Icon name="info" size={15} style={{ color: 'var(--info)' }} />
              <span className="small strong">Reminders</span>
            </div>
            <ul className="checklist">
              <li><span className="box"><Icon name="check" size={11} /></span> Keep the food covered and ready.</li>
              <li><span className="box"><Icon name="check" size={11} /></span> Ask the volunteer for their name.</li>
              <li><span className="box"><Icon name="check" size={11} /></span> Mark collected only after handover.</li>
            </ul>
            <Link to={`/app/food/${listing.id}`} className="btn btn-ghost btn-sm">Open listing details</Link>
          </div>
        </aside>
      </div>
    </div>
  );
}

function formatAgo(seconds) {
  if (seconds == null) return '—';
  if (seconds < 5) return 'just now';
  if (seconds < 60) return `${Math.round(seconds)} s ago`;
  if (seconds < 3600) return `${Math.round(seconds / 60)} min ago`;
  return `${Math.round(seconds / 3600)} h ago`;
}

function escapeHtml(str = '') {
  return String(str).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
