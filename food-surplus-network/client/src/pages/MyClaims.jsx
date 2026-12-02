import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import PageHeader from '../components/PageHeader.jsx';
import { StatusPill } from '../components/Badges.jsx';
import { EmptyState, ErrorState, ListSkeleton } from '../components/States.jsx';
import { listingApi } from '../api/index.js';
import { useToast } from '../context/ToastContext.jsx';
import { useConfirm } from '../context/ConfirmContext.jsx';
import { countdown, dateTime, kg, num1 } from '../utils/format.js';
import { photoFor } from '../utils/image.js';

/**
 * "My pickups" for volunteers and NGOs.
 *
 * The API does not expose a dedicated claims endpoint, so the client requests
 * listings across statuses and filters to the ones this user claimed. The
 * server always decides what the user may see.
 */
export default function MyClaims() {
  const toast = useToast();
  const confirm = useConfirm();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      // Claims are private: the server returns the pickups this volunteer/NGO
      // (or an admin viewing everything) is carrying right now.
      const [active, collected] = await Promise.all([
        listingApi.claims({ status: 'active' }),
        listingApi.claims({ status: 'collected' }),
      ]);
      const map = new Map();
      for (const l of [...(active.listings || []), ...(collected.listings || [])]) {
        if (l.claimed) map.set(l.id, l);
      }
      setRows([...map.values()].sort((a, b) => new Date(b.claimedAt) - new Date(a.claimedAt)));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const release = async (l) => {
    const ok = await confirm({
      title: 'Release this claim?',
      message: 'The food becomes available to other volunteers and the provider is notified.',
      confirmLabel: 'Release claim',
      danger: true,
    });
    if (!ok) return;
    setBusy(l.id);
    try {
      await listingApi.unclaim(l.id);
      toast.success('Claim released.');
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy('');
    }
  };

  const active = rows.filter((r) => r.status === 'claimed');
  const done = rows.filter((r) => r.status !== 'claimed');

  return (
    <div className="page">
      <PageHeader
        title="My pickups"
        description="Claims you have taken. Navigate to the pickup, then the provider marks it collected."
        actions={<Link to="/app/browse" className="btn btn-primary"><Icon name="food" size={15} /> Find food</Link>}
      />

      {error && <ErrorState message={error} onRetry={load} />}
      {loading && <ListSkeleton rows={3} />}

      {!loading && !error && rows.length === 0 && (
        <div className="card">
          <EmptyState
            icon="truck"
            title="No pickups yet"
            description="Claim food from the browse page and it will show up here with a live route."
            action={<Link to="/app/browse" className="btn btn-primary btn-sm">Browse nearby food</Link>}
          />
        </div>
      )}

      {!loading && !error && active.length > 0 && (
        <section style={{ marginBottom: 'var(--s-5)' }}>
          <div className="section-head">
            <h2 className="h3">Active claims</h2>
            <span className="badge badge-amber">{active.length}</span>
          </div>
          <div className="grid grid-2">
            {active.map((l) => (
              <article className="card card-pad" key={l.id}>
                <div className="row" style={{ alignItems: 'flex-start', gap: 12 }}>
                  <img className="list-thumb" src={photoFor(l)} alt="" style={{ width: 56, height: 56 }} />
                  <div className="grow" style={{ minWidth: 0 }}>
                    <Link to={`/app/food/${l.id}`} className="strong link-reset clamp-1">{l.title}</Link>
                    <div className="tiny muted clamp-1">{l.provider?.org || l.provider?.name} · {l.area}</div>
                    <div className="row-wrap" style={{ gap: 5, marginTop: 6 }}>
                      <span className="badge badge-amber"><Icon name="clock" size={10} /> {countdown(l.claimMinutesLeft)}</span>
                      <span className="badge badge-slate">{num1(l.quantityKg)} kg</span>
                      {l.distanceKm != null && <span className="badge badge-slate">{num1(l.distanceKm)} km</span>}
                    </div>
                  </div>
                </div>
                <div className="meter meter-amber" style={{ margin: '10px 0' }}>
                  <span style={{ width: `${Math.max(3, Math.min(100, ((l.claimMinutesLeft || 0) / 90) * 100))}%` }} />
                </div>
                <div className="row" style={{ gap: 8 }}>
                  <Link to={`/app/navigate/${l.id}`} className="btn btn-primary btn-sm grow">
                    <Icon name="nav" size={14} /> Navigate
                  </Link>
                  {l.provider?.phone && (
                    <a href={`tel:${l.provider.phone}`} className="btn btn-outline btn-sm"><Icon name="phone" size={14} /></a>
                  )}
                  <button type="button" className="btn btn-danger-soft btn-sm" onClick={() => release(l)} disabled={busy === l.id}>
                    {busy === l.id ? <span className="spinner" /> : 'Release'}
                  </button>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {!loading && !error && done.length > 0 && (
        <section>
          <div className="section-head"><h2 className="h3">History</h2></div>
          <div className="stack-sm">
            {done.map((l) => (
              <div className="list-row" key={l.id}>
                <img className="list-thumb" src={photoFor(l)} alt="" loading="lazy" />
                <div className="grow" style={{ minWidth: 0 }}>
                  <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                    <Link to={`/app/food/${l.id}`} className="small strong truncate link-reset">{l.title}</Link>
                    <StatusPill status={l.status} />
                  </div>
                  <div className="tiny muted">
                    {l.provider?.org || l.provider?.name} · {l.status === 'collected' ? `collected ${dateTime(l.collectedAt)}` : `${l.status} ${dateTime(l.expiredAt || l.claimedAt)}`}
                  </div>
                </div>
                <span className="small muted nowrap">{l.status === 'collected' ? kg(l.rescuedKg || l.quantityKg) : '—'}</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
