import { Link } from 'react-router-dom';
import Icon from './Icon.jsx';

export default function PageHeader({ title, description, actions, backTo, backLabel = 'Back', eyebrow }) {
  return (
    <div className="page-head">
      <div style={{ minWidth: 0 }}>
        {backTo && (
          <Link
            to={backTo}
            className="small row"
            style={{ color: 'var(--text-muted)', marginBottom: 8, gap: 4 }}
          >
            <Icon name="arrow-left" size={14} /> {backLabel}
          </Link>
        )}
        {eyebrow && <div className="eyebrow" style={{ marginBottom: 4 }}>{eyebrow}</div>}
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {actions && <div className="row-wrap" style={{ flex: 'none' }}>{actions}</div>}
    </div>
  );
}
