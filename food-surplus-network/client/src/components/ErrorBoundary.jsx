import { Component } from 'react';

/**
 * App-wide safety net.
 *
 * Any render error below this boundary shows a friendly recovery screen with a
 * "Reload app" button instead of a blank page, and the details are logged once
 * so the console stays readable.
 */
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null, info: null };
    this.handleReload = this.handleReload.bind(this);
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, info) {
    this.setState({ info });
    // eslint-disable-next-line no-console
    console.error('[FoodSurplus] Render error captured by the error boundary:', error, info?.componentStack);
  }

  handleReload() {
    window.location.reload();
  }

  render() {
    const { hasError, error, info } = this.state;
    if (!hasError) return this.props.children;

    return (
      <div className="error-screen">
        <div className="error-card">
          <div className="mark">
            <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round">
              <path d="M12 9v5M12 18h.01M10.3 3.9 2.6 17a2 2 0 0 0 1.7 3h15.4a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
            </svg>
          </div>
          <h1 className="h2">Food Surplus could not display this page</h1>
          <p className="muted" style={{ marginTop: 8 }}>
            Nothing was lost — your data is safe on the server. Reload the app to get back to where you were.
          </p>
          <div className="row" style={{ justifyContent: 'center', marginTop: 'var(--s-5)' }}>
            <button type="button" className="btn btn-primary btn-lg" onClick={this.handleReload}>
              Reload app
            </button>
            <a className="btn btn-outline btn-lg" href="/app">
              Go to dashboard
            </a>
          </div>
          {import.meta.env.DEV && error && (
            <pre>
              {String(error?.stack || error?.message || error)}
              {info?.componentStack ? `\n${info.componentStack}` : ''}
            </pre>
          )}
          <p className="tiny subtle" style={{ marginTop: 12 }}>
            If this keeps happening, note what you clicked and tell your administrator.
          </p>
        </div>
      </div>
    );
  }
}
