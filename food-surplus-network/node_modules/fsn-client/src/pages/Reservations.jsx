import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import PageHeader from '../components/PageHeader.jsx';
import Modal from '../components/Modal.jsx';
import Field from '../components/Field.jsx';
import { Avatar, StatusPill } from '../components/Badges.jsx';
import { EmptyState, ErrorState, ListSkeleton, Notice } from '../components/States.jsx';
import { listingApi } from '../api/index.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { useConfirm } from '../context/ConfirmContext.jsx';
import { countdown, dateTime, kg, num1 } from '../utils/format.js';
import { photoFor } from '../utils/image.js';

const TABS = [
  { value: 'active', label: 'Active' },
  { value: 'collected', label: 'Collected' },
  { value: 'all', label: 'All' },
];

export default function Reservations() {
  const { user } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const [tab, setTab] = useState('active');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [verifyTarget, setVerifyTarget] = useState(null);
  const [code, setCode] = useState('');
  const [verifyError, setVerifyError] = useState('');
  const [busy, setBusy] = useState('');
  const [verified, setVerified] = useState(null);

  const isProvider = user?.role === 'provider' || user?.role === 'admin';

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await listingApi.reservations({ status: tab });
      setData(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [tab]);

  useEffect(() => {
    load();
  }, [load]);

  const rows = data?.reservations || [];
  const activeCount = useMemo(() => rows.filter((r) => r.status === 'active').length, [rows]);

  const cancel = async (r) => {
    const ok = await confirm({
      title: 'Cancel this reservation?',
      message: `${r.portions} portion(s) of "${r.listingTitle}" will be released for other people.`,
      confirmLabel: 'Cancel reservation',
      danger: true,
    });
    if (!ok) return;
    setBusy(r.id);
    try {
      await listingApi.cancelReservation(r.id);
      toast.success('Reservation cancelled and portions released.');
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy('');
    }
  };

  const openVerify = (r) => {
    setVerifyTarget(r);
    setCode('');
    setVerifyError('');
    setVerified(null);
  };

  const doVerify = async () => {
    setVerifyError('');
    if (!/^\d{6}$/.test(code)) {
      setVerifyError('Enter the 6-digit code shown by the recipient.');
      return;
    }
    setBusy('verify');
    try {
      const res = await listingApi.verifyCode(verifyTarget.listingId, code);
      setVerified(res.reservation);
      toast.success('Code verified — food handed over.');
      await load();
    } catch (err) {
      setVerifyError(err.message);
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="page">
      <PageHeader
        title="Reservations"
        description={
          isProvider
            ? 'Portions reserved at your kitchen. Verify the 6-digit code when the recipient collects.'
            : 'Your reserved portions and pickup codes. Show the code at the counter.'
        }
        actions={
          !isProvider && (
            <Link to="/app/browse" className="btn btn-primary"><Icon name="food" size={15} /> Find food</Link>
          )
        }
      />

      <div className="tabs" role="tablist" aria-label="Reservation status" style={{ marginBottom: 'var(--s-4)' }}>
        {TABS.map((tb) => (
          <button
            key={tb.value}
            role="tab"
            type="button"
            aria-selected={tab === tb.value}
            className="tab"
            onClick={() => setTab(tb.value)}
          >
            {tb.label}
            {tb.value === 'active' && activeCount > 0 ? ` (${activeCount})` : ''}
          </button>
        ))}
      </div>

      {error && <ErrorState message={error} onRetry={load} />}
      {loading && <ListSkeleton rows={4} />}

      {!loading && !error && rows.length === 0 && (
        <div className="card">
          <EmptyState
            icon="gift"
            title={tab === 'active' ? 'No active reservations' : 'Nothing here yet'}
            description={
              isProvider
                ? 'When a recipient reserves portions of your food, they appear here with their pickup code.'
                : 'Reserve portions from a nearby listing and a 6-digit pickup code will appear here.'
            }
            action={!isProvider && <Link to="/app/browse" className="btn btn-primary btn-sm">Browse food nearby</Link>}
          />
        </div>
      )}

      {!loading && !error && rows.length > 0 && (
        <div className="stack-sm">
          {rows.map((r) => (
            <article className="card" key={r.id} style={{ padding: 14 }}>
              <div className="row" style={{ alignItems: 'flex-start', gap: 14 }}>
                <img className="list-thumb" style={{ width: 60, height: 60, borderRadius: 12 }} src={r.listingPhoto || photoFor({ category: r.listingCategory })} alt="" loading="lazy" />
                <div className="grow" style={{ minWidth: 0 }}>
                  <div className="row-wrap" style={{ gap: 6 }}>
                    <Link to={`/app/food/${r.listingId}`} className="strong link-reset truncate">{r.listingTitle}</Link>
                    <StatusPill status={r.status} />
                  </div>
                  <div className="tiny muted" style={{ marginTop: 3 }}>
                    {isProvider ? `Reserved by ${r.recipientName}` : `${r.providerOrg || r.providerName}`}
                    {' · '}{r.portions} portion(s) · {kg(r.portionKg * r.portions)}
                  </div>
                  <div className="row-wrap" style={{ gap: 6, marginTop: 8 }}>
                    {r.status === 'active' && (
                      <span className={`badge ${r.minutesLeft != null && r.minutesLeft < 30 ? 'badge-rose' : 'badge-amber'}`}>
                        <Icon name="clock" size={10} /> collect within {countdown(r.minutesLeft)}
                      </span>
                    )}
                    {r.collectedAt && <span className="badge badge-green"><Icon name="check" size={10} /> collected {dateTime(r.collectedAt)}</span>}
                    {r.status === 'cancelled' && <span className="badge badge-slate">cancelled {dateTime(r.cancelledAt)}</span>}
                    <span className="badge badge-slate">{r.listingArea || 'nearby'}</span>
                  </div>
                </div>
                <div className="row-wrap" style={{ flex: 'none', alignItems: 'center' }}>
                  {r.code && r.status === 'active' && (
                    <div className="center">
                      <div className="tiny subtle">Pickup code</div>
                      <div className="code-chip" style={{ fontSize: 15, padding: '4px 10px' }}>{r.code}</div>
                    </div>
                  )}
                  {r.canVerify && (
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => openVerify(r)}>
                      <Icon name="key" size={13} /> Verify code
                    </button>
                  )}
                  {r.canCancel && (
                    <button type="button" className="btn btn-danger-soft btn-sm" onClick={() => cancel(r)} disabled={busy === r.id}>
                      {busy === r.id ? <span className="spinner" /> : <Icon name="x" size={13} />} Cancel
                    </button>
                  )}
                  {r.listingLocation && (
                    <Link to={`/app/food/${r.listingId}`} className="btn btn-ghost btn-sm"><Icon name="map" size={13} /> Directions</Link>
                  )}
                </div>
              </div>
              {isProvider && r.recipientName && (
                <div className="row" style={{ gap: 8, marginTop: 10, paddingTop: 10, borderTop: '1px dashed var(--border)' }}>
                  <Avatar name={r.recipientName} size="sm" tone="sky" />
                  <span className="tiny muted grow">
                    {r.recipientName}{r.recipientPhone ? ` · ${r.recipientPhone}` : ''}
                  </span>
                  {r.recipientPhone && (
                    <a href={`tel:${r.recipientPhone}`} className="btn btn-ghost btn-sm"><Icon name="phone" size={13} /> Call</a>
                  )}
                </div>
              )}
            </article>
          ))}
        </div>
      )}

      {verifyTarget && (
        <Modal
          title="Verify pickup code"
          subtitle={`${verifyTarget.listingTitle} · ${verifyTarget.recipientName}`}
          onClose={() => setVerifyTarget(null)}
          footer={
            verified ? (
              <button type="button" className="btn btn-primary" onClick={() => setVerifyTarget(null)}>Done</button>
            ) : (
              <>
                <button type="button" className="btn btn-outline" onClick={() => setVerifyTarget(null)}>Cancel</button>
                <button type="button" className="btn btn-primary" onClick={doVerify} disabled={busy === 'verify'}>
                  {busy === 'verify' ? <span className="spinner" /> : <Icon name="check" size={15} />} Verify & hand over
                </button>
              </>
            )
          }
        >
          {verified ? (
            <div className="stack center" style={{ alignItems: 'center' }}>
              <div className="empty-icon" style={{ background: 'var(--brand-50)', color: 'var(--brand-700)' }}>
                <Icon name="check-circle" size={24} />
              </div>
              <h3 className="h3">Code verified</h3>
              <p className="small muted">
                {verified.portions} portion(s) handed over to {verified.recipientName}. The recipient has been notified.
              </p>
              <span className="badge badge-green">{num1(verified.portionKg * verified.portions)} kg collected</span>
            </div>
          ) : (
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault();
                doVerify();
              }}
            >
              {verifyError && <Notice type="error">{verifyError}</Notice>}
              <Field label="6-digit pickup code" required hint="Ask the recipient to read the code from their Reservations page">
                <input
                  className="input code-input"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  autoFocus
                  placeholder="000000"
                />
              </Field>
              <Notice type="info">
                Only verify a code when the food is physically handed over. This cannot be undone.
              </Notice>
            </form>
          )}
        </Modal>
      )}
    </div>
  );
}
