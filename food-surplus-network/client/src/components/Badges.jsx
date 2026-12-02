import Icon from './Icon.jsx';

const STATUS_LABEL = {
  available: 'Available',
  claimed: 'Claimed',
  collected: 'Collected',
  expired: 'Expired',
  disposed: 'Disposed',
  active: 'Active',
  cancelled: 'Cancelled',
  open: 'Open',
  assigned: 'Assigned',
  delivered: 'Delivered',
  closed: 'Closed',
  rejected: 'Rejected',
  scheduled: 'Scheduled',
  overdue: 'Overdue',
  completed: 'Completed',
  pending: 'Pending',
  approved: 'Approved',
};

export function StatusPill({ status, label }) {
  if (!status) return null;
  return (
    <span className={`status-pill status-${status}`}>
      {STATUS_LABEL[status] || label || status}
    </span>
  );
}

const CATEGORY_META = {
  cooked: { label: 'Cooked meals', icon: 'utensils', tone: 'badge-amber' },
  bakery: { label: 'Bakery', icon: 'gift', tone: 'badge-amber' },
  produce: { label: 'Fruit & vegetables', icon: 'leaf', tone: 'badge-green' },
  dairy: { label: 'Dairy', icon: 'droplet', tone: 'badge-sky' },
  packaged: { label: 'Packaged', icon: 'boxes', tone: 'badge-violet' },
  sweets: { label: 'Sweets', icon: 'heart', tone: 'badge-rose' },
  raw: { label: 'Raw ingredients', icon: 'scale', tone: 'badge-slate' },
  beverages: { label: 'Beverages', icon: 'droplet', tone: 'badge-teal' },
};

export function CategoryBadge({ category, withIcon = true }) {
  const meta = CATEGORY_META[category] || { label: category, icon: 'food', tone: 'badge-slate' };
  return (
    <span className={`badge ${meta.tone}`}>
      {withIcon && <Icon name={meta.icon} size={11} />}
      {meta.label}
    </span>
  );
}

const DIET_TONE = { veg: 'badge-green', vegan: 'badge-green', 'non-veg': 'badge-rose', jain: 'badge-amber', eggetarian: 'badge-amber' };

export function DietBadge({ diet }) {
  if (!diet) return null;
  return (
    <span className={`badge ${DIET_TONE[diet] || 'badge-slate'}`}>
      <span
        aria-hidden="true"
        style={{
          width: 7,
          height: 7,
          borderRadius: 2,
          border: '1.5px solid currentColor',
          display: 'inline-block',
          background: diet === 'non-veg' ? 'currentColor' : 'transparent',
        }}
      />
      {diet === 'non-veg' ? 'Non-veg' : diet === 'veg' ? 'Veg' : diet === 'eggetarian' ? 'Egg' : diet}
    </span>
  );
}

const URGENCY_TONE = { urgent: 'badge-rose', priority: 'badge-amber', normal: 'badge-slate' };

export function UrgencyBadge({ urgency }) {
  if (!urgency) return null;
  return (
    <span className={`badge ${URGENCY_TONE[urgency] || 'badge-slate'}`}>
      {urgency === 'urgent' && <Icon name="zap" size={11} />}
      {urgency.charAt(0).toUpperCase() + urgency.slice(1)}
    </span>
  );
}

const METHOD_TONE = {
  animal_feed: { tone: 'badge-green', icon: 'paw', label: 'Animal feed' },
  biogas: { tone: 'badge-teal', icon: 'zap', label: 'Biogas' },
  compost: { tone: 'badge-amber', icon: 'leaf', label: 'Compost' },
  recycle_packaging: { tone: 'badge-sky', icon: 'recycle', label: 'Recycle packaging' },
  landfill: { tone: 'badge-slate', icon: 'trash', label: 'Landfill' },
};

export function MethodBadge({ method, label }) {
  const meta = METHOD_TONE[method] || { tone: 'badge-slate', icon: 'recycle', label: method };
  return (
    <span className={`badge ${meta.tone}`}>
      <Icon name={meta.icon} size={11} />
      {label || meta.label}
    </span>
  );
}

export function RoleBadge({ role }) {
  const tone = {
    admin: 'badge-violet',
    ngo: 'badge-teal',
    volunteer: 'badge-sky',
    provider: 'badge-amber',
    recipient: 'badge-green',
    citizen: 'badge-slate',
  }[role] || 'badge-slate';
  return (
    <span className={`badge ${tone}`}>
      {role === 'admin' ? 'Admin' : role === 'ngo' ? 'NGO' : role ? role.charAt(0).toUpperCase() + role.slice(1) : '—'}
    </span>
  );
}

export function Avatar({ name = '?', size = 'md', tone }) {
  const cls = ['avatar', size === 'lg' ? 'avatar-lg' : size === 'sm' ? 'avatar-sm' : '', tone ? `avatar-${tone}` : '']
    .filter(Boolean)
    .join(' ');
  const letters = String(name)
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase();
  return (
    <span className={cls} aria-hidden="true">
      {letters || '?'}
    </span>
  );
}
