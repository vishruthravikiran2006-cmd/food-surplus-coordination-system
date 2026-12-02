import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import PageHeader from '../components/PageHeader.jsx';
import Modal from '../components/Modal.jsx';
import Field from '../components/Field.jsx';
import { Avatar, RoleBadge, UrgencyBadge } from '../components/Badges.jsx';
import { EmptyState, ErrorState, ListSkeleton, Notice } from '../components/States.jsx';
import { adminApi } from '../api/index.js';
import { useToast } from '../context/ToastContext.jsx';
import { authApi } from '../api/index.js';
import { dateTime, num, timeAgo, titleCase } from '../utils/format.js';

const ROLE_TABS = ['all', 'citizen', 'provider', 'recipient', 'volunteer', 'ngo', 'admin'];

export default function Admin() {
  const toast = useToast();
  const [overview, setOverview] = useState(null);
  const [flagged, setFlagged] = useState([]);
  const [leaderboard, setLeaderboard] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [review, setReview] = useState(null);
  const [action, setAction] = useState('approved');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const results = await Promise.allSettled([
      adminApi.overview(),
      adminApi.flaggedNeeds(),
      authApi.leaderboard({ limit: 5 }),
    ]);
    const [ov, fl, lb] = results;
    if (ov.status === 'fulfilled') setOverview(ov.value);
    else setError(ov.reason?.message || 'Admin overview failed to load.');
    if (fl.status === 'fulfilled') setFlagged(fl.value.needs || []);
    if (lb.status === 'fulfilled') setLeaderboard(lb.value.leaderboard || []);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const submitReview = async () => {
    if (!review) return;
    setBusy(review.id);
    try {
      await adminApi.reviewNeed(review.id, action, note);
      toast.success(action === 'approved' ? 'Report verified.' : 'Report rejected and closed.');
      setReview(null);
      setNote('');
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy('');
    }
  };

  const users = overview?.users?.byRole || {};
  const listings = overview?.listings || { byStatus: {} };
  const needs = overview?.needs || {};

  return (
    <div className="page">
      <PageHeader
        title="Admin console"
        description="Platform health, moderation queue and user management. Everything here is read-only unless you act."
        actions={
          <>
            <Link to="/app/admin/users" className="btn btn-outline"><Icon name="users" size={15} /> Manage users</Link>
            <button type="button" className="btn btn-ghost" onClick={load} disabled={loading}><Icon name="refresh" size={15} /> Refresh</button>
          </>
        }
      />

      {error && <ErrorState message={error} onRetry={load} />}
      {loading && !overview && <ListSkeleton rows={4} />}

      {overview && (
        <>
          <div className="kpi-grid" style={{ marginBottom: 'var(--s-5)' }}>
            {[
              ['Users', overview.users.total, 'user', ''],
              ['Listings', listings.total, 'utensils', 'sky'],
              ['Live now', listings.byStatus?.available || 0, 'food', ''],
              ['Needs open', (needs.byStatus?.open || 0) + (needs.byStatus?.assigned || 0), 'heart', 'rose'],
              ['Flagged', needs.flaggedOpen || 0, 'flag', 'rose'],
              ['Overdue disposals', overview.disposals?.overdue || 0, 'recycle', 'amber'],
              ['Open feeding tasks', overview.tasks?.open || 0, 'paw', 'violet'],
              ['Collected all-time', listings.byStatus?.collected || 0, 'check-circle', ''],
            ].map(([label, value, icon, tone]) => (
              <div className="kpi" key={label}>
                <div className="kpi-top">
                  <span className="kpi-label">{label}</span>
                  <span className={`kpi-icon ${tone}`}><Icon name={icon} size={14} /></span>
                </div>
                <div className="kpi-value">{num(value)}</div>
              </div>
            ))}
          </div>

          <div className="grid grid-sidebar">
            <div className="stack">
              <div className="card">
                <div className="card-head">
                  <div>
                    <h2>Moderation queue</h2>
                    <p className="tiny muted">Reports flagged by citizens or auto-flagged by AI triage.</p>
                  </div>
                  <span className="badge badge-rose">{flagged.filter((f) => f.flagged?.is).length}</span>
                </div>
                <div className="card-body stack-sm">
                  {flagged.length === 0 && <EmptyState compact icon="check-circle" title="Nothing flagged" description="Every need report looks genuine." />}
                  {flagged.slice(0, 8).map((f) => (
                    <div className="panel" key={f.id} style={{ padding: 12 }}>
                      <div className="row" style={{ alignItems: 'flex-start', gap: 10 }}>
                        {f.photo ? <img className="list-thumb" src={f.photo} alt="" style={{ width: 48, height: 48 }} /> : <span className="list-thumb" style={{ width: 48, height: 48 }} />}
                        <div className="grow" style={{ minWidth: 0 }}>
                          <div className="row-wrap" style={{ gap: 6 }}>
                            <strong className="small clamp-1">{f.title}</strong>
                            <UrgencyBadge urgency={f.urgency} />
                            <span className="badge badge-slate">{titleCase(f.status)}</span>
                          </div>
                          <p className="tiny muted clamp-1">{f.flagged?.reason || 'Auto-flagged for review'}</p>
                          <p className="tiny subtle">
                            {f.peopleCount} people · {f.area || 'nearby'} · reported {timeAgo(f.createdAt)}
                            {f.genuineness != null ? ` · genuineness ${Math.round(f.genuineness * 100)}%` : ''}
                          </p>
                        </div>
                        <div className="row" style={{ gap: 6, flex: 'none' }}>
                          <Link to={`/app/needs/${f.id}`} className="btn btn-ghost btn-sm">Open</Link>
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            onClick={() => { setReview(f); setAction('approved'); setNote(''); }}
                          >
                            Review
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid grid-2">
                <div className="card">
                  <div className="card-head"><h2>Recent listings</h2></div>
                  <div className="card-body stack-sm">
                    {(overview.recentListings || []).map((l) => (
                      <Link key={l.id} to={`/app/food/${l.id}`} className="list-row link-reset" style={{ padding: 10 }}>
                        <span className="grow" style={{ minWidth: 0 }}>
                          <span className="small strong clamp-1">{l.title}</span>
                          <span className="tiny muted">{l.providerName} · {l.area} · {timeAgo(l.createdAt)}</span>
                        </span>
                        <span className={`status-pill status-${l.status}`}>{titleCase(l.status)}</span>
                      </Link>
                    ))}
                  </div>
                </div>
                <div className="card">
                  <div className="card-head"><h2>Recent needs</h2></div>
                  <div className="card-body stack-sm">
                    {(overview.recentNeeds || []).map((n) => (
                      <Link key={n.id} to={`/app/needs/${n.id}`} className="list-row link-reset" style={{ padding: 10 }}>
                        <span className="grow" style={{ minWidth: 0 }}>
                          <span className="small strong clamp-1">{n.title}</span>
                          <span className="tiny muted">{n.reporterName} · {n.area} · {timeAgo(n.createdAt)}</span>
                        </span>
                        {n.flagged ? <span className="badge badge-rose">flagged</span> : <UrgencyBadge urgency={n.urgency} />}
                      </Link>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <aside className="stack">
              <div className="card">
                <div className="card-head"><h2>Users by role</h2></div>
                <div className="card-body stack-sm">
                  {Object.entries(users).map(([role, count]) => (
                    <div className="row" key={role}>
                      <RoleBadge role={role} />
                      <span className="grow" />
                      <span className="small strong">{num(count)}</span>
                    </div>
                  ))}
                  <Link to="/app/admin/users" className="btn btn-outline btn-sm btn-block">Manage users</Link>
                </div>
              </div>

              <div className="card">
                <div className="card-head"><h2>Newest accounts</h2></div>
                <div className="card-body stack-sm">
                  {(overview.recentUsers || []).map((u) => (
                    <div className="row" key={u.id} style={{ gap: 10 }}>
                      <Avatar name={u.name} size="sm" tone="teal" />
                      <div className="grow" style={{ minWidth: 0 }}>
                        <div className="small strong truncate">{u.name}</div>
                        <div className="tiny subtle truncate">{u.email}</div>
                      </div>
                      <RoleBadge role={u.role} />
                    </div>
                  ))}
                </div>
              </div>

              <div className="card">
                <div className="card-head"><h2>Top rescuers</h2></div>
                <div className="card-body stack-sm">
                  {leaderboard.map((p) => (
                    <div className="row" key={p.id} style={{ gap: 8 }}>
                      <span className="badge badge-slate">{p.rank}</span>
                      <span className="small strong grow truncate">{p.name}</span>
                      <span className="small">{num(p.reputation)}</span>
                    </div>
                  ))}
                </div>
              </div>
            </aside>
          </div>
        </>
      )}

      {review && (
        <Modal
          title="Review need report"
          subtitle={review.title}
          onClose={() => setReview(null)}
          footer={
            <>
              <button type="button" className="btn btn-outline" onClick={() => setReview(null)}>Cancel</button>
              <button type="button" className={`btn ${action === 'approved' ? 'btn-primary' : 'btn-danger'}`} onClick={submitReview} disabled={busy === review.id}>
                {busy === review.id ? <span className="spinner" /> : <Icon name={action === 'approved' ? 'check' : 'x'} size={15} />}
                {action === 'approved' ? 'Approve report' : 'Reject report'}
              </button>
            </>
          }
        >
          <div className="stack">
            {review.photo && <img src={review.photo} alt="" style={{ width: '100%', maxHeight: 220, objectFit: 'cover', borderRadius: 12 }} />}
            <div className="panel">
              <div className="row-wrap" style={{ gap: 6, marginBottom: 6 }}>
                <UrgencyBadge urgency={review.urgency} />
                <span className="badge badge-slate">{review.peopleCount} people</span>
                <span className="badge badge-slate">{review.area || 'nearby'}</span>
                {review.flagged?.is && <span className="badge badge-rose">flagged by {review.flagged.byName || 'system'}</span>}
              </div>
              <p className="small">{review.description}</p>
              {review.urgencyReason && <p className="tiny subtle" style={{ marginTop: 6 }}>AI: {review.urgencyReason}</p>}
            </div>
            <div className="segmented" role="group" aria-label="Decision">
              <button type="button" aria-pressed={action === 'approved'} onClick={() => setAction('approved')}>Approve</button>
              <button type="button" aria-pressed={action === 'rejected'} onClick={() => setAction('rejected')}>Reject</button>
            </div>
            <Field label="Note to the reporter" hint="Optional — shown in their notification">
              <textarea className="textarea" value={note} onChange={(e) => setNote(e.target.value.slice(0, 400))} placeholder="Verified with the local volunteer coordinator." />
            </Field>
            <Notice type="warn">
              Rejecting closes the report and tells the reporter. Volunteers who already accepted will be notified too.
            </Notice>
          </div>
        </Modal>
      )}
    </div>
  );
}
