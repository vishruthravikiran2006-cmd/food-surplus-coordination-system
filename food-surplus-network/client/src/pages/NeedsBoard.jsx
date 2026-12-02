import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import PageHeader from '../components/PageHeader.jsx';
import { UrgencyBadge } from '../components/Badges.jsx';
import { EmptyState, ErrorState, ListSkeleton } from '../components/States.jsx';
import { needApi } from '../api/index.js';
import { useToast } from '../context/ToastContext.jsx';
import { useLocation as useGeoLocation } from '../context/LocationContext.jsx';
import { distance, num, timeAgo } from '../utils/format.js';

const URGENCIES = [
  { value: 'all', label: 'All' },
  { value: 'urgent', label: 'Urgent' },
  { value: 'priority', label: 'Priority' },
  { value: 'normal', label: 'Normal' },
];

export default function NeedsBoard() {
  const toast = useToast();
  const navigate = useNavigate();
  const { coords, request } = useGeoLocation();
  const [urgency, setUrgency] = useState('all');
  const [status, setStatus] = useState('open');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await needApi.board({
        status,
        urgency,
        limit: 40,
        ...(coords ? { lat: coords.lat, lng: coords.lng } : {}),
      });
      setData(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [status, urgency, coords?.lat, coords?.lng]);

  useEffect(() => {
    load();
  }, [load]);

  const accept = async (need) => {
    setBusy(need.id);
    try {
      await needApi.accept(need.id);
      toast.success('Accepted. Open the report for the delivery details.');
      navigate(`/app/needs/${need.id}`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy('');
    }
  };

  const needs = data?.needs || [];

  return (
    <div className="page">
      <PageHeader
        title="Needs board"
        description="People nearby who have been reported as needing food. Urgent reports jump to the top automatically."
        actions={
          <>
            <button type="button" className="btn btn-outline" onClick={() => request().catch((e) => toast.error(e.message))}>
              <Icon name="crosshair" size={15} /> {coords ? 'Location on' : 'Sort by distance'}
            </button>
            <Link to="/app/report-need" className="btn btn-primary"><Icon name="camera" size={15} /> Report a need</Link>
          </>
        }
      />

      <div className="filter-bar" style={{ marginBottom: 'var(--s-4)' }}>
        <div className="row-wrap">
          {URGENCIES.map((u) => (
            <button key={u.value} type="button" className="pill" aria-pressed={urgency === u.value} onClick={() => setUrgency(u.value)}>
              {u.label}
            </button>
          ))}
        </div>
        <div className="grow" />
        <select className="select" style={{ width: 'auto' }} value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status">
          <option value="open">Open</option>
          <option value="assigned">Accepted</option>
          <option value="delivered">Delivered</option>
          <option value="all">All</option>
        </select>
        <span className="tiny subtle nowrap">{data ? `${num(data.total)} reports` : ''}</span>
      </div>

      {error && <ErrorState message={error} onRetry={load} />}
      {loading && <ListSkeleton rows={4} />}

      {!loading && !error && needs.length === 0 && (
        <div className="card">
          <EmptyState
            icon="heart"
            title="No open reports right now"
            description="When a citizen reports someone who needs food, it appears here with urgency scoring from our AI triage."
            action={<Link to="/app/report-need" className="btn btn-primary btn-sm">Report a need</Link>}
          />
        </div>
      )}

      {!loading && !error && needs.length > 0 && (
        <div className="grid grid-2">
          {needs.map((n) => (
            <article className="card" key={n.id} style={{ overflow: 'hidden' }}>
              <div className="row" style={{ alignItems: 'flex-start', gap: 12, padding: 14 }}>
                {n.photo ? (
                  <img src={n.photo} alt="" className="list-thumb" style={{ width: 66, height: 66, borderRadius: 12, filter: 'none' }} />
                ) : (
                  <span className="list-thumb" style={{ width: 66, height: 66, display: 'grid', placeItems: 'center' }}>
                    <Icon name="heart" size={20} />
                  </span>
                )}
                <div className="grow" style={{ minWidth: 0 }}>
                  <div className="row-wrap" style={{ gap: 6 }}>
                    <Link to={`/app/needs/${n.id}`} className="strong link-reset clamp-1">{n.title}</Link>
                    <UrgencyBadge urgency={n.urgency} />
                    {n.flagged?.is && <span className="badge badge-rose">Flagged</span>}
                  </div>
                  <p className="tiny muted clamp-2" style={{ marginTop: 3 }}>{n.description || 'No description provided.'}</p>
                  <div className="row-wrap" style={{ gap: 6, marginTop: 8 }}>
                    <span className="badge badge-slate"><Icon name="users" size={10} /> {n.peopleCount} people</span>
                    {n.area && <span className="badge badge-slate"><Icon name="pin" size={10} /> {n.area}</span>}
                    {n.distanceKm != null && <span className="badge badge-sky">{distance(n.distanceKm)}</span>}
                    <span className="tiny subtle">{timeAgo(n.createdAt)}</span>
                  </div>
                </div>
              </div>
              <div className="card-foot row" style={{ gap: 8 }}>
                {n.permissions?.canAccept ? (
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => accept(n)} disabled={busy === n.id}>
                    {busy === n.id ? <span className="spinner" /> : <Icon name="check" size={13} />} Accept & deliver
                  </button>
                ) : (
                  <Link to={`/app/needs/${n.id}`} className="btn btn-outline btn-sm">Open report</Link>
                )}
                <span className="tiny subtle grow">
                  {n.assignedTo ? `Assigned to ${n.assignedTo.name}` : 'Reported by ' + (n.reportedBy?.name || 'a citizen')}
                </span>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
