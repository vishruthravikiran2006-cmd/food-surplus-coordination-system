import { Link } from 'react-router-dom';
import Icon from './Icon.jsx';
import { CategoryBadge, DietBadge, StatusPill } from './Badges.jsx';
import { distance, minutesLeft, num1 } from '../utils/format.js';
import { photoFor } from '../utils/image.js';

function freshnessTone(pct) {
  if (pct <= 12) return 'rose';
  if (pct <= 35) return 'amber';
  return 'green';
}

/**
 * The one card used everywhere food appears: browse grid, map side list,
 * provider dashboard, admin tables.
 */
export default function FoodCard({ listing, action, compact = false, showDistance = true }) {
  if (!listing) return null;
  const tone = freshnessTone(listing.freshness ?? 100);
  const isLive = listing.isLive ?? listing.status === 'available';
  const portions = listing.availableServings ?? listing.servings ?? 0;

  return (
    <article className={`food-card ${compact ? 'food-card-compact' : ''}`}>
      <div className="food-media">
        <img
          src={photoFor(listing)}
          alt={listing.title ? `${listing.title} photo` : 'Surplus food'}
          loading="lazy"
          onError={(e) => {
            e.currentTarget.onerror = null;
            e.currentTarget.src = '/images/food/cooked.jpg';
          }}
        />
        <div className="food-media-top">
          <CategoryBadge category={listing.category} />
          <DietBadge diet={listing.diet} />
        </div>
        {listing.lastCall && isLive && <span className="ribbon">Last call</span>}
        {!listing.lastCall && listing.escalated && isLive && (
          <span className="ribbon" style={{ background: 'var(--amber-500)', color: '#422006' }}>
            Wider alert
          </span>
        )}
      </div>

      <div className="food-body">
        <div className="row-between" style={{ alignItems: 'flex-start', gap: 8 }}>
          <Link to={`/app/food/${listing.id}`} className="food-title link-reset grow clamp-2">
            {listing.title}
          </Link>
          <StatusPill status={listing.status} />
        </div>

        <div className="food-meta">
          <Icon name="pin" size={12} />
          <span className="truncate" style={{ maxWidth: '52%' }}>{listing.provider?.org || listing.provider?.name || 'Provider'}</span>
          {showDistance && listing.distanceKm != null && (
            <>
              <span aria-hidden="true">·</span>
              <span className="nowrap">{distance(listing.distanceKm)}</span>
            </>
          )}
        </div>

        <div className="food-facts">
          <span><b>{num1(listing.quantityKg)}</b> kg</span>
          <span><b>{portions}</b> portions</span>
          {listing.area && <span className="truncate" style={{ maxWidth: '45%' }}>{listing.area}</span>}
        </div>

        <div className="food-foot">
          <div className="freshness">
            <div className="fresh-label">
              <span>Freshness</span>
              <span className={tone === 'rose' ? 'strong' : ''} style={tone === 'rose' ? { color: 'var(--rose-600)' } : undefined}>
                {minutesLeft(listing.minutesLeft)}
              </span>
            </div>
            <div className={`meter meter-${tone}`}>
              <span style={{ width: `${Math.max(3, listing.freshness ?? 0)}%` }} />
            </div>
          </div>
          {action}
        </div>
      </div>
    </article>
  );
}
