import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import Field from '../components/Field.jsx';
import { Notice } from '../components/States.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../i18n/index.jsx';
import { BENGALURU, getPosition } from '../utils/geo.js';

const ROLES = [
  { value: 'provider', label: 'Food provider', icon: 'utensils', hint: 'Restaurant, PG, hostel or canteen' },
  { value: 'volunteer', label: 'Volunteer', icon: 'truck', hint: 'Claim food and deliver it' },
  { value: 'ngo', label: 'NGO', icon: 'heart', hint: 'Collect in bulk for shelters' },
  { value: 'recipient', label: 'Recipient', icon: 'gift', hint: 'Reserve portions with a code' },
  { value: 'citizen', label: 'Citizen', icon: 'camera', hint: 'Report people who need food' },
];

const PROVIDER_TYPES = [
  { value: 'restaurant', label: 'Restaurant' },
  { value: 'pg', label: 'Paying guest (PG)' },
  { value: 'hostel', label: 'Hostel mess' },
  { value: 'canteen', label: 'Canteen' },
  { value: 'caterer', label: 'Caterer' },
  { value: 'other', label: 'Other kitchen' },
];

const AREAS = ['Indiranagar', 'Koramangala', 'HSR Layout', 'Jayanagar', 'Whitefield', 'MG Road', 'Malleshwaram', 'Electronic City'];

