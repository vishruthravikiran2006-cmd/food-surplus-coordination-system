import { useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import PageHeader from '../components/PageHeader.jsx';
import { Notice } from '../components/States.jsx';
import { Avatar } from '../components/Badges.jsx';
import { listingApi } from '../api/index.js';
import { useToast } from '../context/ToastContext.jsx';
import { dateTime, num1 } from '../utils/format.js';

/** Standalone counter tool: type the 6 digits, hand over the food. */
export default function VerifyCode() {
  const toast = useToast();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setResult(null);
    if (!/^\d{6}$/.test(code)) {
      setError('Enter the 6-digit code from the recipient.');
      return;
    }
    setBusy(true);
    try {
      const res = await listingApi.verifyCodeGlobal(code);
      setResult(res.reservation);
      setCode('');
      toast.success('Code verified — hand over the food.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page page-narrow">
      <PageHeader
        title="Verify pickup code"
        description="Type the 6 digits the recipient shows you. The reservation is marked collected and the recipient is notified."
        actions={<Link to="/app/reservations" className="btn btn-outline">All reservations</Link>}
      />

      <div className="grid grid-2">
        <form className="card card-pad stack" onSubmit={submit}>
          <div className="row" style={{ gap: 10 }}>
            <span className="kpi-icon"><Icon name="key" size={15} /></span>
            <div>
              <h2 className="h4">Enter the code</h2>
              <p className="tiny muted">Digits only, exactly six.</p>
            </div>
          </div>
          {error && <Notice type="error">{error}</Notice>}
          <input
            className="input code-input"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]*"
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            placeholder="• • • • • •"
            aria-label="6-digit pickup code"
            autoFocus
          />
          <button type="submit" className="btn btn-primary btn-lg" disabled={busy || code.length !== 6}>
            {busy ? <><span className="spinner" /> Checking…</> : <><Icon name="check-circle" size={16} /> Verify code</>}
          </button>
          <p className="tiny subtle">
            Codes are single-use. If a code is rejected, ask the recipient to check the Reservations page — it may
            have expired or been cancelled.
          </p>
        </form>

        <div className="card card-pad">
          {result ? (
            <div className="stack" style={{ alignItems: 'center', textAlign: 'center' }}>
              <div className="empty-icon" style={{ background: 'var(--brand-50)', color: 'var(--brand-700)' }}>
                <Icon name="check-circle" size={24} />
              </div>
              <h3 className="h3">Handover complete</h3>
              <p className="small muted">{result.listingTitle}</p>
              <div className="panel" style={{ width: '100%', textAlign: 'left' }}>
                <div className="row" style={{ gap: 10 }}>
                  <Avatar name={result.recipientName} tone="sky" />
                  <div className="grow">
                    <div className="small strong">{result.recipientName}</div>
                    <div className="tiny subtle">{result.portions} portion(s) · {num1(result.portionKg * result.portions)} kg</div>
                  </div>
                  <span className="badge badge-green">Collected</span>
                </div>
                <p className="tiny subtle" style={{ marginTop: 8 }}>Verified {dateTime(result.collectedAt || new Date())}</p>
              </div>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setResult(null)}>Verify another code</button>
            </div>
          ) : (
            <div className="stack">
              <h2 className="h4">How verification works</h2>
              <div className="steps">
                {[
                  ['The recipient reserves portions', 'They get a random 6-digit code, unique to that reservation.'],
                  ['They queue at your counter', 'Ask for the code, or search it above.'],
                  ['You verify it here', 'The reservation closes, portions are released from your counter and points are awarded.'],
                ].map(([title, body], i) => (
                  <div className="step" key={title}>
                    <span className="step-num">{i + 1}</span>
                    <div><h4>{title}</h4><p>{body}</p></div>
                  </div>
                ))}
              </div>
              <Notice type="info">
                Codes expire automatically when the safe-to-eat window closes, so you can never hand over food that has
                gone past its deadline.
              </Notice>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
