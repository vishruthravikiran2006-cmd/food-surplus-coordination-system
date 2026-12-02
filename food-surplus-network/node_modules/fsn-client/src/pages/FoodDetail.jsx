import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import MapView from '../components/MapView.jsx';
import Modal from '../components/Modal.jsx';
import Field from '../components/Field.jsx';
import { CategoryBadge, DietBadge, MethodBadge, StatusPill, Avatar } from '../components/Badges.jsx';
import { EmptyState, ErrorState, Notice, Spinner } from '../components/States.jsx';
import { listingApi } from '../api/index.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { useConfirm } from '../context/ConfirmContext.jsx';
import { useI18n } from '../i18n/index.jsx';
import { countdown, dateTime, distance, kg, minutesLeft, num1, timeAgo, titleCase } from '../utils/format.js';
import { photoFor } from '../utils/image.js';
import { googleMapsUrl, osmUrl } from '../utils/geo.js';

const TL_ICON = {
  posted: 'plus',
  edited: 'edit',
  escalated: 'zap',
  last_call: 'clock',
  claimed: 'truck',
  released: 'refresh',
  collected: 'check-circle',
  expired: 'alert',
  disposal_planned: 'recycle',
  disposed: 'recycle',
  reserved: 'gift',
  reservation_collected: 'check',
  reservation_cancelled: 'x',
};
const TL_TONE = {
  expired: 'danger',
  last_call: 'warn',
  escalated: 'warn',
  released: 'warn',
  collected: 'info',
  claimed: 'info',
  disposal_planned: 'info',
};

