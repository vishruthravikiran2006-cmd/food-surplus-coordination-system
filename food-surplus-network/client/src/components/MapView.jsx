import { useEffect, useMemo, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { BENGALURU, isLatLng } from '../utils/geo.js';

/**
 * Thin declarative wrapper around Leaflet.
 *
 * - Tiles come from OpenStreetMap (attribution always shown, as the tile usage
 *   policy requires). No API key, no external JS.
 * - `markers` is a plain array; the map diffs nothing and simply redraws its
 *   layer group when the array identity changes, which keeps the code small and
 *   predictable for the traffic this app sees.
 */

const TILE_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
const TILE_ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

const toneColour = {
  brand: '#0f766e',
  amber: '#d97706',
  rose: '#e11d48',
  sky: '#2563eb',
  slate: '#475569',
  violet: '#7c3aed',
};

function pinHtml({ tone = 'brand', label = '', pulse = false, kind = 'pin' }) {
  const colour = toneColour[tone] || toneColour.brand;
  if (kind === 'dot') {
    return `<div class="pin-icon" style="width:18px;height:18px;border-radius:50%;background:${colour};border:3px solid #fff;box-shadow:0 0 0 4px ${colour}33"></div>`;
  }
  if (kind === 'me') {
    return `<div class="pin-icon" style="width:20px;height:20px;border-radius:50%;background:${colour};border:3px solid #fff;box-shadow:0 0 0 8px ${colour}29${pulse ? ',0 0 0 14px ' + colour + '15' : ''}"></div>`;
  }
  return `
    <div style="position:relative;display:flex;flex-direction:column;align-items:center;filter:drop-shadow(0 4px 6px rgba(15,23,42,.25))">
      <div style="background:${colour};color:#fff;border-radius:10px;padding:4px 8px;font:700 11px/1.2 Inter,sans-serif;white-space:nowrap;border:2px solid #fff;${pulse ? 'animation:pulse-soft 2s infinite' : ''}">${label}</div>
      <div style="width:8px;height:8px;background:${colour};transform:rotate(45deg);margin-top:-4px;border-right:2px solid #fff;border-bottom:2px solid #fff"></div>
    </div>`;
}

function makeIcon(spec) {
  const size = spec.kind === 'me' || spec.kind === 'dot' ? [24, 24] : [0, 0];
  return L.divIcon({
    className: 'fsn-marker',
    html: pinHtml(spec),
    iconSize: size,
    iconAnchor: spec.kind === 'me' || spec.kind === 'dot' ? [12, 12] : [0, 6],
    popupAnchor: spec.kind === 'me' || spec.kind === 'dot' ? [0, -12] : [0, -28],
  });
}

export default function MapView({
  center,
  zoom = 13,
  markers = [],
  route = null,
  onMapClick = null,
  height = 340,
  className = '',
  scrollWheelZoom = true,
  fitMarkers = false,
  showAttribution = true,
  maxFitZoom = 15,
  children,
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const markerLayer = useRef(null);
  const routeLayer = useRef(null);
  const clickRef = useRef(onMapClick);
  const fitRef = useRef(fitMarkers);

  clickRef.current = onMapClick;
  fitRef.current = fitMarkers;

  const initialCentre = useMemo(() => {
    if (isLatLng(center)) return [Number(center.lat), Number(center.lng)];
    const first = markers.find((m) => isLatLng(m.position || m));
    if (first) {
      const p = first.position || first;
      return [Number(p.lat), Number(p.lng)];
    }
    return [BENGALURU.lat, BENGALURU.lng];
    // Only used on first mount — later centre changes are handled below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- create the map once ----
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return undefined;
    const map = L.map(containerRef.current, {
      center: initialCentre,
      zoom,
      scrollWheelZoom,
      zoomControl: true,
      attributionControl: showAttribution,
    });
    L.tileLayer(TILE_URL, { attribution: TILE_ATTR, maxZoom: 19, detectRetina: true }).addTo(map);
    markerLayer.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    const onClick = (e) => {
      if (clickRef.current) clickRef.current({ lat: e.latlng.lat, lng: e.latlng.lng });
    };
    map.on('click', onClick);

    // Leaflet needs a nudge when it is created inside a hidden/flex container.
    const ro = new ResizeObserver(() => {
      if (mapRef.current) mapRef.current.invalidateSize();
    });
    ro.observe(containerRef.current);
    const t = setTimeout(() => {
      if (mapRef.current) mapRef.current.invalidateSize();
    }, 120);

    return () => {
      clearTimeout(t);
      ro.disconnect();
      map.off('click', onClick);
      map.remove();
      mapRef.current = null;
      markerLayer.current = null;
      routeLayer.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- recentre when the caller changes the centre ----
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !isLatLng(center)) return;
    const next = [Number(center.lat), Number(center.lng)];
    const current = map.getCenter();
    const moved = Math.abs(current.lat - next[0]) > 0.00005 || Math.abs(current.lng - next[1]) > 0.00005;
    if (moved) map.setView(next, map.getZoom(), { animate: true });
  }, [center?.lat, center?.lng]);

  // ---- markers ----
  useEffect(() => {
    const map = mapRef.current;
    const layer = markerLayer.current;
    if (!map || !layer) return;
    layer.clearLayers();

    const points = [];
    for (const raw of markers) {
      const m = raw.position ? raw : { ...raw, position: raw };
      const p = m.position;
      if (!isLatLng(p)) continue;
      const ll = [Number(p.lat), Number(p.lng)];
      const marker = L.marker(ll, {
        icon: makeIcon({ tone: m.tone, label: m.label || '', pulse: m.pulse, kind: m.kind }),
        keyboard: false,
        title: m.title || m.label || '',
      });
      if (m.popup) marker.bindPopup(m.popup, { minWidth: 180, maxWidth: 260, closeButton: true });
      if (m.tooltip) marker.bindTooltip(m.tooltip, { direction: 'top', offset: [0, -18] });
      marker.addTo(layer);
      points.push(ll);
    }

    if (fitRef.current && points.length > 1) {
      map.fitBounds(L.latLngBounds(points).pad(0.22), { maxZoom: maxFitZoom });
    }
  }, [markers]);

  // ---- route polyline ----
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (routeLayer.current) {
      routeLayer.current.remove();
      routeLayer.current = null;
    }
    if (!route || !Array.isArray(route) || route.length < 2) return;
    const line = L.polyline(route, {
      color: '#0f766e',
      weight: 5,
      opacity: 0.9,
      lineJoin: 'round',
      lineCap: 'round',
    }).addTo(map);
    routeLayer.current = line;
  }, [route]);

  return (
    <div className={`map-box ${className}`} style={{ height }}>
      <div ref={containerRef} style={{ width: '100%', height: '100%' }} role="application" aria-label="Interactive map" />
      {children}
    </div>
  );
}

export { pinHtml };
