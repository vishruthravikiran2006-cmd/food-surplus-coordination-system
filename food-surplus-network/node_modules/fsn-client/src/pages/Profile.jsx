import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import Field from '../components/Field.jsx';
import PageHeader from '../components/PageHeader.jsx';
import MapView from '../components/MapView.jsx';
import { Avatar, RoleBadge } from '../components/Badges.jsx';
import { Notice } from '../components/States.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { LANGUAGES, useI18n } from '../i18n/index.jsx';
import { getPosition } from '../utils/geo.js';
import { dateTime, num } from '../utils/format.js';

const PROVIDER_TYPES = ['', 'restaurant', 'pg', 'hostel', 'canteen', 'caterer', 'other'];

export default function Profile() {
  const { user, updateProfile, logout } = useAuth();
  const { lang, setLang, t } = useI18n();
  const toast = useToast();

  const [form, setForm] = useState({
    name: '',
    phone: '',
    organization: '',
    providerType: '',
    address: '',
    area: '',
    language: 'en',
  });
  const [coords, setCoords] = useState(null);
  const [passwords, setPasswords] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [error, setError] = useState('');
  const [pwError, setPwError] = useState('');
  const [busy, setBusy] = useState('');
  const [locating, setLocating] = useState(false);

  useEffect(() => {
    if (!user) return;
    setForm({
      name: user.name || '',
      phone: user.phone || '',
      organization: user.organization || '',
      providerType: user.providerType || '',
      address: user.address || '',
      area: user.area || '',
      language: user.language || 'en',
    });
    setCoords(user.location ? { lat: user.location.lat, lng: user.location.lng } : null);
  }, [user]);

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const saveProfile = async (e) => {
    e.preventDefault();
    setError('');
    if (form.name.trim().length < 2) {
      setError('Please enter your name.');
      return;
    }
    setBusy('profile');
    try {
      const payload = {
        name: form.name.trim(),
        phone: form.phone.trim(),
        organization: form.organization.trim(),
        address: form.address.trim(),
        area: form.area.trim(),
        language: form.language,
        ...(user?.role === 'provider' ? { providerType: form.providerType } : {}),
      };
      if (coords) {
        payload.lat = coords.lat;
        payload.lng = coords.lng;
      }
      await updateProfile(payload);
      setLang(form.language);
      toast.success('Profile saved.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy('');
    }
  };

  const changePassword = async (e) => {
    e.preventDefault();
    setPwError('');
    if (passwords.newPassword.length < 6) {
      setPwError('Your new password needs at least 6 characters.');
      return;
    }
    if (passwords.newPassword !== passwords.confirm) {
      setPwError('The new passwords do not match.');
      return;
    }
    setBusy('password');
    try {
      await updateProfile({ currentPassword: passwords.currentPassword, newPassword: passwords.newPassword });
      setPasswords({ currentPassword: '', newPassword: '', confirm: '' });
      toast.success('Password updated.');
    } catch (err) {
      setPwError(err.message);
    } finally {
      setBusy('');
    }
  };

  const useMyLocation = async () => {
    setLocating(true);
    try {
      const pos = await getPosition();
      setCoords({ lat: pos.lat, lng: pos.lng });
      toast.info('Location pinned — save the profile to keep it.');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLocating(false);
    }
  };

  const clearLocation = async () => {
    setCoords(null);
    try {
      await updateProfile({ clearLocation: true });
      toast.success('Location cleared.');
    } catch (err) {
      toast.error(err.message);
    }
  };

  if (!user) return null;

  return (
    <div className="page page-narrow">
      <PageHeader
        title="Profile & settings"
        description="Your identity, contact details, location and language. Everything here is private to your account."
      />

      <div className="card card-pad" style={{ marginBottom: 'var(--s-4)' }}>
        <div className="row" style={{ gap: 14, flexWrap: 'wrap' }}>
          <Avatar name={user.name} size="lg" tone="teal" />
          <div className="grow" style={{ minWidth: 180 }}>
            <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
              <h2 className="h3">{user.name}</h2>
              <RoleBadge role={user.role} />
            </div>
            <p className="small muted">{user.email}</p>
            <p className="tiny subtle">Member since {dateTime(user.createdAt)}</p>
          </div>
          <div className="stat-pills">
            <div className="stat-pill"><b>{num(user.reputation)}</b><span>reputation</span></div>
            <div className="stat-pill"><b>{coords ? 'set' : '—'}</b><span>location</span></div>
          </div>
        </div>
      </div>

      <form className="card card-pad stack" onSubmit={saveProfile} style={{ marginBottom: 'var(--s-4)' }}>
        <h2 className="h4">Account details</h2>
        {error && <Notice type="error">{error}</Notice>}
        <div className="form-grid">
          <Field label="Full name" required>
            <input className="input" value={form.name} onChange={set('name')} required />
          </Field>
          <Field label="Email" hint="Email cannot be changed">
            <input className="input" value={user.email} disabled />
          </Field>
          <Field label="Phone">
            <input className="input" value={form.phone} onChange={set('phone')} inputMode="tel" placeholder="+91 98450 12345" />
          </Field>
          <Field label="Organisation">
            <input className="input" value={form.organization} onChange={set('organization')} placeholder="Spice Garden" />
          </Field>
          {user.role === 'provider' && (
            <Field label="Kitchen type">
              <select className="select" value={form.providerType} onChange={set('providerType')}>
                {PROVIDER_TYPES.map((p) => (
                  <option key={p || 'none'} value={p}>{p ? p.charAt(0).toUpperCase() + p.slice(1) : 'Not specified'}</option>
                ))}
              </select>
            </Field>
          )}
          <Field label="Area">
            <input className="input" value={form.area} onChange={set('area')} placeholder="Indiranagar" />
          </Field>
          <Field label="Address" className="span-2">
            <input className="input" value={form.address} onChange={set('address')} placeholder="12th Main, Indiranagar, Bengaluru" />
          </Field>
          <Field label="Preferred language" hint="Used for the app and the assistant">
            <select className="select" value={form.language} onChange={set('language')}>
              {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
            </select>
          </Field>
        </div>

        <div className="panel stack-sm">
          <div className="row-between">
            <div>
              <strong className="small">Saved location</strong>
              <p className="tiny subtle">Used for nearby alerts and distances. Optional.</p>
            </div>
            <button type="button" className="btn btn-outline btn-sm" onClick={useMyLocation} disabled={locating}>
              {locating ? <span className="spinner" /> : <Icon name="crosshair" size={14} />} Use my location
            </button>
          </div>
          {coords ? (
            <>
              <MapView
                center={coords}
                zoom={15}
                height={200}
                markers={[{ position: coords, tone: 'brand', label: 'You', kind: 'me' }]}
              />
              <div className="row-between">
                <span className="tiny subtle mono">{coords.lat.toFixed(5)}, {coords.lng.toFixed(5)}</span>
                <button type="button" className="btn btn-ghost btn-sm" onClick={clearLocation}>Clear location</button>
              </div>
            </>
          ) : (
            <p className="small muted">No location saved. Nearby alerts will be city-wide instead of 5 km.</p>
          )}
        </div>

        <div className="form-actions">
          <Link to="/app" className="btn btn-outline">Back to dashboard</Link>
          <button type="submit" className="btn btn-primary" disabled={busy === 'profile'}>
            {busy === 'profile' ? <><span className="spinner" /> Saving…</> : 'Save changes'}
          </button>
        </div>
      </form>

      <form className="card card-pad stack" onSubmit={changePassword} style={{ marginBottom: 'var(--s-4)' }}>
        <h2 className="h4">Change password</h2>
        {pwError && <Notice type="error">{pwError}</Notice>}
        <div className="form-grid">
          <Field label="Current password" className="span-2">
            <input className="input" type="password" autoComplete="current-password" value={passwords.currentPassword} onChange={(e) => setPasswords((p) => ({ ...p, currentPassword: e.target.value }))} />
          </Field>
          <Field label="New password" hint="At least 6 characters">
            <input className="input" type="password" autoComplete="new-password" value={passwords.newPassword} onChange={(e) => setPasswords((p) => ({ ...p, newPassword: e.target.value }))} />
          </Field>
          <Field label="Confirm new password">
            <input className="input" type="password" autoComplete="new-password" value={passwords.confirm} onChange={(e) => setPasswords((p) => ({ ...p, confirm: e.target.value }))} />
          </Field>
        </div>
        <div className="form-actions">
          <button type="submit" className="btn btn-primary" disabled={busy === 'password'}>
            {busy === 'password' ? <><span className="spinner" /> Updating…</> : 'Update password'}
          </button>
        </div>
      </form>

      <div className="card card-pad">
        <div className="row-between" style={{ flexWrap: 'wrap', gap: 12 }}>
          <div>
            <strong className="small">Sign out of this device</strong>
            <p className="tiny subtle">Your token is stored in this browser only.</p>
          </div>
          <button type="button" className="btn btn-danger-soft" onClick={logout}>
            <Icon name="logout" size={15} /> {t('nav.signout')}
          </button>
        </div>
      </div>
    </div>
  );
}
