import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import MapView from '../components/MapView.jsx';
import Modal from '../components/Modal.jsx';
import Field from '../components/Field.jsx';
import { Avatar, UrgencyBadge } from '../components/Badges.jsx';
import { ErrorState, Notice, Spinner } from '../components/States.jsx';
import { needApi } from '../api/index.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { useConfirm } from '../context/ConfirmContext.jsx';
import { distance, dateTime, minutesLeft, num1, timeAgo, titleCase } from '../utils/format.js';
import { getPosition, haversineKm } from '../utils/geo.js';
import { processImage } from '../utils/image.js';

const PROOF_RADIUS_M = 500;

export default function NeedDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const navigate = useNavigate();

  const [need, setNeed] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [deliverOpen, setDeliverOpen] = useState(false);
  const [proof, setProof] = useState('');
  const [notes, setNotes] = useState('');
  const [coords, setCoords] = useState(null);
  const [gpsError, setGpsError] = useState('');
  const [deliverError, setDeliverError] = useState('');
  const [proofBusy, setProofBusy] = useState(false);
  const [flagOpen, setFlagOpen] = useState(false);
  const [flagReason, setFlagReason] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await needApi.get(id);
      setNeed(res.need);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const accept = async () => {
    setBusy('accept');
    try {
      const res = await needApi.accept(id);
      setNeed(res.need);
      toast.success('Accepted. Deliver the food and upload a proof photo.');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy('');
    }
  };

  const openDeliver = async () => {
    setDeliverOpen(true);
    setDeliverError('');
    try {
      const pos = await getPosition();
      setCoords({ lat: pos.lat, lng: pos.lng });
      setGpsError('');
    } catch (err) {
      setGpsError(err.message);
    }
  };

  const onProof = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setProofBusy(true);
    try {
      const { dataUrl } = await processImage(file, { maxSize: 1280, quality: 0.8 });
      setProof(dataUrl);
    } catch (err) {
      setDeliverError(err.message);
    } finally {
      setProofBusy(false);
    }
  };

  const doDeliver = async () => {
    setDeliverError('');
    if (!proof) {
      setDeliverError('A proof photo is required.');
      return;
    }
    if (!coords) {
      setDeliverError('We need your current location so the server can verify you are within 500 m.');
      return;
    }
    setBusy('deliver');
    try {
      await needApi.deliver(id, { lat: coords.lat, lng: coords.lng, proofPhoto: proof, notes });
      setDeliverOpen(false);
      setProof('');
      setNotes('');
      toast.success('Delivery verified. Reputation points added.');
      await load();
    } catch (err) {
      setDeliverError(err.message);
    } finally {
      setBusy('');
    }
  };

  const doFlag = async () => {
    if (flagReason.trim().length < 5) return;
    setBusy('flag');
    try {
      await needApi.flag(id, flagReason.trim());
      setFlagOpen(false);
      setFlagReason('');
      toast.success('Report flagged for admin review.');
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy('');
    }
  };

  const closeNeed = async () => {
    const ok = await confirm({
      title: 'Close this report?',
      message: 'Use this if the situation was resolved or the report was a mistake.',
      confirmLabel: 'Close report',
      danger: true,
    });
    if (!ok) return;
    setBusy('close');
    try {
      await needApi.close(id);
      toast.success('Report closed.');
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy('');
    }
  };

  const remove = async () => {
    const ok = await confirm({
      title: 'Delete this report?',
      message: 'Open reports can be deleted permanently. This cannot be undone.',
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!ok) return;
    setBusy('delete');
    try {
      await needApi.remove(id);
      toast.success('Report deleted.');
      navigate('/app/my-needs');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy('');
    }
  };

  if (loading) return <div className="page"><div className="loading-row"><Spinner size="lg" /> Loading report…</div></div>;
  if (error || !need) {
    return (
      <div className="page page-narrow">
        <ErrorState title="Report unavailable" message={error} onRetry={() => navigate('/app/needs')} />
      </div>
    );
  }

  const p = need.permissions || {};
  const distanceToMe = coords && need.location ? haversineKm(coords, need.location) : null;

  return (
    <div className="page">
      <div className="row-wrap" style={{ marginBottom: 12, gap: 8 }}>
        <Link to={user?.role === 'citizen' ? '/app/my-needs' : '/app/needs'} className="btn btn-ghost btn-sm">
          <Icon name="arrow-left" size={14} /> Back
        </Link>
        <UrgencyBadge urgency={need.urgency} />
        <span className={`badge ${need.status === 'delivered' ? 'badge-green' : need.status === 'assigned' ? 'badge-sky' : 'badge-slate'}`}>
          {titleCase(need.status)}
        </span>
        {need.flagged?.is && <span className="badge badge-rose"><Icon name="flag" size={10} /> Flagged: {need.flagged.reason}</span>}
      </div>

      <div className="detail-hero">
        <div className="stack">
          <div className="card">
            {need.photo && <img src={need.photo} alt="Blurred location" style={{ width: '100%', maxHeight: 340, objectFit: 'cover' }} />}
            <div className="card-pad stack-sm">
              <h1 className="h2">{need.title}</h1>
              <p className="muted" style={{ whiteSpace: 'pre-line' }}>{need.description || 'No additional details.'}</p>
              <div className="fact-list" style={{ marginTop: 8 }}>
                <div className="fact"><span>People</span><b>{need.peopleCount}</b></div>
                <div className="fact"><span>Reported</span><b>{timeAgo(need.createdAt)}</b></div>
                <div className="fact"><span>Area</span><b className="small">{need.area || '—'}</b></div>
                <div className="fact"><span>Distance</span><b>{need.distanceKm != null ? distance(need.distanceKm) : '—'}</b></div>
              </div>
              {(need.urgencyReason || need.genuineness != null) && (
                <Notice type="info">
                  <strong>AI triage:</strong>{' '}
                  {need.urgencyReason || 'Scored from the report details.'}
                  {need.genuineness != null && <> Genuineness score {Math.round(need.genuineness * 100)}%.</>}
                </Notice>
              )}
              {need.status === 'delivered' && need.proofPhoto && (
                <div className="panel">
                  <div className="row" style={{ gap: 10 }}>
                    <img src={need.proofPhoto} alt="Delivery proof" className="list-thumb" style={{ width: 56, height: 56 }} />
                    <div className="grow">
                      <div className="small strong">Delivered {dateTime(need.deliveredAt)}</div>
                      <div className="tiny muted">
                        Proof verified {need.proofDistanceMeters != null ? `${need.proofDistanceMeters} m from the reported location` : ''}
                        {need.pointsAwarded ? ` · +${need.pointsAwarded} points` : ''}
                      </div>
                      {need.deliveryNotes && <p className="tiny subtle">{need.deliveryNotes}</p>}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {need.location && (
            <div className="card">
              <div className="card-head">
                <h2>Location</h2>
                <span className="tiny muted">Proof photos must be within {PROOF_RADIUS_M} m</span>
              </div>
              <MapView
                center={need.location}
                zoom={16}
                height={280}
                markers={[
                  {
                    position: need.location,
                    tone: need.urgency === 'urgent' ? 'rose' : 'brand',
                    label: `${need.peopleCount} people`,
                    popup: `<strong>${escapeHtml(need.title)}</strong><br/>${escapeHtml(need.address || need.area || '')}`,
                  },
                ]}
              />
              <div className="card-pad-sm tiny muted">
                {need.address || need.area || 'Exact coordinates shared with accepted volunteers only.'}
              </div>
            </div>
          )}
        </div>

        <aside className="sticky-side stack">
          <div className="card card-pad stack-sm">
            <div className="row" style={{ gap: 10 }}>
              <Avatar name={need.reportedBy?.name} tone="violet" />
              <div className="grow" style={{ minWidth: 0 }}>
                <div className="small strong truncate">{need.reportedBy?.name || 'Citizen'}</div>
                <div className="tiny subtle">Reported {timeAgo(need.createdAt)}</div>
              </div>
            </div>

            {need.assignedTo && (
              <div className="panel">
                <div className="row" style={{ gap: 10 }}>
                  <Avatar name={need.assignedTo.name} tone="sky" />
                  <div className="grow" style={{ minWidth: 0 }}>
                    <div className="small strong truncate">{need.assignedTo.name}</div>
                    <div className="tiny subtle">Assigned {timeAgo(need.assignedAt)}</div>
                  </div>
                  {need.assignedTo.phone && (
                    <a href={`tel:${need.assignedTo.phone}`} className="btn btn-ghost btn-sm" aria-label="Call volunteer">
                      <Icon name="phone" size={14} />
                    </a>
                  )}
                </div>
              </div>
            )}

            <div className="stack-sm">
              {p.canAccept && (
                <button type="button" className="btn btn-primary btn-lg btn-block" onClick={accept} disabled={busy === 'accept'}>
                  {busy === 'accept' ? <span className="spinner" /> : <Icon name="check" size={16} />} Accept & deliver
                </button>
              )}
              {p.canDeliver && (
                <button type="button" className="btn btn-primary btn-lg btn-block" onClick={openDeliver}>
                  <Icon name="camera" size={16} /> Upload proof & complete
                </button>
              )}
              {p.canFlag && (
                <button type="button" className="btn btn-outline btn-block" onClick={() => setFlagOpen(true)}>
                  <Icon name="flag" size={15} /> Flag as suspicious
                </button>
              )}
              {p.canClose && (
                <button type="button" className="btn btn-ghost btn-block" onClick={closeNeed} disabled={busy === 'close'}>
                  <Icon name="x" size={15} /> Close report
                </button>
              )}
              {p.canDelete && (
                <button type="button" className="btn btn-ghost btn-block" style={{ color: 'var(--danger)' }} onClick={remove} disabled={busy === 'delete'}>
                  <Icon name="trash" size={15} /> Delete report
                </button>
              )}
              {!p.canAccept && !p.canDeliver && !p.canFlag && !p.canClose && !p.canDelete && (
                <p className="tiny subtle">No actions available for your role on this report.</p>
              )}
            </div>
          </div>

          <div className="card card-pad-sm stack-sm">
            <div className="row" style={{ gap: 8 }}>
              <Icon name="info" size={15} style={{ color: 'var(--info)' }} />
              <span className="small strong">How delivery is verified</span>
            </div>
            <ol className="checklist">
              <li><span className="box"><Icon name="check" size={11} /></span> Accept the report so others know it is taken.</li>
              <li><span className="box"><Icon name="check" size={11} /></span> Deliver the food to the reported location.</li>
              <li><span className="box"><Icon name="check" size={11} /></span> Take the proof photo there — the server checks you are within {PROOF_RADIUS_M} m.</li>
              <li><span className="box"><Icon name="check" size={11} /></span> Urgent deliveries earn 40 reputation points.</li>
            </ol>
          </div>
        </aside>
      </div>

      {deliverOpen && (
        <Modal
          title="Upload delivery proof"
          subtitle={`${need.title} · ${need.peopleCount} people`}
          onClose={() => setDeliverOpen(false)}
          footer={
            <>
              <button type="button" className="btn btn-outline" onClick={() => setDeliverOpen(false)}>Cancel</button>
              <button type="button" className="btn btn-primary" onClick={doDeliver} disabled={busy === 'deliver'}>
                {busy === 'deliver' ? <span className="spinner" /> : <Icon name="check-circle" size={15} />} Verify & complete
              </button>
            </>
          }
        >
          <div className="stack">
            {deliverError && <Notice type="error">{deliverError}</Notice>}
            <Notice type={distanceToMe != null && distanceToMe * 1000 <= PROOF_RADIUS_M ? 'success' : 'warn'}>
              {distanceToMe == null
                ? 'Getting your location… the proof photo must be taken at the delivery point.'
                : distanceToMe * 1000 <= PROOF_RADIUS_M
                  ? `You are ${Math.round(distanceToMe * 1000)} m from the reported location — inside the ${PROOF_RADIUS_M} m proof radius.`
                  : `You are ${Math.round(distanceToMe * 1000)} m away — move within ${PROOF_RADIUS_M} m to verify the delivery.`}
            </Notice>
            {gpsError && <Notice type="warn">{gpsError}</Notice>}

            <Field label="Proof photo" required hint="Shows the food with the people who received it">
              {proof ? (
                <div className="upload-preview">
                  <img src={proof} alt="Proof preview" />
                  <button type="button" className="clear" onClick={() => setProof('')} aria-label="Remove photo">
                    <Icon name="x" size={14} />
                  </button>
                </div>
              ) : (
                <label className="upload">
                  {proofBusy ? <span className="spinner spinner-lg" /> : <Icon name="camera" size={22} style={{ color: 'var(--teal-700)' }} />}
                  <strong>{proofBusy ? 'Processing…' : 'Take the proof photo now'}</strong>
                  <span>Location is read from your device at this moment</span>
                  <input type="file" accept="image/*" capture="environment" onChange={onProof} className="sr-only" />
                </label>
              )}
            </Field>

            <Field label="Notes" hint={`Optional · ${notes.length}/500`}>
              <textarea className="textarea" value={notes} onChange={(e) => setNotes(e.target.value.slice(0, 500))} placeholder="Handed over 12 packed meals and 20 water bottles." />
            </Field>
          </div>
        </Modal>
      )}

      {flagOpen && (
        <Modal
          title="Flag this report"
          subtitle="Admins review flagged reports within a day."
          onClose={() => setFlagOpen(false)}
          footer={
            <>
              <button type="button" className="btn btn-outline" onClick={() => setFlagOpen(false)}>Cancel</button>
              <button type="button" className="btn btn-danger" onClick={doFlag} disabled={flagReason.trim().length < 5 || busy === 'flag'}>
                {busy === 'flag' ? <span className="spinner" /> : <Icon name="flag" size={15} />} Send flag
              </button>
            </>
          }
        >
          <Field label="Why are you flagging it?" required hint="Duplicate, wrong location, already resolved…">
            <textarea className="textarea" value={flagReason} onChange={(e) => setFlagReason(e.target.value.slice(0, 300))} placeholder="This looks like a duplicate of another report at the same address." />
          </Field>
        </Modal>
      )}
    </div>
  );
}

function escapeHtml(str = '') {
  return String(str).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