export default function FoodDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const { t } = useI18n();
  const toast = useToast();
  const confirm = useConfirm();
  const navigate = useNavigate();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [reserveOpen, setReserveOpen] = useState(false);
  const [portions, setPortions] = useState(2);
  const [reserveError, setReserveError] = useState('');
  const [newCode, setNewCode] = useState(null);

  const load = useCallback(
    async ({ quiet = false } = {}) => {
      if (!quiet) setLoading(true);
      setError('');
      try {
        const res = await listingApi.get(id);
        setData(res);
        setPortions((p) => Math.min(p, Math.max(1, res.listing.availableServings || 1)));
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    },
    [id],
  );

  useEffect(() => {
    load();
  }, [load]);

  const listing = data?.listing;
  const reservations = data?.reservations || [];
  const disposal = data?.disposal;

  const act = async (kind) => {
    setBusy(kind);
    try {
      if (kind === 'claim') {
        const res = await listingApi.claim(id);
        toast.success('Claimed — opening navigation.');
        navigate(`/app/navigate/${res.listing.id}`);
      } else if (kind === 'unclaim') {
        const ok = await confirm({
          title: 'Release this claim?',
          message: 'The food becomes available to everyone again and the provider is notified.',
          confirmLabel: 'Release claim',
          danger: true,
        });
        if (!ok) return;
        await listingApi.unclaim(id);
        toast.success('Claim released. The food is available again.');
        await load({ quiet: true });
      } else if (kind === 'collect') {
        const ok = await confirm({
          title: 'Mark as collected?',
          message: 'Only do this once the volunteer has the food. Reputation points are awarded immediately.',
          confirmLabel: 'Mark collected',
        });
        if (!ok) return;
        await listingApi.collect(id);
        toast.success('Marked collected. Thanks for rescuing this food!');
        await load({ quiet: true });
      } else if (kind === 'delete') {
        const ok = await confirm({
          title: 'Delete this listing?',
          message: 'This cannot be undone. Reservations attached to it are also removed.',
          confirmLabel: 'Delete listing',
          danger: true,
        });
        if (!ok) return;
        await listingApi.remove(id);
        toast.success('Listing deleted.');
        navigate('/app/my-listings');
      }
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy('');
    }
  };

  const doReserve = async (e) => {
    e.preventDefault();
    setReserveError('');
    if (!(portions > 0)) {
      setReserveError('Choose at least one portion.');
      return;
    }
    setBusy('reserve');
    try {
      const res = await listingApi.reserve(id, portions);
      setNewCode(res.reservation.code);
      setReserveOpen(false);
      toast.success('Portions reserved — your pickup code is ready.');
      await load({ quiet: true });
    } catch (err) {
      setReserveError(err.message);
    } finally {
      setBusy('');
    }
  };

  const markers = useMemo(() => {
    if (!listing?.location) return [];
    return [
      {
        position: listing.location,
        tone: 'brand',
        label: titleCase(listing.category),
        popup: `<strong>${escapeHtml(listing.title)}</strong><br/>${escapeHtml(listing.provider?.org || listing.provider?.name || '')}<br/>${escapeHtml(listing.address || listing.area || '')}`,
      },
    ];
  }, [listing]);

  if (loading) {
    return (
      <div className="page">
        <div className="loading-row"><Spinner size="lg" /> Loading listing…</div>
      </div>
    );
  }

  if (error || !listing) {
    return (
      <div className="page">
        <ErrorState
          title="Listing not available"
          message={error || 'This listing may have been removed.'}
          onRetry={() => navigate('/app/browse')}
        />
      </div>
    );
  }

  const p = listing.permissions || {};
  const isLive = listing.status === 'available' && listing.minutesLeft > 0;

  return (
    <div className="page">
      <div className="row" style={{ marginBottom: 12, gap: 8, flexWrap: 'wrap' }}>
        <Link to="/app/browse" className="btn btn-ghost btn-sm"><Icon name="arrow-left" size={14} /> Back to food</Link>
        <StatusPill status={listing.status} />
        {listing.lastCall && isLive && <span className="badge badge-rose"><Icon name="alert" size={11} /> Last call — under an hour left</span>}
        {listing.escalated && isLive && <span className="badge badge-amber"><Icon name="zap" size={11} /> Alert widened to 20 km</span>}
      </div>

      <div className="detail-hero" style={{ marginBottom: 'var(--s-5)' }}>
        <div className="stack">
          <div className="detail-media">
            <img src={photoFor(listing)} alt={listing.title} />
          </div>
          <div className="card card-pad">
            <div className="row-wrap" style={{ marginBottom: 12, gap: 6 }}>
              <CategoryBadge category={listing.category} />
              <DietBadge diet={listing.diet} />
              <span className="badge badge-slate">{titleCase(listing.condition)}</span>
              <span className="badge badge-slate">{titleCase(listing.packaging)} packaging</span>
            </div>
            <h1 className="h2" style={{ marginBottom: 8 }}>{listing.title}</h1>
            <p className="muted" style={{ whiteSpace: 'pre-line' }}>{listing.description || 'No description added.'}</p>

            <div className="fact-list" style={{ marginTop: 'var(--s-4)' }}>
              <div className="fact"><span>Quantity</span><b>{kg(listing.quantityKg)}</b></div>
              <div className="fact"><span>Portions</span><b>{listing.availableServings} / {listing.servings}</b></div>
              <div className="fact"><span>Prepared</span><b>{timeAgo(listing.preparedAt)}</b></div>
              <div className="fact"><span>Safe until</span><b>{minutesLeft(listing.minutesLeft)}</b></div>
              <div className="fact"><span>Distance</span><b>{listing.distanceKm != null ? distance(listing.distanceKm) : '—'}</b></div>
              <div className="fact"><span>Reserved</span><b>{listing.reservedServings} portions</b></div>
            </div>

            <div style={{ marginTop: 'var(--s-5)' }}>
              <div className="row-between" style={{ marginBottom: 6 }}>
                <span className="small strong">{t('food.freshness')}</span>
                <span className="small muted">{listing.freshness}% of the safe window left</span>
              </div>
              <div className={`meter meter-${listing.freshness <= 12 ? 'rose' : listing.freshness <= 35 ? 'amber' : 'green'}`}>
                <span style={{ width: `${Math.max(3, listing.freshness)}%` }} />
              </div>
            </div>
          </div>

          <div className="card">
            <div className="card-head">
              <h2>Listing timeline</h2>
              <span className="badge badge-slate">{listing.timeline?.length || 0} events</span>
            </div>
            <div className="card-body">
              {listing.timeline?.length ? (
                <ol className="timeline">
                  {[...listing.timeline].reverse().map((e, i) => (
                    <li key={`${e.type}-${e.at}-${i}`}>
                      <span className={`tl-dot ${TL_TONE[e.type] || ''}`}>
                        <Icon name={TL_ICON[e.type] || 'info'} size={12} />
                      </span>
                      <div className="tl-body">
                        <strong>{titleCase(e.type)}</strong>
                        <p>{e.note || (e.byName ? `by ${e.byName}` : '')}</p>
                        <time>{dateTime(e.at)}{e.byName ? ` · ${e.byName}` : ''}</time>
                      </div>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="small muted">No events recorded yet.</p>
              )}
            </div>
          </div>

          {disposal && (
            <div className="card">
              <div className="card-head">
                <h2>Disposal plan</h2>
                <MethodBadge method={disposal.method} label={disposal.methodLabel} />
              </div>
              <div className="card-body stack-sm">
                <p className="small muted">{disposal.reason}</p>
                <div className="row-wrap">
                  <span className={`badge ${disposal.status === 'completed' ? 'badge-green' : disposal.status === 'overdue' ? 'badge-rose' : 'badge-amber'}`}>
                    {titleCase(disposal.status)}
                  </span>
                  <span className="badge badge-slate">{kg(disposal.estimatedKg)}</span>
                  <span className="badge badge-green">{num1(disposal.co2eAvoidedKg)} kg CO₂e avoided</span>
                </div>
                <ol className="checklist" style={{ marginTop: 8 }}>
                  {(disposal.instructions || []).map((step) => (
                    <li key={step}>
                      <span className="box"><Icon name="check" size={11} /></span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ol>
                <Link to="/app/disposal" className="btn btn-outline btn-sm">Open disposal page</Link>
              </div>
            </div>
          )}
        </div>

        <aside className="sticky-side stack">
          <div className="card card-pad stack-sm">
            <div className="row" style={{ gap: 10 }}>
              <Avatar name={listing.provider?.name} tone="amber" />
              <div style={{ minWidth: 0 }}>
                <div className="small strong truncate">{listing.provider?.org || listing.provider?.name}</div>
                <div className="tiny subtle">{titleCase(listing.provider?.type || 'kitchen')} · {listing.area || 'Bengaluru'}</div>
              </div>
            </div>

            {listing.address && (
              <div className="panel" style={{ padding: 10 }}>
                <div className="tiny subtle">Pickup address</div>
                <div className="small">{listing.address}</div>
              </div>
            )}

            {isLive && (
              <div className="row" style={{ gap: 8 }}>
                <Icon name="clock" size={15} style={{ color: 'var(--teal-700)' }} />
                <span className="small">
                  Claimable for <strong>{minutesLeft(listing.minutesLeft)}</strong>
                </span>
              </div>
            )}

            {listing.status === 'claimed' && (
              <Notice type="warn">
                Claimed by <strong>{listing.claimedBy?.name || 'a volunteer'}</strong>
                {listing.claimMinutesLeft != null && <> · pickup window {countdown(listing.claimMinutesLeft)}</>}
              </Notice>
            )}

            <div className="stack-sm">
              {p.canClaim && (
                <button type="button" className="btn btn-primary btn-lg btn-block" onClick={() => act('claim')} disabled={busy === 'claim'}>
                  {busy === 'claim' ? <span className="spinner" /> : <Icon name="truck" size={17} />} {t('food.claim')}
                </button>
              )}
              {p.canReserve && (
                <button type="button" className="btn btn-primary btn-lg btn-block" onClick={() => setReserveOpen(true)}>
                  <Icon name="gift" size={17} /> {t('food.reserve')}
                </button>
              )}
              {p.canCollect && (
                <button type="button" className="btn btn-primary btn-lg btn-block" onClick={() => act('collect')} disabled={busy === 'collect'}>
                  {busy === 'collect' ? <span className="spinner" /> : <Icon name="check-circle" size={17} />} {t('food.markCollected')}
                </button>
              )}
              {p.canTrack && listing.status === 'claimed' && (
                <Link
                  to={listing.provider?.id === user?.id ? `/app/track/${listing.id}` : `/app/navigate/${listing.id}`}
                  className="btn btn-outline btn-block"
                >
                  <Icon name="nav" size={16} /> {listing.provider?.id === user?.id ? t('food.trackPickup') : t('food.navigate')}
                </Link>
              )}
              {p.canRelease && (
                <button type="button" className="btn btn-danger-soft btn-block" onClick={() => act('unclaim')} disabled={busy === 'unclaim'}>
                  {busy === 'unclaim' ? <span className="spinner" /> : <Icon name="refresh" size={15} />} {t('food.release')}
                </button>
              )}
              {p.canEdit && (
                <Link to={`/app/post?edit=${listing.id}`} className="btn btn-outline btn-block">
                  <Icon name="edit" size={15} /> Edit listing
                </Link>
              )}
              {p.canDelete && (
                <button type="button" className="btn btn-ghost btn-block" onClick={() => act('delete')} disabled={busy === 'delete'} style={{ color: 'var(--danger)' }}>
                  <Icon name="trash" size={15} /> Delete listing
                </button>
              )}
              {p.canViewContact && listing.provider?.phone && (
                <a href={`tel:${listing.provider.phone}`} className="btn btn-secondary btn-block">
                  <Icon name="phone" size={15} /> {listing.provider.phone}
                </a>
              )}
              {!p.canClaim && !p.canReserve && !p.canCollect && user?.role === 'provider' && listing.status !== 'available' && (
                <p className="tiny subtle center">This listing is {listing.status} and cannot be claimed or reserved.</p>
              )}
            </div>
          </div>

          {listing.location && (
            <div className="card" style={{ overflow: 'hidden' }}>
              <MapView center={listing.location} zoom={15} markers={markers} height={240} />
              <div className="card-pad-sm row-wrap" style={{ gap: 8 }}>
                <a href={googleMapsUrl(listing.location)} target="_blank" rel="noreferrer" className="btn btn-outline btn-sm">
                  <Icon name="external" size={13} /> Google Maps
                </a>
                <a href={osmUrl(listing.location)} target="_blank" rel="noreferrer" className="btn btn-outline btn-sm">
                  <Icon name="map" size={13} /> OpenStreetMap
                </a>
              </div>
            </div>
          )}

          {reservations.length > 0 && (
            <div className="card">
              <div className="card-head">
                <h2>Reservations</h2>
                <span className="badge badge-slate">{reservations.length}</span>
              </div>
              <div className="card-body stack-sm">
                {reservations.slice(0, 6).map((r) => (
                  <div key={r.id} className="row" style={{ gap: 8 }}>
                    <Avatar name={r.recipientName} size="sm" tone="sky" />
                    <div className="grow" style={{ minWidth: 0 }}>
                      <div className="small strong truncate">{r.recipientName}</div>
                      <div className="tiny subtle">{r.portions} portions · {titleCase(r.status)}</div>
                    </div>
                    {r.code && <span className="badge badge-slate mono">{r.code}</span>}
                  </div>
                ))}
                <Link to="/app/reservations" className="btn btn-ghost btn-sm btn-block">Manage reservations</Link>
              </div>
            </div>
          )}
        </aside>
      </div>

      {reserveOpen && (
        <Modal
          title="Reserve portions"
          subtitle={`${listing.availableServings} of ${listing.servings} portions available`}
          onClose={() => setReserveOpen(false)}
          footer={
            <>
              <button type="button" className="btn btn-outline" onClick={() => setReserveOpen(false)}>Cancel</button>
              <button type="button" className="btn btn-primary" onClick={doReserve} disabled={busy === 'reserve'}>
                {busy === 'reserve' ? <span className="spinner" /> : <Icon name="gift" size={15} />} Reserve {portions} portion{portions > 1 ? 's' : ''}
              </button>
            </>
          }
        >
          <form onSubmit={doReserve} className="stack">
            {reserveError && <Notice type="error">{reserveError}</Notice>}
            <Field label="How many portions do you need?" required hint="Each portion is roughly 400 g of cooked food">
              <div className="row" style={{ gap: 10 }}>
                <button type="button" className="btn btn-outline btn-icon" onClick={() => setPortions((v) => Math.max(1, v - 1))} aria-label="Fewer portions">
                  <Icon name="chevron-left" size={16} />
                </button>
                <input
                  className="input center"
                  type="number"
                  min="1"
                  max={listing.availableServings}
                  value={portions}
                  onChange={(e) => setPortions(Math.max(1, Math.min(listing.availableServings, Number(e.target.value) || 1)))}
                  style={{ maxWidth: 90 }}
                />
                <button type="button" className="btn btn-outline btn-icon" onClick={() => setPortions((v) => Math.min(listing.availableServings, v + 1))} aria-label="More portions">
                  <Icon name="chevron-right" size={16} />
                </button>
                <span className="small muted">of {listing.availableServings}</span>
              </div>
            </Field>
            <Notice type="info">
              You will get a <strong>6-digit pickup code</strong>. Show it at the counter before{' '}
              {listing.expiresAt ? dateTime(listing.expiresAt) : 'the food expires'}.
            </Notice>
          </form>
        </Modal>
      )}

      {newCode && (
        <Modal
          title="Your pickup code"
          onClose={() => setNewCode(null)}
          footer={<Link to="/app/reservations" className="btn btn-primary">View my reservations</Link>}
        >
          <div className="stack center" style={{ alignItems: 'center' }}>
            <div className="empty-icon" style={{ background: 'var(--brand-50)', color: 'var(--teal-700)', width: 56, height: 56 }}>
              <Icon name="key" size={24} />
            </div>
            <p className="muted small">Show this code at {listing.provider?.org || listing.provider?.name}</p>
            <div className="code-chip" style={{ fontSize: 26 }}>{newCode}</div>
            <p className="tiny subtle">A notification with the code has been added to your account.</p>
          </div>
        </Modal>
      )}
    </div>
  );
}

function escapeHtml(str = '') {
  return String(str).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
