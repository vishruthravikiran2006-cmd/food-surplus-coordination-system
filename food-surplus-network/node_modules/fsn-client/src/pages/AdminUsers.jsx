import { useCallback, useEffect, useState } from 'react';
import Icon from '../components/Icon.jsx';
import PageHeader from '../components/PageHeader.jsx';
import { Avatar, RoleBadge } from '../components/Badges.jsx';
import { EmptyState, ErrorState, ListSkeleton } from '../components/States.jsx';
import { adminApi } from '../api/index.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { dateTime, num, timeAgo } from '../utils/format.js';

const ROLES = ['citizen', 'provider', 'recipient', 'volunteer', 'ngo', 'admin'];

export default function AdminUsers() {
  const { user: me } = useAuth();
  const toast = useToast();
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [role, setRole] = useState('all');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setQuery(search.trim()), 380);
    return () => clearTimeout(t);
  }, [search]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await adminApi.users({ search: query, role, limit: 50 });
      setData(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [query, role]);

  useEffect(() => {
    load();
  }, [load]);

  const update = async (u, payload) => {
    setBusy(u.id);
    try {
      await adminApi.updateUser(u.id, payload);
      toast.success('User updated.');
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy('');
    }
  };

  const rows = data?.users || [];

  return (
    <div className="page">
      <PageHeader
        title="Users"
        description="Search, change roles and deactivate accounts. Admin actions are logged on the server."
        backTo="/app/admin"
        backLabel="Admin console"
      />

      <div className="filter-bar" style={{ marginBottom: 'var(--s-4)' }}>
        <div className="grow" style={{ position: 'relative' }}>
          <Icon name="search" size={15} style={{ position: 'absolute', left: 11, top: 13, color: 'var(--slate-400)' }} />
          <input
            className="input"
            style={{ paddingLeft: 34 }}
            placeholder="Search by name, email or organisation"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search users"
          />
        </div>
        <select className="select" style={{ width: 'auto' }} value={role} onChange={(e) => setRole(e.target.value)} aria-label="Filter by role">
          <option value="all">All roles</option>
          {ROLES.map((r) => <option key={r} value={r}>{r.charAt(0).toUpperCase() + r.slice(1)}</option>)}
        </select>
        <span className="tiny subtle nowrap">{data ? `${num(data.total)} users` : ''}</span>
      </div>

      {error && <ErrorState message={error} onRetry={load} />}
      {loading && <ListSkeleton rows={5} />}

      {!loading && !error && rows.length === 0 && (
        <div className="card"><EmptyState icon="users" title="No users match" description="Try a different search or role filter." /></div>
      )}

      {!loading && !error && rows.length > 0 && (
        <div className="card">
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>User</th>
                  <th>Role</th>
                  <th className="num">Points</th>
                  <th>Joined</th>
                  <th>Status</th>
                  <th className="right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((u) => (
                  <tr key={u.id}>
                    <td>
                      <div className="row" style={{ gap: 8 }}>
                        <Avatar name={u.name} size="sm" tone="teal" />
                        <div style={{ minWidth: 0 }}>
                          <div className="small strong truncate">{u.name}{u.id === me?.id ? ' (you)' : ''}</div>
                          <div className="tiny subtle truncate">{u.email}{u.organization ? ` · ${u.organization}` : ''}</div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <select
                        className="select input-sm"
                        style={{ width: 'auto' }}
                        value={u.role}
                        disabled={busy === u.id || u.id === me?.id}
                        onChange={(e) => update(u, { role: e.target.value })}
                        aria-label={`Role for ${u.name}`}
                      >
                        {ROLES.map((r) => <option key={r} value={r}>{r.charAt(0).toUpperCase() + r.slice(1)}</option>)}
                      </select>
                    </td>
                    <td className="num">{num(u.reputation)}</td>
                    <td className="small nowrap">{new Date(u.createdAt).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })}</td>
                    <td>
                      <span className={`badge ${u.isActive ? 'badge-green' : 'badge-rose'}`}>{u.isActive ? 'Active' : 'Disabled'}</span>
                    </td>
                    <td className="right">
                      <button
                        type="button"
                        className={`btn btn-sm ${u.isActive ? 'btn-danger-soft' : 'btn-secondary'}`}
                        disabled={busy === u.id || u.id === me?.id}
                        onClick={() => update(u, { isActive: !u.isActive })}
                      >
                        {u.isActive ? 'Deactivate' : 'Reactivate'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
