import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import Field from '../components/Field.jsx';
import PageHeader from '../components/PageHeader.jsx';
import LocationPicker from '../components/LocationPicker.jsx';
import { Notice } from '../components/States.jsx';
import { needApi } from '../api/index.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { processImage } from '../utils/image.js';
import { BENGALURU } from '../utils/geo.js';

/**
 * Citizen need report.
 *
 * The photo is blurred and resized on the device (privacy + speed), then the
 * server strips metadata again and asks the AI triage service for urgency.
 */
export default function ReportNeed() {
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    title: '',
    description: '',
    peopleCount: 4,
    address: '',
    area: '',
  });
  const [point, setPoint] = useState(user?.location ? { ...user.location } : null);
  const [photo, setPhoto] = useState('');
  const [photoBusy, setPhotoBusy] = useState(false);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e?.target ? e.target.value : e }));

  const onPhoto = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoBusy(true);
    setError('');
    try {
      const { dataUrl } = await processImage(file, { maxSize: 1280, quality: 0.8, blur: 14 });
      setPhoto(dataUrl);
    } catch (err) {
      setError(err.message);
    } finally {
      setPhotoBusy(false);
    }
  };

  const validate = useCallback(() => {
    const next = {};
    if (form.title.trim().length < 5) next.title = 'Describe the situation in at least 5 characters.';
    if (!(Number(form.peopleCount) >= 1)) next.peopleCount = 'How many people need food?';
    if (!photo) next.photo = 'A photo is required. It is blurred automatically.';
    if (!point) next.location = 'Drop a pin where the food is needed.';
    return next;
  }, [form, photo, point]);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    const next = validate();
    setErrors(next);
    if (Object.keys(next).length) return;
    setBusy(true);
    try {
      const payload = {
        title: form.title.trim(),
        description: form.description.trim(),
        peopleCount: Number(form.peopleCount),
        photo,
        lat: point.lat,
        lng: point.lng,
        address: form.address.trim(),
        area: form.area.trim(),
      };
      const res = await needApi.create(payload);
      toast.success('Report submitted. Nearby volunteers have been alerted.');
      navigate(`/app/needs/${res.need.id}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page page-narrow">
      <PageHeader
        title="Report someone who needs food"
        description="A photo, a pin and roughly how many people. The photo is blurred on your device and cleaned again on the server."
        actions={<Link to="/app/my-needs" className="btn btn-outline">My reports</Link>}
      />

      <form className="stack" onSubmit={submit} noValidate>
        {error && <Notice type="error">{error}</Notice>}

        <div className="card card-pad form-grid">
          <Field label="What is the situation?" error={errors.title} required className="span-2">
            <input
              className="input"
              value={form.title}
              onChange={set('title')}
              placeholder="Family of five near the bus stand has not eaten today"
              maxLength={140}
              required
            />
          </Field>
          <Field label="Details" className="span-2" hint="Landmarks, best time to visit, language spoken">
            <textarea
              className="textarea"
              value={form.description}
              onChange={set('description')}
              placeholder="They are sitting near the vegetable market. Best to deliver before 8 pm."
              maxLength={1200}
            />
          </Field>
          <Field label="How many people?" error={errors.peopleCount} required>
            <input className="input" type="number" min="1" max="10000" value={form.peopleCount} onChange={set('peopleCount')} required />
          </Field>
          <Field label="Photo of the location" error={errors.photo} required className="span-2" hint="Blurred to 1280 px on your device — faces stay private">
            {photo ? (
              <div className="upload-preview">
                <img src={photo} alt="Blurred location preview" style={{ height: 168 }} />
                <button type="button" className="clear" onClick={() => setPhoto('')} aria-label="Remove photo">
                  <Icon name="x" size={14} />
                </button>
              </div>
            ) : (
              <label className="upload">
                {photoBusy ? <span className="spinner spinner-lg" /> : <Icon name="camera" size={22} style={{ color: 'var(--teal-700)' }} />}
                <strong>{photoBusy ? 'Blurring photo…' : 'Take a photo or choose from gallery'}</strong>
                <span>JPG, PNG or WebP · up to 12 MB</span>
                <input type="file" accept="image/*" capture="environment" onChange={onPhoto} className="sr-only" />
              </label>
            )}
          </Field>
        </div>

        <div className="card card-pad stack">
          <div className="row" style={{ gap: 10 }}>
            <span className="kpi-icon"><Icon name="pin" size={15} /></span>
            <div>
              <h2 className="h4">Where is the food needed?</h2>
              <p className="tiny muted">Proof photos from volunteers must be taken within 500 m of this point.</p>
            </div>
          </div>
          <LocationPicker
            value={point}
            onChange={setPoint}
            height={280}
            initialCentre={user?.location || BENGALURU}
            onAddress={({ address, area }) => setForm((f) => ({ ...f, address: f.address || address, area: f.area || area }))}
          />
          {errors.location && <span className="field-error">{errors.location}</span>}
          <div className="form-grid">
            <Field label="Address / landmark">
              <input className="input" value={form.address} onChange={set('address')} placeholder="Near the vegetable market, 5th Cross" maxLength={300} />
            </Field>
            <Field label="Area">
              <input className="input" value={form.area} onChange={set('area')} placeholder="Koramangala" maxLength={80} />
            </Field>
          </div>
        </div>

        <Notice type="info">
          Urgency is scored automatically from your title, description and group size. Urgent reports alert every
          volunteer and NGO within 20 km straight away.
        </Notice>

        <div className="form-actions">
          <Link to="/app" className="btn btn-outline">Cancel</Link>
          <button type="submit" className="btn btn-primary btn-lg" disabled={busy}>
            {busy ? <><span className="spinner" /> Submitting…</> : <><Icon name="send" size={16} /> Submit report</>}
          </button>
        </div>
      </form>
    </div>
  );
}
