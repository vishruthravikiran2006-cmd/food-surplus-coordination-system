import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import Field from '../components/Field.jsx';
import PageHeader from '../components/PageHeader.jsx';
import LocationPicker from '../components/LocationPicker.jsx';
import { Notice, Spinner } from '../components/States.jsx';
import { listingApi } from '../api/index.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { processImage } from '../utils/image.js';
import { BENGALURU } from '../utils/geo.js';

const CATEGORIES = [
  { value: 'cooked', label: 'Cooked meals', hint: 'Rice, curries, thali, biryani' },
  { value: 'bakery', label: 'Bakery', hint: 'Bread, buns, cakes, pastries' },
  { value: 'produce', label: 'Fruit & vegetables', hint: 'Fresh produce, cut fruit' },
  { value: 'dairy', label: 'Dairy', hint: 'Milk, curd, paneer, cheese' },
  { value: 'packaged', label: 'Packaged food', hint: 'Sealed packets, ready meals' },
  { value: 'sweets', label: 'Sweets', hint: 'Mithai, desserts' },
  { value: 'raw', label: 'Raw ingredients', hint: 'Flour, pulses, uncooked items' },
  { value: 'beverages', label: 'Beverages', hint: 'Juice, tea, coffee, drinks' },
];
const DIETS = ['veg', 'non-veg', 'vegan', 'jain', 'eggetarian'];
const CONDITIONS = ['fresh', 'good', 'stale'];

const SAFE_PRESETS = [
  { hours: 4, label: '4 hours' },
  { hours: 6, label: '6 hours' },
  { hours: 12, label: '12 hours' },
  { hours: 24, label: '24 hours' },
];

