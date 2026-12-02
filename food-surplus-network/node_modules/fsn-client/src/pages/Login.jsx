import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import Field from '../components/Field.jsx';
import { Notice } from '../components/States.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../i18n/index.jsx';

const DEMO_ACCOUNTS = [
  { email: 'admin@foodsurplus.in', role: 'Admin' },
  { email: 'provider@foodsurplus.in', role: 'Provider' },
  { email: 'ngo@foodsurplus.in', role: 'NGO' },
  { email: 'volunteer@foodsurplus.in', role: 'Volunteer' },
  { email: 'recipient@foodsurplus.in', role: 'Recipient' },
  { email: 'citizen@foodsurplus.in', role: 'Citizen' },
];

export default function Login() {
  const { login, isAuthenticated, booting } = useAuth();
  const { t } = useI18n();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const from = location.state?.from?.pathname || '/app';

  useEffect(() => {
    if (!booting && isAuthenticated) navigate(from, { replace: true });
  }, [isAuthenticated, booting, from, navigate]);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (!email.trim() || !password) {
      setError('Please enter your email and password.');
      return;
    }
    setBusy(true);
    try {
      await login(email, password);
      navigate(from, { replace: true });
    } catch (err) {
      setError(err.message || 'Could not sign you in.');
    } finally {
      setBusy(false);
    }
  };

  const useDemo = (demoEmail) => {
    setEmail(demoEmail);
    setPassword('password123');
    setError('');
  };

  return (
    <div className="auth">
      <aside className="auth-aside">
        <Link to="/" className="row link-reset" style={{ gap: 10, position: 'relative' }}>
          <span className="brand-mark" aria-hidden="true">F</span>
          <span className="brand-text">
            <strong>Food Surplus Network</strong>
            <span>Rescue food · Feed people</span>
          </span>
        </Link>

        <div>
          <h2>Every tray you save feeds someone tonight.</h2>
          <p>
            Sign in to post surplus, claim a pickup, track a volunteer on the map or see this month's
            rescue numbers.
          </p>
          <div className="auth-points">
            {[
              ['Live navigation', 'Claimed food becomes a route with your GPS position and ETA.'],
              ['Automatic follow-ups', 'Escalation, last calls and claim releases happen on their own.'],
              ['Proof in numbers', 'Monthly rescue rate, meals and CO₂e, exportable as CSV.'],
            ].map(([title, body]) => (
              <div className="auth-point" key={title}>
                <span className="tick"><Icon name="check" size={12} /></span>
                <div>
                  <strong>{title}</strong>
                  <span>{body}</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <p className="auth-quote">
          “We used to throw away 8 kg of rice every evening. Now a volunteer collects it before we close.”
          <br />
          <span className="tiny" style={{ opacity: 0.75 }}>— kitchen manager, Indiranagar</span>
        </p>
      </aside>

      <main className="auth-main">
        <div className="auth-card">
          <h1>{t('auth.welcome')}</h1>
          <p>{t('auth.login')} to your Food Surplus account.</p>

          <form className="auth-form" onSubmit={submit} noValidate>
            {error && <Notice type="error">{error}</Notice>}

            <Field label={t('auth.email')} required>
              <input
                className="input"
                type="email"
                autoComplete="email"
                inputMode="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </Field>

            <Field label={t('auth.password')} required>
              <div style={{ position: 'relative' }}>
                <input
                  className="input"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  style={{ paddingRight: 44 }}
                  required
                />
                <button
                  type="button"
                  className="icon-btn"
                  style={{ position: 'absolute', right: 2, top: 2, width: 36, height: 36 }}
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  <Icon name={showPassword ? 'eye-off' : 'eye'} size={16} />
                </button>
              </div>
            </Field>

            <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={busy}>
              {busy ? <><span className="spinner" /> Signing in…</> : <>Sign in <Icon name="arrow-right" size={16} /></>}
            </button>
          </form>

          <div className="panel" style={{ marginTop: 'var(--s-5)' }}>
            <div className="row-between">
              <strong className="small">{t('auth.demo')}</strong>
              <span className="tiny subtle">{t('auth.demoHint')} password123</span>
            </div>
            <div className="demo-chips">
              {DEMO_ACCOUNTS.map((d) => (
                <button key={d.email} type="button" className="demo-chip" onClick={() => useDemo(d.email)}>
                  <Icon name="user" size={11} /> {d.role}
                </button>
              ))}
            </div>
            <p className="tiny subtle" style={{ marginTop: 8 }}>
              Tap a role to fill the form, then press Sign in. Demo data is created by <code className="mono">npm run seed</code>.
            </p>
          </div>

          <p className="auth-switch">
            {t('auth.noAccount')} <Link to="/register">Create an account</Link>
          </p>
          <p className="tiny subtle center" style={{ marginTop: 10 }}>{t('auth.forgot')}</p>
        </div>
      </main>
    </div>
  );
}
