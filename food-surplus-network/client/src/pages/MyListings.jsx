import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import PageHeader from '../components/PageHeader.jsx';
import { StatusPill } from '../components/Badges.jsx';
import { EmptyState, ErrorState, ListSkeleton } from '../components/States.jsx';
import { listingApi } from '../api/index.js';
import { useToast } from '../context/ToastContext.jsx';
import { useConfirm } from '../context/ConfirmContext.jsx';
import { countdown, dateTime, kg, minutesLeft, num1 } from '../utils/format.js';
import { photoFor } from '../utils/image.js';

const FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'available', label: 'Available' },
  { value: 'claimed', label: 'Claimed' },
  { value: 'collected', label: 'Collected' },
  { value: 'expired', label: 'Expired' },
  { value: 'disposed', label: 'Disposed' },
];

export default function MyListings() {
  const [status, setStatus] = useState('all');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const toast = useToast();
  const confirm = useConfirm();
  const navigate = useNavigate();

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await listingApi.mine({ status, limit: 60 });
      setData(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [status]);

  useEffect(() => {
    load();
  }, [load]);

  const collect = async (listing) => {
    const ok = await confirm({
      title: 'Mark as collected?',
      message: `Confirm that the volunteer has taken "${listing.title}".`,
      confirmLabel: 'Mark collected',
    });
    if (!ok) return;
    setBusy(listing.id);
    try {
      await listingApi.collect(listing.id);
      toast.success('Marked collected.');
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy('');
    }
  };

  const remove = async (listing) => {
    const ok = await confirm({
      title: 'Delete listing?',
      message: `"${listing.title}" and its reservations will be removed. This cannot be undone.`,
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!ok) return;
    setBusy(listing.id);
    try {
      await listingApi.remove(listing.id);
      toast.success('Listing deleted.');
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy('');
    }
  };

  const counts = data?.counts || {};

  return (
    <div className="page">
      <PageHeader
        title="My listings"
        description="Every tray you have posted, with its live status and pickup countdown."
        actions={
          <>
            <Link to="/app/post" className="btn btn-primary"><Icon name="plus" size={15} /> Post food</Link>
            <Link to="/app/reservations" className="btn btn-outline"><Icon name="gift" size={15} /> Reservations</Link>
          </>
        }
      />

      <div className="row-wrap" style={{ marginBottom: 'var(--s-4)' }}>
        {FILTERS.map((f) => (
          <button key={f.value} type="button" className="pill" aria-pressed={status === f.value} onClick={() => setStatus(f.value)}>
            {f.label}
            {counts[f.value] ? <span className="badge badge-slate" style={{ marginLeft: 2 }}>{counts[f.value]}</span> : null}
          </button>
        ))}
      </div>

      {error && <ErrorState message={error} onRetry={load} />}
      {loading && <ListSkeleton rows={5} />}

      {!loading && !error && (data?.listings?.length ?? 0) === 0 && (
        <div className="card">
          <EmptyState
            icon="utensils"
            title={status === 'all' ? 'No listings yet' : `No ${status} listings`}
            description={
              status === 'all'
                ? 'Post your first surplus listing — volunteers within 5 km are alerted instantly.'
                : 'Try another filter, or post new surplus food.'
            }
            action={<Link to="/app/post" className="btn btn-primary btn-sm">Post surplus food</Link>}
          />
        </div>
      )}

      {!loading && !error && (data?.listings?.length ?? 0) > 0 && (
        <div className="stack-sm">
          {data.listings.map((l) => (
            <article className="card" key={l.id} style={{ padding: 14 }}>
              <div className="row" style={{ alignItems: 'flex-start', gap: 14 }}>
                <img
                  className="list-thumb"
                  style={{ width: 64, height: 64, borderRadius: 12 }}
                  src={photoFor(l)}
                  alt=""
                  loading="lazy"
                />
                <div className="grow" style={{ minWidth: 0 }}>
                  <div className="row-wrap" style={{ gap: 6 }}>
                    <Link to={`/app/food/${l.id}`} className="strong link-reset truncate">{l.title}</Link>
                    <StatusPill status={l.status} />
                    {l.lastCall && l.status === 'available' && <span className="badge badge-rose">Last call</span>}
                    {l.releasedCount > 0 && <span className="badge badge-slate">{l.releasedCount}× released</span>}
                  </div>
                  <div className="tiny muted" style={{ marginTop: 4 }}>
                    {kg(l.quantityKg)} · {l.availableServings} of {l.servings} portions left · prepared {dateTime(l.preparedAt)}
                  </div>
                  <div className="row-wrap" style={{ gap: 6, marginTop: 8 }}>
                    {l.status === 'available' && (
                      <span className="badge badge-slate"><Icon name="clock" size={10} /> {minutesLeft(l.minutesLeft)}</span>
                    )}
                    {l.status === 'claimed' && (
                      <span className="badge badge-amber"><Icon name="truck" size={10} /> {l.claimedBy?.name || 'Volunteer'} · {countdown(l.claimMinutesLeft)}</span>
                    )}
                    {l.status === 'collected' && (
                      <span className="badge badge-green"><Icon name="check" size={10} /> rescued {num1(l.rescuedKg || 0)} kg · {dateTime(l.collectedAt)}</span>
                    )}
                    {l.status === 'expired' && <span className="badge badge-rose">Locked at {dateTime(l.expiredAt)}</span>}
                    <div className={`meter meter-${l.freshness <= 12 ? 'rose' : l.freshness <= 35 ? 'amber' : 'green'}`} style={{ width: 90 }}>
                      <span style={{ width: `${Math.max(4, l.freshness)}%` }} />
                    </div>
                  </div>
                </div>
                <div className="row-wrap" style={{ flex: 'none' }}>
                  {l.permissions?.canCollect && (
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => collect(l)} disabled={busy === l.id}>
                      {busy === l.id ? <span className="spinner" /> : <Icon name="check" size={13} />} Collected
                    </button>
                  )}
                  {l.status === 'claimed' && l.permissions?.canTrack && (
                    <Link to={`/app/track/${l.id}`} className="btn btn-secondary btn-sm"><Icon name="map" size={13} /> Track</Link>
                  )}
                  {l.permissions?.canEdit && (
                    <Link to={`/app/post?edit=${l.id}`} className="btn btn-outline btn-sm"><Icon name="edit" size={13} /> Edit</Link>
                  )}
                  <Link to={`/app/food/${l.id}`} className="btn btn-ghost btn-sm">Details</Link>
                  {l.permissions?.canDelete && (
                    <button type="button" className="icon-btn" onClick={() => remove(l)} aria-label={`Delete ${l.title}`} style={{ color: 'var(--danger)' }}>
                      <Icon name="trash" size={16} />
                    </button>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {data?.pages > 1 && (
        <p className="small muted center" style={{ marginTop: 16 }}>
          Showing {data.listings.length} of {data.total} listings.
        </p>
      )}

      <div className="card card-pad" style={{ marginTop: 'var(--s-5)' }}>
        <div className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
          <span className="kpi-icon"><Icon name="recycle" size={15} /></span>
          <div className="grow" style={{ minWidth: 200 }}>
            <strong className="small">What happens if nobody claims my food?</strong>
            <p className="tiny muted">
              The scheduler widens the alert at half the safe window, sends a last call 60 minutes before expiry, and
              creates a disposal plan at the deadline. You will see it on the Unclaimed &amp; disposal page.
            </p>
          </div>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => navigate('/app/disposal')}>
            Open disposal page
          </button>
        </div>
      </div>
    </div>
  );
}