export default function Register() {
  const { register, isAuthenticated, booting } = useAuth();
  const { t, lang } = useI18n();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    confirm: '',
    role: 'provider',
    phone: '',
    organization: '',
    providerType: 'restaurant',
    area: '',
    address: '',
    lat: '',
    lng: '',
  });
  const [coords, setCoords] = useState(null);
  const [locating, setLocating] = useState(false);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!booting && isAuthenticated) navigate('/app', { replace: true });
  }, [isAuthenticated, booting, navigate]);

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const isProvider = form.role === 'provider';
  const needsOrg = form.role === 'provider' || form.role === 'ngo';

  const useMyLocation = async () => {
    setLocating(true);
    setError('');
    try {
      const pos = await getPosition();
      setCoords({ lat: pos.lat, lng: pos.lng });
    } catch (err) {
      setError(err.message);
    } finally {
      setLocating(false);
    }
  };

  const pinArea = () => {
    // Optional helper: put the account roughly in a known Bengaluru area.
    const index = Math.max(0, AREAS.indexOf(form.area));
    const jitter = (index % 4) * 0.012;
    setCoords({ lat: BENGALURU.lat + jitter, lng: BENGALURU.lng + jitter });
  };

  const validate = useMemo(
    () => () => {
      const next = {};
      if (form.name.trim().length < 2) next.name = 'Please enter your full name.';
      if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) next.email = 'Enter a valid email address.';
      if (form.password.length < 6) next.password = 'Use at least 6 characters.';
      if (form.password !== form.confirm) next.confirm = 'The two passwords do not match.';
      if (form.phone && !/^[0-9+\-\s()]{7,20}$/.test(form.phone)) next.phone = 'Use a valid phone number.';
      if (needsOrg && form.organization.trim().length < 2) next.organization = 'Tell us the name people will see.';
      return next;
    },
    [form, needsOrg],
  );

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    const next = validate();
    setErrors(next);
    if (Object.keys(next).length) return;

    setBusy(true);
    try {
      const payload = {
        name: form.name.trim(),
        email: form.email.trim().toLowerCase(),
        password: form.password,
        role: form.role,
        phone: form.phone.trim(),
        organization: form.organization.trim(),
        area: form.area.trim(),
        address: form.address.trim(),
        language: lang,
        ...(isProvider ? { providerType: form.providerType } : {}),
      };
      if (coords) {
        payload.lat = coords.lat;
        payload.lng = coords.lng;
      }
      await register(payload);
      navigate('/app', { replace: true });
    } catch (err) {
      setError(err.message || 'Could not create your account.');
    } finally {
      setBusy(false);
    }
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
          <h2>Join 37 kitchens, NGOs and volunteers already rescuing food.</h2>
          <p>Pick the role that fits you. You can always change how you help later.</p>
          <div className="auth-points">
            {[
              ['Providers', 'Post surplus in under two minutes, then track the pickup live.'],
              ['Volunteers & NGOs', 'See food within 5 km, claim it and follow the route.'],
              ['Recipients', 'Reserve portions and show a 6-digit code at the counter.'],
              ['Citizens', 'Report someone who needs food — photos are blurred automatically.'],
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
        <p className="auth-quote">Free forever for community kitchens, NGOs and volunteers.</p>
      </aside>

      <main className="auth-main">
        <div className="auth-card">
          <h1>{t('auth.createTitle')}</h1>
          <p>Create your account in a minute. Location is optional and can be added later.</p>

          <form className="auth-form" onSubmit={submit} noValidate>
            {error && <Notice type="error">{error}</Notice>}

            <div className="field">
              <span className="label">{t('auth.role')}<span className="req" aria-hidden="true">*</span></span>
              <div className="role-grid">
                {ROLES.map((r) => (
                  <button
                    key={r.value}
                    type="button"
                    className="role-card"
                    aria-pressed={form.role === r.value}
                    onClick={() => setForm((f) => ({ ...f, role: r.value }))}
                  >
                    <strong><Icon name={r.icon} size={13} /> {r.label}</strong>
                    <span>{r.hint}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="form-grid">
              <Field label={t('auth.name')} error={errors.name} required>
                <input className="input" value={form.name} onChange={set('name')} autoComplete="name" placeholder="Asha Rao" />
              </Field>
              <Field label={t('auth.phone')} error={errors.phone} hint="Used only for pickup calls">
                <input className="input" value={form.phone} onChange={set('phone')} inputMode="tel" autoComplete="tel" placeholder="+91 98450 12345" />
              </Field>
              <Field label={t('auth.email')} error={errors.email} required>
                <input className="input" type="email" value={form.email} onChange={set('email')} autoComplete="email" placeholder="you@example.com" />
              </Field>
              {needsOrg ? (
                <Field label={isProvider ? t('auth.organization') : 'NGO name'} error={errors.organization} required>
                  <input className="input" value={form.organization} onChange={set('organization')} placeholder={isProvider ? 'Spice Garden Kitchen' : 'Annapurna Trust'} />
                </Field>
              ) : (
                <Field label={t('auth.city')} hint="Neighbourhood you usually help in">
                  <input className="input" value={form.area} onChange={set('area')} list="area-list" placeholder="Indiranagar" />
                </Field>
              )}
              {isProvider && (
                <Field label={t('auth.vendorType')}>
                  <select className="select" value={form.providerType} onChange={set('providerType')}>
                    {PROVIDER_TYPES.map((p) => (
                      <option key={p.value} value={p.value}>{p.label}</option>
                    ))}
                  </select>
                </Field>
              )}
              {needsOrg && (
                <Field label={t('auth.city')} hint="Used for nearby alerts">
                  <input className="input" value={form.area} onChange={set('area')} list="area-list" placeholder="Indiranagar" />
                </Field>
              )}
              <Field label={t('auth.password')} error={errors.password} required hint="At least 6 characters">
                <input className="input" type="password" value={form.password} onChange={set('password')} autoComplete="new-password" placeholder="••••••••" />
              </Field>
              <Field label="Confirm password" error={errors.confirm} required>
                <input className="input" type="password" value={form.confirm} onChange={set('confirm')} autoComplete="new-password" placeholder="••••••••" />
              </Field>
            </div>

            <datalist id="area-list">
              {AREAS.map((a) => <option key={a} value={a} />)}
            </datalist>

            <div className="panel">
              <div className="row-between" style={{ alignItems: 'flex-start' }}>
                <div>
                  <strong className="small">Set your starting location</strong>
                  <p className="tiny subtle" style={{ marginTop: 2 }}>
                    Optional. Nearby alerts and distances use this point.
                  </p>
                </div>
                {coords ? (
                  <span className="badge badge-green"><Icon name="check" size={11} /> pinned</span>
                ) : (
                  <span className="badge badge-slate">not set</span>
                )}
              </div>
              <div className="row-wrap" style={{ marginTop: 10 }}>
                <button type="button" className="btn btn-outline btn-sm" onClick={useMyLocation} disabled={locating}>
                  {locating ? <span className="spinner" /> : <Icon name="crosshair" size={14} />} Use my location
                </button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={pinArea} disabled={!form.area}>
                  <Icon name="pin" size={14} /> Pin to "{form.area || 'my area'}"
                </button>
                {coords && (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setCoords(null)}>
                    Clear
                  </button>
                )}
              </div>
              {coords && (
                <p className="tiny subtle" style={{ marginTop: 8 }}>
                  {coords.lat.toFixed(5)}, {coords.lng.toFixed(5)}
                </p>
              )}
            </div>

            <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={busy}>
              {busy ? <><span className="spinner" /> Creating account…</> : <>Create account <Icon name="arrow-right" size={16} /></>}
            </button>
          </form>

          <p className="auth-switch">
            {t('auth.haveAccount')} <Link to="/login">Sign in</Link>
          </p>
        </div>
      </main>
    </div>
  );
}
