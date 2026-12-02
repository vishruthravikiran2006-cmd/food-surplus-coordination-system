import { useCallback, useEffect, useMemo, useState } from 'react';
import Icon from '../components/Icon.jsx';
import PageHeader from '../components/PageHeader.jsx';
import { Avatar, RoleBadge } from '../components/Badges.jsx';
import { EmptyState, ErrorState, ListSkeleton } from '../components/States.jsx';
import { authApi } from '../api/index.js';
import { useAuth } from '../context/AuthContext.jsx';
import { num } from '../utils/format.js';

const ROLE_FILTERS = [
  { value: 'all', label: 'Everyone' },
  { value: 'volunteer', label: 'Volunteers' },
  { value: 'ngo', label: 'NGOs' },
  { value: 'provider', label: 'Providers' },
  { value: 'recipient', label: 'Recipients' },
];

export default function Leaderboard() {
  const { user } = useAuth();
  const [role, setRole] = useState('all');
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await authApi.leaderboard({ role, limit: 30 });
      setRows(res.leaderboard || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [role]);

  useEffect(() => {
    load();
  }, [load]);

  const podium = useMemo(() => rows.slice(0, 3), [rows]);
  const rest = useMemo(() => rows.slice(3), [rows]);
  const myRank = useMemo(() => rows.find((r) => r.id === user?.id), [rows, user?.id]);

  return (
    <div className="page">
      <PageHeader
        title="Leaderboard"
        description="Reputation points come from rescuing food, delivering reported needs and completing animal-feeding tasks."
        actions={<span className="badge badge-green"><Icon name="award" size={12} /> You have {num(user?.reputation ?? 0)} points</span>}
      />

      <div className="row-wrap" style={{ marginBottom: 'var(--s-4)' }}>
        {ROLE_FILTERS.map((f) => (
          <button key={f.value} type="button" className="pill" aria-pressed={role === f.value} onClick={() => setRole(f.value)}>
            {f.label}
          </button>
        ))}
      </div>

      {error && <ErrorState message={error} onRetry={load} />}
      {loading && <ListSkeleton rows={5} />}

      {!loading && !error && rows.length === 0 && (
        <div className="card"><EmptyState icon="award" title="No points yet" description="Complete a pickup or deliver a reported need to appear here." /></div>
      )}

      {!loading && !error && rows.length > 0 && (
        <>
          <div className="grid grid-3" style={{ marginBottom: 'var(--s-5)' }}>
            {podium.map((p, i) => (
              <div
                className="card card-pad"
                key={p.id}
                style={{
                  textAlign: 'center',
                  borderColor: i === 0 ? 'var(--brand-300)' : undefined,
                  background: i === 0 ? 'linear-gradient(180deg, var(--brand-50), #fff)' : undefined,
                }}
              >
                <div style={{ display: 'grid', placeItems: 'center', gap: 8 }}>
                  <span className="badge badge-amber" style={{ fontSize: 12 }}>#{p.rank}</span>
                  <Avatar name={p.name} size="lg" tone={i === 0 ? 'amber' : i === 1 ? 'teal' : 'sky'} />
                  <div>
                    <div className="strong">{p.name}</div>
                    <div className="tiny subtle">{p.organization || 'Individual'}</div>
                  </div>
                  <RoleBadge role={p.role} />
                  <div className="strong" style={{ fontSize: 22 }}>{num(p.reputation)} <span className="tiny subtle">pts</span></div>
                  <div className="row" style={{ gap: 10, justifyContent: 'center' }}>
                    <span className="tiny muted"><Icon name="truck" size={11} /> {p.pickups ?? 0} pickups</span>
                    <span className="tiny muted"><Icon name="heart" size={11} /> {p.deliveries ?? 0} deliveries</span>
                    <span className="tiny muted"><Icon name="paw" size={11} /> {p.feedings ?? 0} feeds</span>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="card">
            <div className="card-head">
              <h2>Full ranking</h2>
              {myRank && <span className="badge badge-green">You are #{myRank.rank}</span>}
            </div>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th style={{ width: 64 }}>Rank</th>
                    <th>Person</th>
                    <th>Role</th>
                    <th className="num">Pickups</th>
                    <th className="num">Deliveries</th>
                    <th className="num">Feeds</th>
                    <th className="num">Points</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((p) => (
                    <tr key={p.id} style={p.id === user?.id ? { background: 'var(--brand-50)' } : undefined}>
                      <td><span className="badge badge-slate">{p.rank}</span></td>
                      <td>
                        <div className="row" style={{ gap: 8 }}>
                          <Avatar name={p.name} size="sm" tone="teal" />
                          <div style={{ minWidth: 0 }}>
                            <div className="small strong truncate">{p.name}</div>
                            <div className="tiny subtle truncate">{p.organization || p.area || '—'}</div>
                          </div>
                        </div>
                      </td>
                      <td><RoleBadge role={p.role} /></td>
                      <td className="num">{p.pickups ?? 0}</td>
                      <td className="num">{p.deliveries ?? 0}</td>
                      <td className="num">{p.feedings ?? 0}</td>
                      <td className="num strong">{num(p.reputation)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
