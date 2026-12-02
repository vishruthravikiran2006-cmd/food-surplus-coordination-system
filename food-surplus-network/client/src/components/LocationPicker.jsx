import { useCallback, useEffect, useRef, useState } from 'react';
import Icon from './Icon.jsx';
import MapView from './MapView.jsx';
import { BENGALURU, getPosition, isLatLng, reverseGeocode, searchPlaces } from '../utils/geo.js';

/**
 * Map picker used when posting food or reporting a need.
 *
 * Click the map, drag the pin, search an address (Nominatim) or use the device
 * location. Address + area are reverse-geocoded and handed back to the form.
 */
export default function LocationPicker({ value, onChange, onAddress, height = 300, initialCentre }) {
  const [centre, setCentre] = useState(() => (isLatLng(value) ? value : initialCentre || BENGALURU));
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [locating, setLocating] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const debounce = useRef(null);

  const applyPoint = useCallback(
    async (next, { lookup = true } = {}) => {
      onChange?.({ lat: next.lat, lng: next.lng });
      setCentre(next);
      if (!lookup) return;
      try {
        const geo = await reverseGeocode(next.lat, next.lng);
        if (geo) onAddress?.({ address: geo.address, area: geo.area, postcode: geo.postcode });
      } catch {
        /* reverse geocoding is best-effort — the form still works */
      }
    },
    [onChange, onAddress],
  );

  useEffect(() => {
    if (isLatLng(value)) {
      setCentre((prev) => (prev.lat === value.lat && prev.lng === value.lng ? prev : { lat: value.lat, lng: value.lng }));
    }
  }, [value?.lat, value?.lng]);

  useEffect(() => {
    if (!query || query.trim().length < 3) {
      setResults([]);
      return undefined;
    }
    clearTimeout(debounce.current);
    debounce.current = setTimeout(async () => {
      setSearching(true);
      setError('');
      try {
        const rows = await searchPlaces(query, { near: centre, limit: 5 });
        setResults(rows);
        if (!rows.length) setMessage('No places matched that search. Try a landmark or street name.');
        else setMessage('');
      } catch (err) {
        setError(err.message || 'Address search is unavailable right now.');
      } finally {
        setSearching(false);
      }
    }, 550);
    return () => clearTimeout(debounce.current);
  }, [query, centre?.lat, centre?.lng]);

  const useMyLocation = async () => {
    setLocating(true);
    setError('');
    setMessage('');
    try {
      const pos = await getPosition();
      await applyPoint({ lat: pos.lat, lng: pos.lng });
      setMessage(`Pinned at your location (accuracy ±${Math.round(pos.accuracy || 0)} m).`);
    } catch (err) {
      setError(err.message);
    } finally {
      setLocating(false);
    }
  };

  const markers = [];
  if (isLatLng(value)) {
    markers.push({
      position: value,
      tone: 'brand',
      label: 'Pickup point',
      popup: '<strong>Selected pickup point</strong><br/>Drag the map and tap again to move it.',
    });
  }

  return (
    <div className="stack-sm">
      <div className="row" style={{ gap: 8 }}>
        <div className="grow" style={{ position: 'relative' }}>
          <Icon
            name="search"
            size={15}
            style={{ position: 'absolute', left: 11, top: 13, color: 'var(--slate-400)' }}
          />
          <input
            className="input"
            style={{ paddingLeft: 34 }}
            placeholder="Search a place, street or landmark"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search for an address"
          />
        </div>
        <button type="button" className="btn btn-outline" onClick={useMyLocation} disabled={locating}>
          {locating ? <span className="spinner" /> : <Icon name="crosshair" size={15} />}
          Use my location
        </button>
      </div>

      {(results.length > 0 || searching) && (
        <div className="card" style={{ padding: 6, maxHeight: 190, overflowY: 'auto' }}>
          {searching && <div className="loading-row" style={{ padding: 10 }}><span className="spinner" /><span className="small">Searching…</span></div>}
          {results.map((r, i) => (
            <button
              key={`${r.lat}-${r.lng}-${i}`}
              type="button"
              className="notif"
              style={{ borderBottom: i === results.length - 1 ? 0 : undefined }}
              onClick={() => {
                applyPoint({ lat: r.lat, lng: r.lng }, { lookup: false });
                onAddress?.({ address: r.label, area: r.area, postcode: '' });
                setResults([]);
                setQuery('');
              }}
            >
              <span className="notif-icon"><Icon name="pin" size={14} /></span>
              <span>
                <strong style={{ fontWeight: 600 }}>{r.short}</strong>
                <p className="tiny subtle clamp-1">{r.label}</p>
              </span>
            </button>
          ))}
        </div>
      )}

      <MapView
        center={centre}
        zoom={value ? 15 : 12}
        markers={markers}
        height={height}
        onMapClick={(p) => applyPoint(p)}
      >
        <div className="map-toolbar">
          <span className="map-chip">
            <Icon name="pin" size={12} />
            {isLatLng(value) ? `${Number(value.lat).toFixed(5)}, ${Number(value.lng).toFixed(5)}` : 'Tap the map to drop a pin'}
          </span>
        </div>
      </MapView>

      {message && <span className="hint">{message}</span>}
      {error && (
        <span className="field-error">
          <Icon name="alert" size={11} style={{ verticalAlign: '-1px', marginRight: 3 }} />
          {error}
        </span>
      )}
    </div>
  );
}
