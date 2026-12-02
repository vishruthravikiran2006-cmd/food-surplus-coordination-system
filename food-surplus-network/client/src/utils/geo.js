/** Small geo helpers used by maps, the picker and the navigation screen. */

export const BENGALURU = { lat: 12.9716, lng: 77.5946 };

export const isLatLng = (v) =>
  v && Number.isFinite(Number(v.lat)) && Number.isFinite(Number(v.lng)) &&
  Math.abs(Number(v.lat)) <= 90 && Math.abs(Number(v.lng)) <= 180;

export function haversineKm(a, b) {
  if (!isLatLng(a) || !isLatLng(b)) return null;
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

/** Rough travel estimate used when OSRM is unavailable. */
export function estimateMinutes(km, kmh = 22) {
  if (km == null) return null;
  return Math.max(2, Math.round((Number(km) / kmh) * 60));
}

export const formatDistance = (km) => {
  if (km == null) return '—';
  const n = Number(km);
  if (n < 1) return `${Math.round(n * 1000)} m`;
  return `${n.toFixed(n < 10 ? 1 : 0)} km`;
};

/**
 * Stable jitter-free "map centre" for a list of points.
 */
export function centreOf(points, fallback = BENGALURU) {
  const valid = (points || []).filter(isLatLng);
  if (!valid.length) return fallback;
  const lat = valid.reduce((s, p) => s + Number(p.lat), 0) / valid.length;
  const lng = valid.reduce((s, p) => s + Number(p.lng), 0) / valid.length;
  return { lat, lng };
}

export function boundsOf(points) {
  const valid = (points || []).filter(isLatLng);
  if (!valid.length) return null;
  return valid.map((p) => [Number(p.lat), Number(p.lng)]);
}

const geocodeCache = new Map();

/** Nominatim search (public, no key). Cached for the session. */
export async function searchPlaces(query, { limit = 5, near = null, signal } = {}) {
  const q = String(query || '').trim();
  if (q.length < 3) return [];
  const key = q.toLowerCase();
  if (geocodeCache.has(key)) return geocodeCache.get(key);

  const params = new URLSearchParams({
    q,
    format: 'jsonv2',
    addressdetails: '1',
    limit: String(limit),
    countrycodes: 'in',
  });
  if (near && isLatLng(near)) {
    const d = 0.35;
    params.set('viewbox', `${near.lng - d},${near.lat + d},${near.lng + d},${near.lat - d}`);
    params.set('bounded', '0');
  }

  const res = await fetch(`https://nominatim.openstreetmap.org/search?${params.toString()}`, {
    headers: { Accept: 'application/json' },
    signal,
  });
  if (!res.ok) throw new Error('Address search is unavailable right now.');
  const rows = await res.json();
  const out = rows.map((r) => ({
    label: r.display_name,
    short: (r.display_name || '').split(',').slice(0, 3).join(', '),
    lat: Number(r.lat),
    lng: Number(r.lon),
    area: r.address?.suburb || r.address?.neighbourhood || r.address?.city_district || r.address?.city || '',
  }));
  geocodeCache.set(key, out);
  return out;
}

const reverseCache = new Map();

/** Reverse geocode a pin into a street address + area. */
export async function reverseGeocode(lat, lng, { signal } = {}) {
  const key = `${lat.toFixed(4)},${lng.toFixed(4)}`;
  if (reverseCache.has(key)) return reverseCache.get(key);
  const params = new URLSearchParams({ lat: String(lat), lon: String(lng), format: 'jsonv2', addressdetails: '1' });
  const res = await fetch(`https://nominatim.openstreetmap.org/reverse?${params.toString()}`, {
    headers: { Accept: 'application/json' },
    signal,
  });
  if (!res.ok) throw new Error('Could not look up this address.');
  const data = await res.json();
  const a = data.address || {};
  const out = {
    address: data.display_name || '',
    area: a.suburb || a.neighbourhood || a.city_district || a.village || a.town || a.city || '',
    postcode: a.postcode || '',
  };
  reverseCache.set(key, out);
  return out;
}

/** OSRM driving route. Returns null when the public server is unreachable. */
export async function fetchRoute(from, to, { signal } = {}) {
  if (!isLatLng(from) || !isLatLng(to)) return null;
  const url =
    `https://router.project-osrm.org/route/v1/driving/` +
    `${from.lng},${from.lat};${to.lng},${to.lat}` +
    `?overview=full&geometries=geojson&steps=true&alternatives=false`;
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error('The routing service is unavailable.');
  const data = await res.json();
  const route = data?.routes?.[0];
  if (!route) return null;

  const steps = [];
  for (const leg of route.legs || []) {
    for (const step of leg.steps || []) {
      const name = (step.name || '').trim();
      const type = step.maneuver?.type || 'continue';
      const modifier = step.maneuver?.modifier || '';
      if (type === 'depart') steps.push({ text: `Start on ${name || 'the road'}`, distance: step.distance, type, modifier });
      else if (type === 'arrive') steps.push({ text: 'Arrive at the pickup point', distance: 0, type, modifier });
      else {
        const verb =
          type === 'turn' ? `Turn ${modifier}` :
          type === 'new name' ? 'Continue' :
          type === 'merge' ? `Merge ${modifier}` :
          type === 'fork' ? `Keep ${modifier}` :
          type === 'on ramp' ? 'Take the ramp' :
          type === 'off ramp' ? 'Take the exit' :
          type === 'roundabout' || type === 'rotary' ? 'Take the roundabout' :
          type === 'end of road' ? `At the end of the road, turn ${modifier}` :
          titleCaseFallback(type);
        steps.push({
          text: name ? `${verb} onto ${name}` : verb,
          distance: step.distance,
          type,
          modifier,
        });
      }
    }
  }

  return {
    distanceKm: Math.round((route.distance / 1000) * 10) / 10,
    durationMinutes: Math.max(1, Math.round(route.duration / 60)),
    geometry: (route.geometry?.coordinates || []).map(([lng, lat]) => [lat, lng]),
    steps,
  };
}

function titleCaseFallback(s) {
  const str = String(s || 'continue').replace(/_/g, ' ');
  return str.charAt(0).toUpperCase() + str.slice(1);
}

export function googleMapsUrl(to, from) {
  const dest = `${to.lat},${to.lng}`;
  if (isLatLng(from)) {
    return `https://www.google.com/maps/dir/?api=1&origin=${from.lat},${from.lng}&destination=${dest}&travelmode=driving`;
  }
  return `https://www.google.com/maps/search/?api=1&query=${dest}`;
}

export function osmUrl(to, from) {
  if (isLatLng(from)) {
    return `https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route=${from.lat}%2C${from.lng}%3B${to.lat}%2C${to.lng}`;
  }
  return `https://www.openstreetmap.org/?mlat=${to.lat}&mlon=${to.lng}#map=17/${to.lat}/${to.lng}`;
}

/** Promise wrapper around navigator.geolocation.getCurrentPosition. */
export function getPosition({ timeout = 12000, highAccuracy = true } = {}) {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) {
      reject(new Error('This browser does not support location.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy }),
      (err) => {
        const messages = {
          1: 'Location permission was denied. You can still pick the point on the map.',
          2: 'Your location is unavailable right now. Please pick the point on the map.',
          3: 'Getting your location took too long. Please try again.',
        };
        reject(new Error(messages[err.code] || 'Could not read your location.'));
      },
      { enableHighAccuracy: highAccuracy, timeout, maximumAge: 20000 },
    );
  });
}
