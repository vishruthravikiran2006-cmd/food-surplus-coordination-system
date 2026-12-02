import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import PageHeader from '../components/PageHeader.jsx';
import Modal from '../components/Modal.jsx';
import Field from '../components/Field.jsx';
import { MethodBadge, StatusPill } from '../components/Badges.jsx';
import { EmptyState, ErrorState, ListSkeleton, Notice } from '../components/States.jsx';
import { disposalApi } from '../api/index.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { useConfirm } from '../context/ConfirmContext.jsx';
import { dateTime, kg, minutesLeft, num, num1, timeAgo, titleCase } from '../utils/format.js';
import { photoFor } from '../utils/image.js';

const STATUS_FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'scheduled', label: 'Scheduled' },
  { value: 'overdue', label: 'Overdue' },
  { value: 'completed', label: 'Completed' },
];

const DEFAULT_HIERARCHY = [
  { rank: 1, method: 'animal_feed', label: 'Animal feed', description: 'Good-condition food, 2 kg or more. Creates a feeding task for volunteers.' },
  { rank: 2, method: 'biogas', label: 'Biogas plant', description: 'Spoiled wet food goes to a community digester.' },
  { rank: 3, method: 'compost', label: 'Compost', description: 'Produce and bakery scraps become compost.' },
  { rank: 4, method: 'recycle_packaging', label: 'Segregate & recycle', description: 'Packaging is separated and recycled.' },
  { rank: 5, method: 'landfill', label: 'Landfill', description: 'Only when no safe recovery route exists.' },
];