function localDateTimeInput(date) {
  const d = new Date(date);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const EMPTY = {
  title: '',
  description: '',
  category: 'cooked',
  diet: 'veg',
  condition: 'fresh',
  packaging: 'loose',
  quantityKg: 5,
  servings: 12,
  safeForHours: 6,
  preparedAt: localDateTimeInput(Date.now() - 30 * 60_000),
  address: '',
  area: '',
};

export default function PostFood() {
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const editId = params.get('edit');

  const [form, setForm] = useState(EMPTY);
  const [point, setPoint] = useState(
    user?.location ? { lat: user.location.lat, lng: user.location.lng } : null,
  );
  const [photo, setPhoto] = useState('');
  const [photoBusy, setPhotoBusy] = useState(false);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(Boolean(editId));
  const fileRef = useRef(null);

  // Load an existing listing when ?edit=<id> is present.
  useEffect(() => {
    if (!editId) return undefined;
    let alive = true;
    setLoading(true);
    listingApi
      .get(editId)
      .then((res) => {
        if (!alive) return;
        const l = res.listing;
        setForm({
          title: l.title || '',
          description: l.description || '',
          category: l.category || 'cooked',
          diet: l.diet || 'veg',
          condition: l.condition || 'fresh',
          packaging: l.packaging || 'loose',
          quantityKg: l.quantityKg ?? 5,
          servings: l.servings ?? 12,
          safeForHours: l.safeForHours ?? 6,
          preparedAt: l.preparedAt ? localDateTimeInput(l.preparedAt) : localDateTimeInput(Date.now()),
          address: l.address || '',
          area: l.area || '',
        });
        if (l.location) setPoint({ lat: l.location.lat, lng: l.location.lng });
        setPhoto(l.photo || '');
      })
      .catch((err) => setError(err.message))
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [editId]);

  const set = (key) => (e) => {
    const raw = e?.target ? e.target.value : e;
    setForm((f) => ({ ...f, [key]: raw }));
  };

  const onPhoto = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoBusy(true);
    setError('');
    try {
      const { dataUrl } = await processImage(file, { maxSize: 1280, quality: 0.82 });
      setPhoto(dataUrl);
    } catch (err) {
      setError(err.message);
    } finally {
      setPhotoBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const validate = useCallback(() => {
    const next = {};
    if (form.title.trim().length < 3) next.title = 'Give the food a short, clear name.';
    if (!(Number(form.quantityKg) > 0)) next.quantityKg = 'Quantity must be more than 0 kg.';
    if (!(Number(form.servings) >= 1)) next.servings = 'At least one serving is required.';
    if (!(Number(form.safeForHours) > 0)) next.safeForHours = 'Safe-to-eat hours must be positive.';
    if (!photo && !editId) next.photo = 'A photo is required — it is how volunteers recognise the food.';
    if (!point) next.location = 'Drop a pin so volunteers can find the pickup point.';
    const prepared = new Date(form.preparedAt).getTime();
    if (!Number.isFinite(prepared)) next.preparedAt = 'Choose when the food was prepared.';
    return next;
  }, [form, photo, point, editId]);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    const next = validate();
    setErrors(next);
    if (Object.keys(next).length) {
      const first = document.querySelector('[aria-invalid="true"]');
      first?.focus?.();
      return;
    }
    setSaving(true);
    try {
      const payload = {
        title: form.title.trim(),
        description: form.description.trim(),
        category: form.category,
        diet: form.diet,
        condition: form.condition,
        packaging: form.packaging,
        quantityKg: Number(form.quantityKg),
        servings: Number(form.servings),
        safeForHours: Number(form.safeForHours),
        preparedAt: new Date(form.preparedAt).toISOString(),
        lat: point.lat,
        lng: point.lng,
        address: form.address,
        area: form.area,
        ...(photo ? { photo } : {}),
      };
      if (editId) {
        const res = await listingApi.update(editId, payload);
        toast.success('Listing updated.');
        navigate(`/app/food/${res.listing.id}`);
      } else {
        const res = await listingApi.create(payload);
        toast.success('Food posted! Volunteers and NGOs within 5 km have been alerted.');
        navigate(`/app/food/${res.listing.id}`);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const preparedDate = new Date(form.preparedAt);
  const expiresPreview = Number.isFinite(preparedDate.getTime())
    ? new Date(preparedDate.getTime() + Number(form.safeForHours || 0) * 3600_000)
    : null;

  return (
    <div className="page page-narrow">
      <PageHeader
        title={editId ? 'Edit listing' : 'Post surplus food'}
        description={
          editId
            ? 'Changes are visible immediately. Only listings that are still available can be edited.'
            : 'Photo, quantity, safe-to-eat window and a map pin. Nearby volunteers are alerted the moment you publish.'
        }
      />

      {loading && <div className="loading-row"><Spinner size="lg" /> Loading listing…</div>}

      {!loading && (
        <form onSubmit={submit} noValidate className="stack">
          {error && <Notice type="error">{error}</Notice>}

          <div className="card card-pad stack">
            <div className="row" style={{ gap: 10 }}>
              <span className="kpi-icon"><Icon name="image" size={15} /></span>
              <div>
                <h2 className="h4">Photo & description</h2>
                <p className="tiny muted">Photos are resized to 1280 px and stripped of metadata automatically.</p>
              </div>
            </div>

            <div className="form-grid">
              <div className="field span-2">
                <span className="label">Food photo<span className="req" aria-hidden="true">*</span></span>
                {photo ? (
                  <div className="upload-preview">
                    <img src={photo} alt="Food preview" />
                    <button type="button" className="clear" onClick={() => setPhoto('')} aria-label="Remove photo">
                      <Icon name="x" size={14} />
                    </button>
                  </div>
                ) : (
                  <button type="button" className="upload" onClick={() => fileRef.current?.click()} disabled={photoBusy}>
                    {photoBusy ? <span className="spinner spinner-lg" /> : <Icon name="camera" size={22} style={{ color: 'var(--teal-700)' }} />}
                    <strong>{photoBusy ? 'Processing photo…' : 'Take a photo or upload from your gallery'}</strong>
                    <span>JPG, PNG or WebP · up to 12 MB · resized to 1280 px</span>
                  </button>
                )}
                <input ref={fileRef} type="file" accept="image/*" onChange={onPhoto} className="sr-only" aria-label="Food photo" />
                {errors.photo && <span className="field-error">{errors.photo}</span>}
              </div>

              <Field label="Listing title" error={errors.title} required className="span-2">
                <input
                  className="input"
                  value={form.title}
                  onChange={set('title')}
                  placeholder="Veg thali — 30 servings"
                  maxLength={120}
                  required
                />
              </Field>

              <Field label="Description" className="span-2" hint="Ingredients, spice level, allergens, packaging notes">
                <textarea
                  className="textarea"
                  value={form.description}
                  onChange={set('description')}
                  placeholder="Freshly cooked at 8 pm: rice, dal, two sabzis, roti. Mild spice. Packed in steel trays."
                  maxLength={1000}
                />
              </Field>
            </div>
          </div>

          <div className="card card-pad stack">
            <div className="row" style={{ gap: 10 }}>
              <span className="kpi-icon"><Icon name="scale" size={15} /></span>
              <div>
                <h2 className="h4">Quantity & food details</h2>
                <p className="tiny muted">These drive the disposal hierarchy if nobody claims the food.</p>
              </div>
            </div>

            <div className="form-grid">
              <Field label="Category" required>
                <select className="select" value={form.category} onChange={set('category')}>
                  {CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label} — {c.hint}</option>)}
                </select>
              </Field>
              <Field label="Diet" required>
                <select className="select" value={form.diet} onChange={set('diet')}>
                  {DIETS.map((d) => (
                    <option key={d} value={d}>{d === 'non-veg' ? 'Non-vegetarian' : d === 'veg' ? 'Vegetarian' : d === 'eggetarian' ? 'Eggetarian' : d.charAt(0).toUpperCase() + d.slice(1)}</option>
                  ))}
                </select>
              </Field>
              <Field label="Quantity (kg)" error={errors.quantityKg} required>
                <input className="input" type="number" min="0.1" step="0.1" value={form.quantityKg} onChange={set('quantityKg')} required />
              </Field>
              <Field label="Servings / portions" error={errors.servings} required hint="How many people can eat from this?">
                <input className="input" type="number" min="1" step="1" value={form.servings} onChange={set('servings')} required />
              </Field>
              <Field label="Condition" hint="Affects the disposal route after expiry">
                <select className="select" value={form.condition} onChange={set('condition')}>
                  {CONDITIONS.map((c) => <option key={c} value={c}>{c === 'fresh' ? 'Fresh — just cooked' : c === 'good' ? 'Good — still safe' : 'Stale — needs checking'}</option>)}
                </select>
              </Field>
              <Field label="Packaging" hint="Sealed packaging can be recycled separately">
                <select className="select" value={form.packaging} onChange={set('packaging')}>
                  <option value="loose">Loose / steel vessels</option>
                  <option value="packed">Packed (boxes, foil, bottles)</option>
                  <option value="mixed">Mixed</option>
                </select>
              </Field>
            </div>
          </div>

          <div className="card card-pad stack">
            <div className="row" style={{ gap: 10 }}>
              <span className="kpi-icon"><Icon name="clock" size={15} /></span>
              <div>
                <h2 className="h4">Safe-to-eat window</h2>
                <p className="tiny muted">The scheduler escalates at 50% of this window and locks the listing at the deadline.</p>
              </div>
            </div>

            <div className="form-grid">
              <Field label="Prepared at" error={errors.preparedAt} required>
                <input
                  className="input"
                  type="datetime-local"
                  value={form.preparedAt}
                  max={localDateTimeInput(Date.now())}
                  onChange={set('preparedAt')}
                  required
                />
              </Field>
              <Field label="Safe for (hours)" error={errors.safeForHours} required>
                <input className="input" type="number" min="0.5" max="72" step="0.5" value={form.safeForHours} onChange={set('safeForHours')} required />
              </Field>
            </div>
            <div className="row-wrap">
              {SAFE_PRESETS.map((p) => (
                <button
                  key={p.hours}
                  type="button"
                  className="pill"
                  aria-pressed={Number(form.safeForHours) === p.hours}
                  onClick={() => setForm((f) => ({ ...f, safeForHours: p.hours }))}
                >
                  {p.label}
                </button>
              ))}
            </div>
            {expiresPreview && (
              <Notice type={expiresPreview.getTime() - Date.now() < 3600_000 ? 'warn' : 'info'}>
                Food stays claimable until{' '}
                <strong>{expiresPreview.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</strong>
                {expiresPreview.getTime() - Date.now() < 3600_000 && ' — that is less than an hour, volunteers may not reach in time.'}
              </Notice>
            )}
          </div>

          <div className="card card-pad stack">
            <div className="row" style={{ gap: 10 }}>
              <span className="kpi-icon"><Icon name="pin" size={15} /></span>
              <div>
                <h2 className="h4">Pickup location</h2>
                <p className="tiny muted">Tap the map, drag the pin, search an address or use your device location.</p>
              </div>
            </div>
            <LocationPicker
              value={point}
              onChange={setPoint}
              initialCentre={user?.location || BENGALURU}
              onAddress={({ address, area }) =>
                setForm((f) => ({ ...f, address: f.address || address, area: f.area || area }))
              }
            />
            {errors.location && <span className="field-error">{errors.location}</span>}
            <div className="form-grid">
              <Field label="Address" hint="Building, floor, gate instructions">
                <input className="input" value={form.address} onChange={set('address')} placeholder="Spice Garden, 12th Main, Indiranagar" maxLength={300} />
              </Field>
              <Field label="Area / locality">
                <input className="input" value={form.area} onChange={set('area')} placeholder="Indiranagar" maxLength={80} />
              </Field>
            </div>
          </div>

          <div className="form-actions">
            <button type="button" className="btn btn-outline" onClick={() => navigate(-1)} disabled={saving}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary btn-lg" disabled={saving}>
              {saving ? <><span className="spinner" /> {editId ? 'Saving…' : 'Publishing…'}</> : <><Icon name="check" size={16} /> {editId ? 'Save changes' : 'Publish listing'}</>}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
