import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import PageHeader from '../components/PageHeader.jsx';
import { UrgencyBadge } from '../components/Badges.jsx';
import { EmptyState, ErrorState, ListSkeleton } from '../components/States.jsx';
import { needApi } from '../api/index.js';
import { dateTime, timeAgo, titleCase } from '../utils/format.js';

export default function MyNeeds() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await needApi.mine();
      setRows(res.needs || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const reported = rows.filter((n) => n.permissions?.canClose || n.reportedBy?.name);
  const assigned = rows.filter((n) => n.status === 'assigned');

  return (
    <div className="page">
      <PageHeader
        title="My need reports"
        description="Reports you created and deliveries you accepted."
        actions={<Link to="/app/report-need" className="btn btn-primary"><Icon name="camera" size={15} /> Report a need</Link>}
      />

      {error && <ErrorState message={error} onRetry={load} />}
      {loading && <ListSkeleton rows={3} />}

      {!loading && !error && rows.length === 0 && (
        <div className="card">
          <EmptyState
            icon="heart"
            title="No reports yet"
            description="Report someone who needs food and nearby volunteers will be alerted."
            action={<Link to="/app/report-need" className="btn btn-primary btn-sm">Report a need</Link>}
          />
        </div>
      )}

      {!loading && !error && rows.length > 0 && (
        <div className="stack">
          {assigned.length > 0 && (
            <section>
              <div className="section-head"><h2 className="h3">Deliveries in progress</h2><span className="badge badge-sky">{assigned.length}</span></div>
              <div className="stack-sm">
                {assigned.map((n) => (
                  <div className="list-row" key={n.id}>
                    {n.photo ? <img className="list-thumb" src={n.photo} alt="" /> : <span className="list-thumb" />}
                    <div className="grow" style={{ minWidth: 0 }}>
                      <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                        <Link to={`/app/needs/${n.id}`} className="small strong truncate link-reset">{n.title}</Link>
                        <UrgencyBadge urgency={n.urgency} />
                      </div>
                      <div className="tiny muted">{n.peopleCount} people · {n.area || 'nearby'} · accepted {timeAgo(n.assignedAt)}</div>
                    </div>
                    <Link to={`/app/needs/${n.id}`} className="btn btn-primary btn-sm">Upload proof</Link>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section>
            <div className="section-head"><h2 className="h3">All reports</h2></div>
            <div className="stack-sm">
              {reported.map((n) => (
                <div className="list-row" key={n.id}>
                  {n.photo ? <img className="list-thumb" src={n.photo} alt="" loading="lazy" /> : <span className="list-thumb" />}
                  <div className="grow" style={{ minWidth: 0 }}>
                    <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                      <Link to={`/app/needs/${n.id}`} className="small strong truncate link-reset">{n.title}</Link>
                      <span className={`badge ${n.status === 'delivered' ? 'badge-green' : n.status === 'assigned' ? 'badge-sky' : n.status === 'rejected' ? 'badge-rose' : 'badge-slate'}`}>
                        {titleCase(n.status)}
                      </span>
                      <UrgencyBadge urgency={n.urgency} />
                    </div>
                    <div className="tiny muted">
                      {n.peopleCount} people · {n.area || 'nearby'} · {n.status === 'delivered' ? `delivered ${dateTime(n.deliveredAt)}` : `reported ${timeAgo(n.createdAt)}`}
                      {n.pointsAwarded ? ` · +${n.pointsAwarded} pts` : ''}
                    </div>
                  </div>
                  <Link to={`/app/needs/${n.id}`} className="btn btn-ghost btn-sm">Open</Link>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
