import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import FoodCard from '../components/FoodCard.jsx';
import MapView from '../components/MapView.jsx';
import PageHeader from '../components/PageHeader.jsx';
import { CardSkeletons, EmptyState, ErrorState } from '../components/States.jsx';
import { CategoryBadge } from '../components/Badges.jsx';
import { listingApi } from '../api/index.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useLocation as useGeoLocation } from '../context/LocationContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { useI18n } from '../i18n/index.jsx';
import { distance as fmtDistance, num1, timeAgo } from '../utils/format.js';
import { photoFor } from '../utils/image.js';

const CATEGORIES = ['all', 'cooked', 'bakery', 'produce', 'dairy', 'packaged', 'sweets', 'raw', 'beverages'];
const DIETS = ['all', 'veg', 'non-veg', 'vegan', 'jain', 'eggetarian'];
const SORTS = [
  { value: 'distance', label: 'Nearest first' },
  { value: 'expiring', label: 'Expiring soon' },
  { value: 'newest', label: 'Newest' },
  { value: 'quantity', label: 'Largest quantity' },
];

export default function BrowseFood() {
  const { user } = useAuth();
  const { coords, request, source } = useGeoLocation();
  const { t } = useI18n();
  const toast = useToast();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();

  const [view, setView] = useState(params.get('view') === 'map' ? 'map' : 'grid');
  const [category, setCategory] = useState(params.get('category') || 'all');
  const [diet, setDiet] = useState(params.get('diet') || 'all');
  const [sort, setSort] = useState(params.get('sort') || 'distance');
  const [radius, setRadius] = useState(Number(params.get('radius')) || 10);
  const [q, setQ] = useState(params.get('q') || '');
  const [query, setQuery] = useState('');
  const [listings, setListings] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(null);
  const [claiming, setClaiming] = useState('');

  const debounce = useRef(null);

  // Debounce the free-text search box.
  useEffect(() => {
    clearTimeout(debounce.current);
    debounce.current = setTimeout(() => setQuery(q.trim()), 400);
    return () => clearTimeout(debounce.current);
  }, [q]);

  useEffect(() => {
    const next = new URLSearchParams();
    if (view !== 'grid') next.set('view', view);
    if (category !== 'all') next.set('category', category);
    if (diet !== 'all') next.set('diet', diet);
    if (sort !== 'distance') next.set('sort', sort);
    if (radius !== 10) next.set('radius', String(radius));
    if (query) next.set('q', query);
    setParams(next, { replace: true });
  }, [view, category, diet, sort, radius, query, setParams]);

  const locationQuery = useMemo(
    () => (coords ? { lat: coords.lat, lng: coords.lng } : {}),
    [coords?.lat, coords?.lng],
  );

  useEffect(() => {
    let alive = true;
    const controller = new AbortController();
    setLoading(true);
    setError('');
    listingApi
      .browse(
        { ...locationQuery, category, diet, sort, q: query, radius, limit: 48 },
        { signal: controller.signal },
      )
      .then((res) => {
        if (!alive) return;
        setListings(res.listings || []);
        setTotal(res.total || 0);
        setSelected((prev) => {
          if (!prev) return null;
          return (res.listings || []).find((l) => l.id === prev.id) || null;
        });
      })
      .catch((err) => {
        if (!alive || err.name === 'AbortError') return;
        setError(err.message);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
      controller.abort();
    };
  }, [locationQuery, category, diet, sort, query, radius]);

  const useMyLocation = async () => {
    try {
      await request();
      toast.success('Using your live location for distances and alerts.');
    } catch (err) {
      toast.error(err.message);
    }
  };

  const claim = useCallback(
    async (listing) => {
      setClaiming(listing.id);
      try {
        const res = await listingApi.claim(listing.id);
        toast.success('Claimed! Taking you to navigation…');
        navigate(`/app/navigate/${res.listing.id}`, { replace: false });
      } catch (err) {
        toast.error(err.message);
      } finally {
        setClaiming('');
      }
    },
    [navigate, toast],
  );

  const reserve = useCallback(
    async (listing) => {
      navigate(`/app/food/${listing.id}`);
    },
    [navigate],
  );

  const markers = useMemo(
    () =>
      listings
        .filter((l) => l.location && Number.isFinite(Number(l.location.lat)))
        .map((l) => ({
          position: l.location,
          tone: l.lastCall ? 'rose' : l.claimed ? 'amber' : 'brand',
          label: `${num1(l.quantityKg)} kg`,
          title: l.title,
          popup: `<strong>${escapeHtml(l.title)}</strong><br/>${escapeHtml(l.provider?.org || l.provider?.name || '')}<br/>${num1(l.quantityKg)} kg · ${l.availableServings ?? 0} portions<br/>${l.distanceKm != null ? fmtDistance(l.distanceKm) + ' away' : ''}<br/><a href="/app/food/${l.id}">Open listing →</a>`,
        })),
    [listings],
  );

  const mapCentre = useMemo(() => {
    if (coords) return coords;
    const first = listings.find((l) => l.location);
    return first ? first.location : null;
  }, [coords, listings]);

  return (
    <div className="page">
      <PageHeader
        title={t('nav.browse')}
        description={`Food posted by kitchens near you. ${total ? `${total} listing${total === 1 ? '' : 's'} available now.` : ''}`}
        actions={
          <>
            <div className="segmented" role="group" aria-label="View mode">
              <button type="button" aria-pressed={view === 'grid'} onClick={() => setView('grid')}>
                <Icon name="layout" size={13} style={{ marginRight: 4, verticalAlign: '-2px' }} /> Grid
              </button>
              <button type="button" aria-pressed={view === 'map'} onClick={() => setView('map')}>
                <Icon name="map" size={13} style={{ marginRight: 4, verticalAlign: '-2px' }} /> Map
              </button>
            </div>
            {user?.role === 'provider' && (
              <Link to="/app/post" className="btn btn-primary">
                <Icon name="plus" size={15} /> Post food
              </Link>
            )}
          </>
        }
      />

      <div className="filter-bar" style={{ marginBottom: 'var(--s-4)' }}>
        <div className="grow" style={{ position: 'relative' }}>
          <Icon name="search" size={15} style={{ position: 'absolute', left: 11, top: 13, color: 'var(--slate-400)' }} />
          <input
            className="input"
            style={{ paddingLeft: 34 }}
            placeholder="Search dishes, kitchens or areas"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Search food"
          />
        </div>
        <select className="select" style={{ width: 'auto' }} value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Filter by category">
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>{c === 'all' ? 'All categories' : c.charAt(0).toUpperCase() + c.slice(1)}</option>
          ))}
        </select>
        <select className="select" style={{ width: 'auto' }} value={diet} onChange={(e) => setDiet(e.target.value)} aria-label="Filter by diet">
          {DIETS.map((d) => (
            <option key={d} value={d}>{d === 'all' ? 'Any diet' : d === 'non-veg' ? 'Non-veg' : d.charAt(0).toUpperCase() + d.slice(1)}</option>
          ))}
        </select>
        <select className="select" style={{ width: 'auto' }} value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort listings">
          {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
        <select className="select" style={{ width: 'auto' }} value={radius} onChange={(e) => setRadius(Number(e.target.value))} aria-label="Search radius">
          {[2, 5, 10, 20, 50].map((r) => <option key={r} value={r}>Within {r} km</option>)}
        </select>
        <button type="button" className="btn btn-outline" onClick={useMyLocation}>
          <Icon name="crosshair" size={15} />
          {source === 'gps' ? 'Live location' : t('map.locate')}
        </button>
      </div>

      {error && <ErrorState message={error} onRetry={() => setQ((v) => `${v} `.trim())} />}

      {!error && loading && <CardSkeletons count={6} />}

      {!error && !loading && listings.length === 0 && (
        <div className="card">
          <EmptyState
            icon="food"
            title={t('food.empty')}
            description={t('food.emptyHint')}
            action={
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => { setCategory('all'); setDiet('all'); setQ(''); setRadius(20); }}
              >
                Clear filters
              </button>
            }
          />
        </div>
      )}

      {!error && !loading && listings.length > 0 && view === 'grid' && (
        <div className="grid grid-auto">
          {listings.map((l) => (
            <FoodCard
              key={l.id}
              listing={l}
              action={
                l.permissions?.canClaim ? (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => claim(l)}
                    disabled={claiming === l.id}
                  >
                    {claiming === l.id ? <span className="spinner" /> : <Icon name="truck" size={14} />} Claim
                  </button>
                ) : l.permissions?.canReserve ? (
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => reserve(l)}>
                    <Icon name="gift" size={14} /> Reserve
                  </button>
                ) : (
                  <Link to={`/app/food/${l.id}`} className="btn btn-outline btn-sm">
                    Details <Icon name="chevron-right" size={13} />
                  </Link>
                )
              }
            />
          ))}
        </div>
      )}

      {!error && !loading && view === 'map' && (
        <div className="grid grid-sidebar">
          <MapView
            center={mapCentre}
            markers={markers}
            height={560}
            fitMarkers={!mapCentre}
            selected={selected?.id}
          >
            <div className="map-toolbar">
              <span className="map-chip"><Icon name="food" size={12} /> {listings.length} live listings</span>
              {coords && <span className="map-chip"><Icon name="crosshair" size={12} /> you are here</span>}
            </div>
          </MapView>
          <div className="stack-sm" style={{ maxHeight: 560, overflowY: 'auto', paddingRight: 4 }}>
            {listings.map((l) => (
              <button
                key={l.id}
                type="button"
                className="list-row"
                style={{
                  textAlign: 'left',
                  width: '100%',
                  cursor: 'pointer',
                  borderColor: selected?.id === l.id ? 'var(--teal-600)' : undefined,
                  boxShadow: selected?.id === l.id ? 'var(--ring)' : undefined,
                  background: 'var(--surface)',
                }}
                onClick={() => {
                  setSelected(l);
                  navigate(`/app/food/${l.id}`);
                }}
              >
                <img className="list-thumb" src={photoFor(l)} alt="" loading="lazy" />
                <span className="grow" style={{ minWidth: 0 }}>
                  <span className="row-between" style={{ gap: 6 }}>
                    <strong className="small clamp-1">{l.title}</strong>
                    <span className="tiny subtle nowrap">{l.distanceKm != null ? fmtDistance(l.distanceKm) : ''}</span>
                  </span>
                  <span className="tiny muted clamp-1">
                    {l.provider?.org || l.provider?.name} · {num1(l.quantityKg)} kg · {l.availableServings} portions
                  </span>
                  <span className="row-wrap" style={{ marginTop: 5, gap: 5 }}>
                    <CategoryBadge category={l.category} withIcon={false} />
                    {l.lastCall && <span className="badge badge-rose">Last call</span>}
                    <span className="tiny subtle">{timeAgo(l.createdAt)}</span>
                  </span>
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function escapeHtml(str = '') {
  return String(str).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
