import Icon from './Icon.jsx';

export function Spinner({ size = 'md', label }) {
  return (
    <span className={`spinner ${size === 'lg' ? 'spinner-lg' : ''}`} role="status">
      <span className="sr-only">{label || 'Loading'}</span>
    </span>
  );
}

export function LoadingRow({ label = 'Loading…' }) {
  return (
    <div className="loading-row">
      <Spinner />
      <span className="small">{label}</span>
    </div>
  );
}

export function Skeleton({ height = 14, width = '100%', radius, style }) {
  return <div className="skeleton" style={{ height, width, borderRadius: radius, ...style }} />;
}

export function CardSkeletons({ count = 6 }) {
  return (
    <div className="grid grid-auto" aria-hidden="true">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="skeleton skeleton-card" />
      ))}
    </div>
  );
}

export function ListSkeleton({ rows = 4 }) {
  return (
    <div className="stack-sm" aria-hidden="true">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="card card-pad-sm">
          <Skeleton width="45%" height={13} />
          <Skeleton width="75%" height={11} style={{ marginTop: 8 }} />
        </div>
      ))}
    </div>
  );
}

export function EmptyState({ icon = 'leaf', title = 'Nothing here yet', description, action, compact = false }) {
  return (
    <div className="empty" style={compact ? { padding: 'var(--s-6) var(--s-4)' } : undefined}>
      <div className="empty-icon">
        <Icon name={icon} size={24} />
      </div>
      <h3>{title}</h3>
      {description && <p>{description}</p>}
      {action}
    </div>
  );
}

export function ErrorState({ message, onRetry, title = 'That did not load' }) {
  return (
    <div className="empty">
      <div className="empty-icon" style={{ background: 'var(--rose-50)', color: 'var(--rose-600)' }}>
        <Icon name="alert" size={24} />
      </div>
      <h3>{title}</h3>
      <p>{message || 'Something went wrong while loading this section.'}</p>
      {onRetry && (
        <button type="button" className="btn btn-outline btn-sm" onClick={onRetry}>
          <Icon name="refresh" size={14} /> Try again
        </button>
      )}
    </div>
  );
}

export function Notice({ type = 'info', children, icon, action }) {
  const icons = { error: 'alert', success: 'check-circle', warn: 'alert', info: 'info' };
  return (
    <div className={`notice notice-${type}`} role={type === 'error' ? 'alert' : 'status'}>
      <Icon name={icon || icons[type] || 'info'} size={16} />
      <div className="grow">{children}</div>
      {action}
    </div>
  );
}