export default function Disposal() {
  const { user } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const [status, setStatus] = useState('all');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(null);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await disposalApi.list({ status });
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

  const disposals = data?.disposals || [];
  const summary = data?.summary || {};
  const hierarchy = data?.hierarchy?.length ? data.hierarchy : DEFAULT_HIERARCHY;
  const config = data?.config || {};
  const canComplete = user?.role === 'provider' || user?.role === 'admin';

  const complete = async (d) => {
    const ok = await confirm({
      title: `Mark ${d.methodLabel || d.method} as done?`,
      message: 'Confirm the food was handled using this method. The animal-feeding task closes automatically when relevant.',
      confirmLabel: 'Mark completed',
    });
    if (!ok) return;
    setBusy(d.id);
    try {
      await disposalApi.complete(d.id, notes);
      setNotes('');
      setOpen(null);
      toast.success('Disposal completed. CO₂e savings recorded.');
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy('');
    }
  };

  const counts = useMemo(
    () => ({
      scheduled: summary.scheduled || 0,
      overdue: summary.overdue || 0,
      completed: summary.completed || 0,
      kg: summary.totalKg || 0,
      co2e: summary.co2eAvoided || 0,
    }),
    [summary],
  );

  return (
    <div className="page">
      <PageHeader
        title="Unclaimed & disposal"
        description="Expired food is locked automatically and given a disposal plan from the food-recovery hierarchy. Nothing is left to chance."
        actions={
          <button type="button" className="btn btn-outline" onClick={load} disabled={loading}>
            <Icon name="refresh" size={15} /> Refresh
          </button>
        }
      />

      <div className="card card-pad stack" style={{ marginBottom: 'var(--s-5)' }}>
        <div className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
          <span className="kpi-icon" style={{ width: 34, height: 34 }}><Icon name="clock" size={17} /></span>
          <div className="grow" style={{ minWidth: 240 }}>
            <h2 className="h4">The scheduler runs every {config.lifecycleIntervalSeconds || 60} seconds — no manual steps</h2>
            <p className="tiny muted">
              Escalation at half the safe window · last call {config.lastCallMinutes || 60} min before expiry · claims released
              after {config.claimPickupMinutes || 90} min · disposal plan created at the deadline.
            </p>
          </div>
          <div className="stat-pills">
            <div className="stat-pill"><b>{num(counts.scheduled)}</b><span>scheduled</span></div>
            <div className="stat-pill"><b style={{ color: counts.overdue ? 'var(--danger)' : undefined }}>{num(counts.overdue)}</b><span>overdue</span></div>
            <div className="stat-pill"><b>{num(counts.completed)}</b><span>completed</span></div>
            <div className="stat-pill"><b>{num1(counts.kg)}</b><span>kg handled</span></div>
            <div className="stat-pill"><b>{num1(counts.co2e)}</b><span>kg CO₂e saved</span></div>
          </div>
        </div>

        <div className="steps" style={{ marginTop: 8 }}>
          {[
            ['At half the safe-to-eat window', `The alert radius widens to ${config.escalationRadiusKm || 20} km and every nearby NGO and volunteer is notified.`],
            [`${config.lastCallMinutes || 60} minutes before expiry`, 'A "last call" notification goes out to everyone in range.'],
            [`Claim not collected in ${config.claimPickupMinutes || 90} minutes`, 'The claim is released, the food becomes available again and both sides are informed.'],
            ['At the expiry deadline', 'The listing is locked as expired and a disposal plan is created instantly using category, quantity and condition.'],
            ['After the due time', 'The provider gets a reminder, the plan flips to "overdue" and admins are alerted.'],
          ].map(([title, body], i) => (
            <div className="step" key={title}>
              <span className="step-num">{i + 1}</span>
              <div><h4>{title}</h4><p>{body}</p></div>
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-sidebar">
        <div>
          <div className="row-wrap" style={{ marginBottom: 'var(--s-4)' }}>
            {STATUS_FILTERS.map((f) => (
              <button key={f.value} type="button" className="pill" aria-pressed={status === f.value} onClick={() => setStatus(f.value)}>
                {f.label}
              </button>
            ))}
          </div>

          {error && <ErrorState message={error} onRetry={load} />}
          {loading && <ListSkeleton rows={4} />}

          {!loading && !error && disposals.length === 0 && (
            <div className="card">
              <EmptyState
                icon="recycle"
                title="No disposal plans here"
                description={
                  user?.role === 'provider'
                    ? 'If any of your listings expire unclaimed, its disposal plan appears here with step-by-step instructions.'
                    : 'Nothing has expired in the selected filter — every listing found a home or was handled.'
                }
              />
            </div>
          )}

          {!loading && !error && disposals.length > 0 && (
            <div className="stack-sm">
              {disposals.map((d) => (
                <article className="card" key={d.id} style={{ padding: 14 }}>
                  <div className="row" style={{ alignItems: 'flex-start', gap: 12 }}>
                    <img
                      className="list-thumb"
                      style={{ width: 58, height: 58, borderRadius: 12 }}
                      src={d.listing?.photo || photoFor(d.listing || {})}
                      alt=""
                      loading="lazy"
                    />
                    <div className="grow" style={{ minWidth: 0 }}>
                      <div className="row-wrap" style={{ gap: 6 }}>
                        <strong className="small truncate">{d.listing?.title || 'Expired listing'}</strong>
                        <StatusPill status={d.status} />
                        <MethodBadge method={d.method} label={d.methodLabel} />
                      </div>
                      <div className="tiny muted" style={{ marginTop: 4 }}>
                        {kg(d.estimatedKg)} · rank {d.hierarchyRank} of the recovery hierarchy · {d.providerName}
                        {d.listing?.area ? ` · ${d.listing.area}` : ''}
                      </div>
                      <div className="row-wrap" style={{ gap: 6, marginTop: 8 }}>
                        <span className={`badge ${d.status === 'overdue' ? 'badge-rose' : d.status === 'completed' ? 'badge-green' : 'badge-amber'}`}>
                          <Icon name="clock" size={10} />{' '}
                          {d.status === 'completed' ? `done ${timeAgo(d.completedAt)}` : minutesLeft(d.minutesLeft)}
                        </span>
                        <span className="badge badge-teal">{num1(d.co2eAvoidedKg)} kg CO₂e avoided</span>
                        {d.animalFeeding && (
                          <span className={`badge ${d.animalFeeding.status === 'completed' ? 'badge-green' : 'badge-sky'}`}>
                            <Icon name="paw" size={10} /> feeding task {d.animalFeeding.status}
                          </span>
                        )}
                        {d.reminderSentAt && d.status !== 'completed' && <span className="badge badge-slate">reminder sent</span>}
                      </div>
                    </div>
                    <div className="row-wrap" style={{ flex: 'none' }}>
                      <button type="button" className="btn btn-outline btn-sm" onClick={() => { setOpen(d); setNotes(''); }}>
                        View plan
                      </button>
                      {d.canComplete && (
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => { setOpen(d); setNotes(''); }}>
                          <Icon name="check" size={13} /> Mark done
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>

        <aside className="stack">
          <div className="card">
            <div className="card-head">
              <h2>Food-recovery hierarchy</h2>
              <Icon name="leaf" size={16} style={{ color: 'var(--brand-600)' }} />
            </div>
            <div className="card-body stack-sm">
              {hierarchy.map((h) => (
                <div className={`hierarchy-row ${h.rank === 1 ? 'best' : ''}`} key={h.method || h.rank} style={{ padding: '10px 12px' }}>
                  <span className="hierarchy-rank">{h.rank}</span>
                  <div className="grow">
                    <h4>{h.label || titleCase(h.method)}</h4>
                    <p>{h.description || h.note || ''}</p>
                  </div>
                </div>
              ))}
              <p className="tiny subtle">
                Contaminated or spoiled food never goes to animal feed. Landfill is recorded with a reason so the
                platform can show where the waste actually went.
              </p>
            </div>
          </div>

          <div className="card card-pad-sm stack-sm">
            <div className="row" style={{ gap: 8 }}>
              <Icon name="info" size={15} style={{ color: 'var(--info)' }} />
              <span className="small strong">What you have to do</span>
            </div>
            <ol className="checklist">
              <li><span className="box"><Icon name="check" size={11} /></span> Open the plan and read the steps.</li>
              <li><span className="box"><Icon name="check" size={11} /></span> Follow them — segregate, hand over or compost.</li>
              <li><span className="box"><Icon name="check" size={11} /></span> Mark it done. Overdue plans alert admins.</li>
            </ol>
            <Link to="/app/my-listings" className="btn btn-ghost btn-sm">My listings</Link>
          </div>
        </aside>
      </div>

      {open && (
        <Modal
          title={open.methodLabel || titleCase(open.method)}
          subtitle={`${open.listing?.title || 'Expired listing'} · ${kg(open.estimatedKg)}`}
          onClose={() => setOpen(null)}
          size="lg"
          footer={
            open.canComplete ? (
              <>
                <button type="button" className="btn btn-outline" onClick={() => setOpen(null)}>Close</button>
                <button type="button" className="btn btn-primary" onClick={() => complete(open)} disabled={busy === open.id}>
                  {busy === open.id ? <span className="spinner" /> : <Icon name="check-circle" size={15} />} Mark disposal done
                </button>
              </>
            ) : (
              <button type="button" className="btn btn-outline" onClick={() => setOpen(null)}>Close</button>
            )
          }
        >
          <div className="stack">
            <div className="row-wrap" style={{ gap: 6 }}>
              <StatusPill status={open.status} />
              <MethodBadge method={open.method} label={open.methodLabel} />
              <span className="badge badge-slate">rank {open.hierarchyRank}</span>
              <span className="badge badge-teal">{num1(open.co2eAvoidedKg)} kg CO₂e avoided</span>
              {open.status !== 'completed' && <span className={`badge ${open.status === 'overdue' ? 'badge-rose' : 'badge-amber'}`}>{minutesLeft(open.minutesLeft)}</span>}
            </div>

            {open.status === 'overdue' && (
              <Notice type="error">
                This plan is overdue. Admins have been alerted — please complete it as soon as possible.
              </Notice>
            )}

            <div className="panel">
              <div className="tiny subtle">Why this route</div>
              <p className="small">{open.reason}</p>
            </div>

            <div>
              <h3 className="h4" style={{ marginBottom: 8 }}>Step-by-step instructions</h3>
              <ol className="checklist">
                {(open.instructions || []).map((step) => (
                  <li key={step}><span className="box"><Icon name="check" size={11} /></span><span>{step}</span></li>
                ))}
              </ol>
            </div>

            {open.animalFeeding && (
              <Notice type="info">
                An animal-feeding task was created for volunteers ({open.animalFeeding.status}
                {open.animalFeeding.assignedToName ? ` · ${open.animalFeeding.assignedToName}` : ''}). Completing that
                task closes this record automatically.
              </Notice>
            )}

            <div className="grid grid-2" style={{ gap: 10 }}>
              <div className="panel"><div className="tiny subtle">Created</div><div className="small strong">{dateTime(open.createdAt)}</div></div>
              <div className="panel"><div className="tiny subtle">Due</div><div className="small strong">{dateTime(open.dueAt)}</div></div>
              <div className="panel"><div className="tiny subtle">Expired</div><div className="small strong">{dateTime(open.listing?.expiredAt)}</div></div>
              <div className="panel"><div className="tiny subtle">Completed</div><div className="small strong">{open.completedAt ? `${dateTime(open.completedAt)} · ${open.completedByName || ''}` : '—'}</div></div>
            </div>

            {open.notes && (
              <div className="panel"><div className="tiny subtle">Completion notes</div><p className="small">{open.notes}</p></div>
            )}

            {open.canComplete && (
              <Field label="Completion notes" hint="Optional — where did it go?">
                <textarea className="textarea" value={notes} onChange={(e) => setNotes(e.target.value.slice(0, 800))} placeholder="Handed 6 kg to the Annapurna Trust cattle shed." />
              </Field>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
