import { useCallback, useEffect, useState } from 'react';
import Icon from '../components/Icon.jsx';
import PageHeader from '../components/PageHeader.jsx';
import Modal from '../components/Modal.jsx';
import Field from '../components/Field.jsx';
import { Avatar, StatusPill } from '../components/Badges.jsx';
import { EmptyState, ErrorState, ListSkeleton, Notice } from '../components/States.jsx';
import { communityApi } from '../api/index.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { distance, kg, num1, timeAgo, titleCase } from '../utils/format.js';

export default function Community() {
  const { user } = useAuth();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [tab, setTab] = useState('feeding');
  const [partnerOpen, setPartnerOpen] = useState(false);
  const [form, setForm] = useState({ name: '', focusArea: '', capacityKgPerDay: 50, contactPhone: '', contactEmail: '', description: '', coverageAreas: '' });
  const [formError, setFormError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await communityApi.overview({ status: 'all' });
      setData(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const acceptTask = async (task) => {
    setBusy(task.id);
    try {
      await communityApi.acceptTask(task.id);
      toast.success('Feeding task accepted. Thank you!');
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy('');
    }
  };

  const completeTask = async (task) => {
    setBusy(task.id);
    try {
      await communityApi.completeTask(task.id);
      toast.success('Feeding task completed. Points added and the disposal record closed.');
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy('');
    }
  };

  const reviewPartnership = async (p, status) => {
    setBusy(p.id);
    try {
      await communityApi.reviewPartnership(p.id, status);
      toast.success(`Partnership ${status}.`);
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy('');
    }
  };

  const submitPartnership = async (e) => {
    e.preventDefault();
    setFormError('');
    if (form.name.trim().length < 3) {
      setFormError('Enter your organisation name.');
      return;
    }
    setBusy('partner');
    try {
      await communityApi.requestPartnership({
        name: form.name.trim(),
        focusArea: form.focusArea.trim(),
        capacityKgPerDay: Number(form.capacityKgPerDay) || 0,
        contactPhone: form.contactPhone.trim(),
        contactEmail: form.contactEmail.trim(),
        description: form.description.trim(),
        coverageAreas: form.coverageAreas.split(',').map((s) => s.trim()).filter(Boolean),
      });
      setPartnerOpen(false);
      toast.success('Partnership submitted for admin review.');
      await load();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setBusy('');
    }
  };

  const tasks = data?.tasks || [];
  const partnerships = data?.partnerships || [];
  const summary = data?.summary || {};
  const isVolunteerLike = ['volunteer', 'ngo', 'admin'].includes(user?.role);
  const myPartnership = partnerships.find((p) => p.ngoId === user?.id);

  return (
    <div className="page">
      <PageHeader
        title="Community hub"
        description="Animal-feeding tasks created automatically by the disposal hierarchy, and verified NGO partnerships."
        actions={
          user?.role === 'ngo' && (
            <button type="button" className="btn btn-primary" onClick={() => setPartnerOpen(true)}>
              <Icon name="user-plus" size={15} /> {myPartnership ? 'Update partnership' : 'Apply for partnership'}
            </button>
          )
        }
      />

      <div className="stat-pills" style={{ marginBottom: 'var(--s-4)' }}>
        <div className="stat-pill"><b>{num1(summary.open || 0)}</b><span>open feeding tasks</span></div>
        <div className="stat-pill"><b>{num1(summary.assigned || 0)}</b><span>in progress</span></div>
        <div className="stat-pill"><b>{num1(summary.completed || 0)}</b><span>completed</span></div>
        <div className="stat-pill"><b>{num1(summary.kgFed || 0)}</b><span>kg fed to animals</span></div>
        <div className="stat-pill"><b>{num1(summary.partners?.approved || 0)}</b><span>verified partners</span></div>
      </div>

      <div className="tabs" role="tablist" aria-label="Community sections" style={{ marginBottom: 'var(--s-4)' }}>
        <button type="button" role="tab" aria-selected={tab === 'feeding'} className="tab" onClick={() => setTab('feeding')}>
          Animal feeding ({tasks.length})
        </button>
        <button type="button" role="tab" aria-selected={tab === 'partners'} className="tab" onClick={() => setTab('partners')}>
          NGO partnerships ({partnerships.length})
        </button>
      </div>

      {error && <ErrorState message={error} onRetry={load} />}
      {loading && <ListSkeleton rows={4} />}

      {!loading && !error && tab === 'feeding' && (
        <>
          {tasks.length === 0 ? (
            <div className="card">
              <EmptyState
                icon="paw"
                title="No feeding tasks right now"
                description="When good-condition cooked food expires unclaimed, a feeding task is created automatically for nearby volunteers."
              />
            </div>
          ) : (
            <div className="grid grid-2">
              {tasks.map((task) => (
                <article className="card card-pad stack-sm" key={task.id}>
                  <div className="row" style={{ alignItems: 'flex-start', gap: 10 }}>
                    <span className="kpi-icon" style={{ flex: 'none' }}><Icon name="paw" size={15} /></span>
                    <div className="grow" style={{ minWidth: 0 }}>
                      <div className="row-wrap" style={{ gap: 6 }}>
                        <strong className="small clamp-1">{task.title}</strong>
                        <StatusPill status={task.status} />
                      </div>
                      <p className="tiny muted clamp-2" style={{ marginTop: 3 }}>{task.description}</p>
                    </div>
                  </div>
                  <div className="row-wrap" style={{ gap: 6 }}>
                    <span className="badge badge-slate"><Icon name="scale" size={10} /> {kg(task.estimatedKg)}</span>
                    {task.area && <span className="badge badge-slate"><Icon name="pin" size={10} /> {task.area}</span>}
                    {task.distanceKm != null && <span className="badge badge-sky">{distance(task.distanceKm)}</span>}
                    <span className="tiny subtle">{timeAgo(task.createdAt)}</span>
                  </div>
                  {task.assignedTo && (
                    <div className="row" style={{ gap: 8 }}>
                      <Avatar name={task.assignedTo.name} size="sm" tone="teal" />
                      <span className="tiny muted grow">{task.assignedTo.name} is handling this</span>
                    </div>
                  )}
                  <div className="row" style={{ gap: 8, marginTop: 'auto' }}>
                    {task.canAccept && (
                      <button type="button" className="btn btn-primary btn-sm grow" onClick={() => acceptTask(task)} disabled={busy === task.id}>
                        {busy === task.id ? <span className="spinner" /> : <Icon name="check" size={13} />} Accept task
                      </button>
                    )}
                    {task.canComplete && (
                      <button type="button" className="btn btn-primary btn-sm grow" onClick={() => completeTask(task)} disabled={busy === task.id}>
                        {busy === task.id ? <span className="spinner" /> : <Icon name="check-circle" size={13} />} Mark fed
                      </button>
                    )}
                    {task.listingId && (
                      <a href={`/app/food/${task.listingId}`} className="btn btn-outline btn-sm">Listing</a>
                    )}
                    {!task.canAccept && !task.canComplete && (
                      <span className="tiny subtle">
                        {task.status === 'completed' ? `Completed ${timeAgo(task.completedAt)} · +${task.pointsAwarded || 15} pts` : 'Only volunteers and NGOs can take this task.'}
                      </span>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}

      {!loading && !error && tab === 'partners' && (
        <>
          {partnerships.length === 0 ? (
            <div className="card">
              <EmptyState
                icon="heart"
                title="No partnerships yet"
                description="NGOs can apply for a verified partnership to be prioritised for bulk rescues."
                action={user?.role === 'ngo' && (
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => setPartnerOpen(true)}>Apply now</button>
                )}
              />
            </div>
          ) : (
            <div className="grid grid-2">
              {partnerships.map((p) => (
                <article className="card card-pad stack-sm" key={p.id}>
                  <div className="row" style={{ alignItems: 'flex-start', gap: 10 }}>
                    <Avatar name={p.name} tone="teal" />
                    <div className="grow" style={{ minWidth: 0 }}>
                      <div className="row-wrap" style={{ gap: 6 }}>
                        <strong className="small clamp-1">{p.name}</strong>
                        <StatusPill status={p.status} />
                        {p.verified && <span className="badge badge-green"><Icon name="shield" size={10} /> verified</span>}
                      </div>
                      <p className="tiny muted clamp-2" style={{ marginTop: 3 }}>{p.focusArea || p.description || 'No description provided.'}</p>
                    </div>
                  </div>
                  <div className="row-wrap" style={{ gap: 6 }}>
                    {p.capacityKgPerDay > 0 && <span className="badge badge-slate">{num1(p.capacityKgPerDay)} kg/day capacity</span>}
                    {(p.coverageAreas || []).slice(0, 3).map((a) => <span className="badge badge-slate" key={a}>{a}</span>)}
                  </div>
                  {p.contactPhone && (
                    <a href={`tel:${p.contactPhone}`} className="btn btn-ghost btn-sm" style={{ alignSelf: 'flex-start' }}>
                      <Icon name="phone" size={13} /> {p.contactPhone}
                    </a>
                  )}
                  {user?.role === 'admin' && p.status === 'pending' && (
                    <div className="row" style={{ gap: 8 }}>
                      <button type="button" className="btn btn-primary btn-sm grow" onClick={() => reviewPartnership(p, 'approved')} disabled={busy === p.id}>
                        <Icon name="check" size={13} /> Approve
                      </button>
                      <button type="button" className="btn btn-danger-soft btn-sm grow" onClick={() => reviewPartnership(p, 'rejected')} disabled={busy === p.id}>
                        <Icon name="x" size={13} /> Reject
                      </button>
                    </div>
                  )}
                  <span className="tiny subtle">
                    {p.status === 'approved' ? `Verified ${timeAgo(p.verifiedAt)}` : `Submitted ${timeAgo(p.createdAt)}`}
                  </span>
                </article>
              ))}
            </div>
          )}
        </>
      )}

      {partnerOpen && (
        <Modal
          title={myPartnership ? 'Update partnership' : 'Apply for an NGO partnership'}
          subtitle="Admins verify partnerships so providers know who is coming."
          onClose={() => setPartnerOpen(false)}
          footer={
            <>
              <button type="button" className="btn btn-outline" onClick={() => setPartnerOpen(false)}>Cancel</button>
              <button type="button" className="btn btn-primary" onClick={submitPartnership} disabled={busy === 'partner'}>
                {busy === 'partner' ? <span className="spinner" /> : <Icon name="send" size={15} />} Submit
              </button>
            </>
          }
        >
          <form className="stack" onSubmit={submitPartnership}>
            {formError && <Notice type="error">{formError}</Notice>}
            {myPartnership?.status === 'approved' && (
              <Notice type="warn">Your partnership is verified. Contact an admin to change these details.</Notice>
            )}
            <div className="form-grid">
              <Field label="Organisation name" required className="span-2">
                <input className="input" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="Annapurna Trust" required />
              </Field>
              <Field label="Focus area">
                <input className="input" value={form.focusArea} onChange={(e) => setForm((f) => ({ ...f, focusArea: e.target.value }))} placeholder="Shelters and street families" />
              </Field>
              <Field label="Capacity (kg per day)">
                <input className="input" type="number" min="0" value={form.capacityKgPerDay} onChange={(e) => setForm((f) => ({ ...f, capacityKgPerDay: e.target.value }))} />
              </Field>
              <Field label="Contact phone">
                <input className="input" value={form.contactPhone} onChange={(e) => setForm((f) => ({ ...f, contactPhone: e.target.value }))} placeholder="+91 80 1234 5678" />
              </Field>
              <Field label="Contact email">
                <input className="input" type="email" value={form.contactEmail} onChange={(e) => setForm((f) => ({ ...f, contactEmail: e.target.value }))} placeholder="team@ngo.org" />
              </Field>
              <Field label="Coverage areas" hint="Comma separated" className="span-2">
                <input className="input" value={form.coverageAreas} onChange={(e) => setForm((f) => ({ ...f, coverageAreas: e.target.value }))} placeholder="Indiranagar, HSR Layout, Koramangala" />
              </Field>
              <Field label="About your work" className="span-2">
                <textarea className="textarea" value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} placeholder="We run three shelters and a community kitchen." />
              </Field>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
