const EARTH_RADIUS_KM = 6371;
const toRad = (deg) => (deg * Math.PI) / 180;

export function isValidLatLng(lat, lng) {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

/** GeoJSON Point (MongoDB order: [longitude, latitude]). */
export function toPoint(lat, lng) {
  return { type: 'Point', coordinates: [Number(lng), Number(lat)] };
}

export function fromPoint(point) {
  const c = point?.coordinates;
  if (!Array.isArray(c) || c.length < 2) return null;
  const [lng, lat] = c;
  return isValidLatLng(lat, lng) ? { lat, lng } : null;
}

/** Great-circle distance in kilometres between two {lat,lng} objects. */
export function haversineKm(a, b) {
  if (!a || !b || !isValidLatLng(a.lat, a.lng) || !isValidLatLng(b.lat, b.lng)) return null;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return EARTH_RADIUS_KM * 2 * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s));
}

export function roundKm(km, digits = 2) {
  if (km == null || !Number.isFinite(km)) return null;
  const f = 10 ** digits;
  return Math.round(km * f) / f;
}

/** Rough city driving ETA: 18 km/h average unless a live speed is known. */
export function etaMinutes(distanceKm, speedKmh = 18) {
  if (distanceKm == null || !Number.isFinite(distanceKm)) return null;
  const speed = Number.isFinite(speedKmh) && speedKmh > 3 ? speedKmh : 18;
  return Math.max(1, Math.round((distanceKm / speed) * 60));
}

export function parseLatLng(query) {
  const lat = query?.lat !== undefined ? Number(query.lat) : NaN;
  const lng = query?.lng !== undefined ? Number(query.lng) : NaN;
  return isValidLatLng(lat, lng) ? { lat, lng } : null;
}
