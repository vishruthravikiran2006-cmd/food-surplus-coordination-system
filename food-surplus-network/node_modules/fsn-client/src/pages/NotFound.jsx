import { Link, useNavigate } from 'react-router-dom';
import Icon from '../components/Icon.jsx';

export default function NotFound() {
  const navigate = useNavigate();
  return (
    <div className="page page-narrow">
      <div className="card card-pad center" style={{ alignItems: 'center' }}>
        <div className="empty">
          <div className="empty-icon" style={{ width: 60, height: 60 }}>
            <Icon name="search" size={26} />
          </div>
          <h1 className="h2">Page not found</h1>
          <p className="muted" style={{ maxWidth: '46ch' }}>
            The page you were looking for does not exist, or the item was removed. Check the address or head back to
            your dashboard.
          </p>
          <div className="row" style={{ justifyContent: 'center', flexWrap: 'wrap' }}>
            <Link to="/app" className="btn btn-primary">Go to dashboard</Link>
            <button type="button" className="btn btn-outline" onClick={() => navigate(-1)}>
              <Icon name="arrow-left" size={14} /> Go back
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
